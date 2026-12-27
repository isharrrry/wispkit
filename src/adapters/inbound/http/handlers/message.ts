import * as os from 'node:os';
import * as fs from 'node:fs/promises';
import { isInside, PathNotAllowedError } from '../../../../application/standalone/index.js';
import type { PathOps } from '../../../../application/shared/path-ops.js';
import { resolveAllowedParentPath, resolveAllowedPath } from '../middleware/path-guard.js';
import { formatCell, sortEntries, type ColumnId, type SortState, type TreeEntry } from '../../../../application/subtree/index.js';
import { planSystemTerminal, systemTerminalOptions, type SystemTerminalKind } from '../../../../application/shared/system-terminal.js';
import { diffShortcutEdits, hasShortcutEdits, ParseShellLink, type ShortcutEditForm } from '../../../../application/shell-link/index.js';
import { resolveLinkTarget, normalizeFsPath } from '../../../../ui/shared/links/target.js';
import { resolveCompareInput } from '../../../../application/compare/index.js';
import { jsonResponse, type HttpContext, type HttpResponse } from '../types.js';

/** 跨请求保持的内存状态（子树剪贴板）。 */
export interface MessageState {
	clipboard: { op: 'cut' | 'copy'; paths: string[] } | undefined;
	/** 对比视图左右两栏当前根目录（独立端限定在 realRoot 内）。 */
	compareRoots: Record<string, string>;
}

const SUBTREE_COLUMNS: readonly ColumnId[] = ['name', 'size', 'type', 'mtime'];

/** 允许直接交给系统打开的外部 scheme。 */
const SAFE_EXTERNAL_SCHEMES = /^(https?|mailto|tel|vscode|vscode-insiders?):/i;

/** 本地文件路径：无 scheme、`file:`、或 Windows 盘符。 */
function isLocalFsPath(value: string): boolean {
	return /^[a-zA-Z]:[\\/]/.test(value) || !/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(value) || /^file:/i.test(value);
}

/** 校验条目名：拒绝空、`.`/`..`、路径分隔符、绝对路径与 NUL。返回错误原因，合法返回 undefined。 */
function validateEntryName(name: string): string | undefined {
	if (!name || name === '.' || name === '..') {
		return '名称非法';
	}
	if (/^[a-zA-Z]:/.test(name) || name.startsWith('/') || name.startsWith('\\')) {
		return '名称不能是绝对路径';
	}
	if (name.includes('/') || name.includes('\\') || name.includes('\0')) {
		return '名称不能包含路径分隔符';
	}
	return undefined;
}

/** 拒绝写入符号链接目标（防止跟随链接写根外）；目标不存在视为可新建。 */
async function assertNotSymlink(target: string): Promise<void> {
	try {
		const stat = await fs.lstat(target);
		if (stat.isSymbolicLink()) {
			throw new PathNotAllowedError(`拒绝写入符号链接：${target}`);
		}
	} catch (error) {
		if (error instanceof PathNotAllowedError) {
			throw error;
		}
		// 不存在：OK（新建）
	}
}

/** 服务保留目录 `.wispkit`：用户文件动作不得写入其内。 */
function isReservedWispkitPath(target: string, realRoot: string, pathOps: PathOps): boolean {
	const reservedDir = pathOps.join(realRoot, '.wispkit');
	return reservedDir === target || isInside(reservedDir, target, pathOps);
}

/** 新建专用：拒绝符号链接与已存在目标（避免覆盖）；目标不存在视为可新建。 */
async function assertCreatable(target: string): Promise<void> {
	try {
		const stat = await fs.lstat(target);
		if (stat.isSymbolicLink()) {
			throw new PathNotAllowedError(`拒绝写入符号链接：${target}`);
		}
		throw new PathNotAllowedError(`目标已存在：${target}`);
	} catch (error) {
		if (error instanceof PathNotAllowedError) {
			throw error;
		}
		// 不存在：OK（新建）
	}
}

function owner(): string {
	try {
		return os.userInfo().username;
	} catch {
		return '';
	}
}

function toTreeEntry(entry: { name: string; path: string; isDirectory: boolean; size: number; mtimeMs: number }): TreeEntry {
	return { name: entry.name, path: entry.path, isDirectory: entry.isDirectory, size: entry.size, mtime: entry.mtimeMs, ctime: 0, atime: 0, mode: 0 };
}

function buildRows(entries: readonly TreeEntry[], sort: SortState, pathOps: PathOps): { name: string; path: string; isDirectory: boolean; parentPath: string; cells: Record<string, string> }[] {
	const sorted = sortEntries(entries, sort, owner());
	return sorted.map(entry => {
		const cells: Record<string, string> = {};
		for (const column of SUBTREE_COLUMNS) {
			cells[column] = formatCell(column, entry, { owner: owner() });
		}
		return {
			name: entry.name,
			path: entry.path,
			isDirectory: entry.isDirectory,
			// 行的父目录是条目所在目录；拖放/落点判断依赖它（不是条目自身路径）。
			parentPath: pathOps.dirname(entry.path),
			cells,
		};
	});
}

async function readLevel(ctx: HttpContext, directoryPath: string, requestId: string, sort: SortState): Promise<HttpResponse> {
	try {
		const allowed = await resolveAllowedPath(ctx.runtime, ctx.realRoot, directoryPath);
		const entries = await ctx.runtime.fileSystem.readDirectory(allowed);
		return jsonResponse(200, {
			type: 'wispkit.subtree.level',
			requestId,
			path: allowed,
			rows: buildRows(entries.map(toTreeEntry), sort, ctx.runtime.pathOps),
		});
	} catch (error) {
		return jsonResponse(200, {
			type: 'wispkit.subtree.level',
			requestId,
			path: directoryPath,
			rows: [],
			error: error instanceof Error ? error.message : String(error),
		});
	}
}

async function compareLevelMessage(ctx: HttpContext, pane: string, directoryPath: string, requestId: string): Promise<Record<string, unknown>> {
	try {
		const allowed = await resolveAllowedPath(ctx.runtime, ctx.realRoot, directoryPath);
		const entries = await ctx.runtime.fileSystem.readDirectory(allowed);
		return {
			type: 'wispkit.compare.level',
			pane,
			requestId,
			path: allowed,
			rows: buildRows(entries.map(toTreeEntry), { key: 'name', direction: 'asc' }, ctx.runtime.pathOps),
		};
	} catch (error) {
		return {
			type: 'wispkit.compare.level',
			pane,
			requestId,
			path: directoryPath,
			rows: [],
			error: error instanceof Error ? error.message : String(error),
		};
	}
}

async function compareLevel(ctx: HttpContext, pane: string, directoryPath: string, requestId: string): Promise<HttpResponse> {
	return jsonResponse(200, await compareLevelMessage(ctx, pane, directoryPath, requestId));
}

function compareStatus(pane: string, message: string, kind: 'info' | 'error' = 'error'): HttpResponse {
	return jsonResponse(200, { type: 'wispkit.compare.status', pane, message, kind });
}

function comparePane(body: Record<string, unknown>): 'left' | 'right' {
	return body.pane === 'right' ? 'right' : 'left';
}

/** 切换某一栏的根目录：先回 root（重置前端状态），再回该目录的 level 行。 */
async function compareSetRoot(ctx: HttpContext, state: MessageState, pane: 'left' | 'right', directoryPath: string, requestId: string): Promise<HttpResponse> {
	let allowed: string;
	try {
		allowed = await resolveAllowedPath(ctx.runtime, ctx.realRoot, directoryPath);
	} catch (error) {
		return compareStatus(pane, `无法访问「${directoryPath}」：${error instanceof Error ? error.message : String(error)}`);
	}
	let stat: { isDirectory: boolean };
	try {
		stat = await ctx.runtime.fileSystem.stat(allowed);
	} catch {
		return compareStatus(pane, `无法访问「${allowed}」：目标不存在或无法访问。`);
	}
	if (!stat.isDirectory) {
		return compareStatus(pane, `不是文件夹：「${allowed}」`);
	}
	state.compareRoots[pane] = allowed;
	const level = await compareLevelMessage(ctx, pane, allowed, requestId);
	return jsonResponse(200, [
		{ type: 'wispkit.compare.root', pane, root: allowed, title: ctx.runtime.pathOps.basename(allowed) || allowed },
		level,
	]);
}

function readPaths(body: Record<string, unknown>): string[] {
	if (Array.isArray(body.paths)) {
		return body.paths.filter((item): item is string => typeof item === 'string' && item.length > 0);
	}
	return typeof body.path === 'string' && body.path.length > 0 ? [body.path] : [];
}

async function saveText(ctx: HttpContext, filePath: string, text: string, requestId: string): Promise<HttpResponse> {
	try {
		const { dir, name } = await resolveAllowedParentPath(ctx.runtime, ctx.realRoot, filePath);
		const problem = validateEntryName(name);
		if (problem) {
			return jsonResponse(200, { type: 'wispkit.saveResult', requestId, ok: false, error: problem });
		}
		const target = ctx.runtime.pathOps.join(dir, name);
		if (isReservedWispkitPath(target, ctx.realRoot, ctx.runtime.pathOps)) {
			return jsonResponse(200, { type: 'wispkit.saveResult', requestId, ok: false, error: '不能写入 .wispkit 保留目录' });
		}
		await assertNotSymlink(target);
		await ctx.runtime.fileSystem.writeFile(target, new TextEncoder().encode(text));
		return jsonResponse(200, { type: 'wispkit.saveResult', requestId, ok: true });
	} catch (error) {
		return jsonResponse(200, { type: 'wispkit.saveResult', requestId, ok: false, error: error instanceof Error ? error.message : String(error) });
	}
}

async function copyPathToClipboard(ctx: HttpContext, filePath: string): Promise<HttpResponse> {
	try {
		if (isLocalFsPath(filePath)) {
			await resolveAllowedPath(ctx.runtime, ctx.realRoot, filePath);
		}
		await ctx.runtime.clipboard.writeText(filePath);
		return jsonResponse(200, { ok: true });
	} catch (error) {
		return jsonResponse(200, { ok: false, error: error instanceof Error ? error.message : String(error) });
	}
}

async function openExternal(ctx: HttpContext, target: string): Promise<HttpResponse> {
	try {
		if (isLocalFsPath(target)) {
			await resolveAllowedPath(ctx.runtime, ctx.realRoot, target);
		} else if (!SAFE_EXTERNAL_SCHEMES.test(target)) {
			return jsonResponse(200, { ok: false, error: `不允许打开的链接：${target}` });
		}
		await ctx.runtime.systemOpener.openPath(target);
		return jsonResponse(200, { ok: true });
	} catch (error) {
		return jsonResponse(200, { ok: false, error: error instanceof Error ? error.message : String(error) });
	}
}

/** 处理视图前端经 bridge 发来的消息。 */
export async function handleMessage(ctx: HttpContext, body: Record<string, unknown>, state: MessageState): Promise<HttpResponse> {
	const type = typeof body.type === 'string' ? body.type : '';
	const filePath = typeof body.path === 'string' ? body.path : '';
	const requestId = typeof body.requestId === 'string' ? body.requestId : '';

	switch (type) {
		case 'wispkit.save':
		case 'wispkit.saveText':
			return saveText(ctx, filePath, typeof body.text === 'string' ? body.text : '', requestId);

		case 'wispkit.media.openExternal':
			return openExternal(ctx, filePath);

		case 'wispkit.media.copyPath':
			return copyPathToClipboard(ctx, filePath);

		case 'wispkit.media': {
			const action = typeof body.action === 'string' ? body.action : '';
			if (action === 'copyPath') {
				const target = typeof body.src === 'string' && body.src ? body.src : filePath;
				return copyPathToClipboard(ctx, target);
			}
			return jsonResponse(200, { ok: false, message: `暂不支持的媒体操作：${action}` });
		}

		case 'wispkit.openLink': {
			const href = typeof body.href === 'string' ? body.href : '';
			const target = resolveLinkTarget(href, filePath, ctx.realRoot);
			if (target.kind === 'external') {
				return openExternal(ctx, target.href);
			}
			if (target.kind === 'file' && target.path) {
				return openExternal(ctx, normalizeFsPath(target.path));
			}
			return jsonResponse(200, { ok: false });
		}

		case 'wispkit.binary.openSystem':
			return openExternal(ctx, filePath);

		case 'wispkit.binary.save':
			return saveShortcut(ctx, filePath, body);

		case 'wispkit.subtree.read':
			return readLevel(ctx, filePath, requestId, { key: 'name', direction: 'asc' });

		case 'wispkit.subtree.sort': {
			const key = typeof body.key === 'string' ? (body.key as ColumnId) : 'name';
			const direction = body.direction === 'desc' ? 'desc' : 'asc';
			const paths = readPaths(body);
			const target = paths[0] ?? filePath;
			return readLevel(ctx, target, requestId, { key, direction });
		}

		case 'wispkit.subtree.open':
			return openExternal(ctx, filePath);

		case 'wispkit.subtree.systemTerminal': {
			const kind = typeof body.kind === 'string' ? (body.kind as SystemTerminalKind) : '';
			const targets = readPaths(body);
			const folder = targets[0] ?? filePath;
			return runSystemTerminal(ctx, kind, folder);
		}

		case 'wispkit.subtree.tool':
			// 独立 Web 禁用自定义工具执行：不读取任何配置、不启动任何进程。
			return jsonResponse(200, { type: 'wispkit.subtree.status', message: '独立 Web 不支持执行自定义工具；请在 VS Code 中配置子树工具。', kind: 'error' });

		case 'wispkit.subtree.fileAction':
			return subtreeFileAction(ctx, body, state);

		case 'wispkit.compare.read': {
			const pane = comparePane(body);
			const target = filePath || state.compareRoots[pane] || ctx.realRoot;
			// 只在首次读取时确定该栏的根目录；展开子目录的 read 不得改写根，否则 up / refresh / 相对跳转都会以子目录为基准。
			if (!state.compareRoots[pane]) {
				try {
					state.compareRoots[pane] = await resolveAllowedPath(ctx.runtime, ctx.realRoot, target);
				} catch { /* compareLevel 会回报具体错误 */ }
			}
			return compareLevel(ctx, pane, target, requestId);
		}

		case 'wispkit.compare.navigate': {
			const pane = comparePane(body);
			const raw = typeof body.input === 'string' ? body.input : '';
			const resolved = resolveCompareInput({
				input: raw,
				base: state.compareRoots[pane] || ctx.realRoot,
				home: os.homedir(),
				env: {},
				platform: ctx.config.platform,
				pathOps: ctx.runtime.pathOps,
			});
			if ('error' in resolved) {
				return compareStatus(pane, resolved.error);
			}
			return compareSetRoot(ctx, state, pane, resolved.path, requestId);
		}

		case 'wispkit.compare.up': {
			const pane = comparePane(body);
			const root = state.compareRoots[pane] || ctx.realRoot;
			const parent = ctx.runtime.pathOps.dirname(root);
			if (!parent || parent === root || !isInside(ctx.realRoot, parent, ctx.runtime.pathOps)) {
				return compareStatus(pane, '已经在顶层文件夹。', 'info');
			}
			return compareSetRoot(ctx, state, pane, parent, requestId);
		}

		case 'wispkit.compare.refresh': {
			const pane = comparePane(body);
			const root = state.compareRoots[pane];
			if (!root) {
				return compareStatus(pane, '没有可刷新的文件夹。');
			}
			return compareLevel(ctx, pane, root, requestId);
		}

		case 'wispkit.compare.open':
			return openExternal(ctx, filePath);

		case 'wispkit.compare.copyPath':
			return copyPathToClipboard(ctx, filePath);

		case 'wispkit.compare.fileAction':
			return subtreeFileAction(ctx, body, state);

		case 'wispkit.graph3d.refresh': {
			try {
				const allowed = await resolveAllowedPath(ctx.runtime, ctx.realRoot, filePath);
				const { extractElementsForSource, graphSourceKind, attachNodeImages } = await import('../../../../application/graph3d/index.js');
				const text = await ctx.runtime.fileSystem.readText(allowed);
				const kind = graphSourceKind(allowed);
				const elements = kind ? await attachNodeImages(extractElementsForSource(kind, text), {
					baseDir: ctx.runtime.pathOps.dirname(allowed),
					pathOps: ctx.runtime.pathOps,
					async stat(fsPath) { try { const p = await resolveAllowedPath(ctx.runtime, ctx.realRoot, fsPath); const s = await ctx.runtime.fileSystem.stat(p); return { size: s.size }; } catch { return undefined; } },
					async read(fsPath) { try { const p = await resolveAllowedPath(ctx.runtime, ctx.realRoot, fsPath); return await ctx.runtime.fileSystem.readFile(p); } catch { return undefined; } },
				}) : [];
				return jsonResponse(200, { type: 'wispkit.graph3d.elements', elements });
			} catch (error) {
				return jsonResponse(200, { type: 'wispkit.graph3d.error', message: error instanceof Error ? error.message : String(error) });
			}
		}

		default:
			return jsonResponse(200, { ok: false, message: `未知消息：${type}` });
	}
}

/** `.lnk` 保存：读取现有快捷方式 → 只对改动字段写回（保留图标/热键等）。 */
async function saveShortcut(ctx: HttpContext, filePath: string, body: Record<string, unknown>): Promise<HttpResponse> {
	if (ctx.config.platform !== 'win32') {
		return jsonResponse(200, { type: 'wispkit.binary.status', text: '只有 Windows 能改写快捷方式。', level: 'error' });
	}
	let allowed: string;
	try {
		allowed = await resolveAllowedPath(ctx.runtime, ctx.realRoot, filePath);
	} catch (error) {
		return jsonResponse(200, { type: 'wispkit.binary.status', text: error instanceof Error ? error.message : String(error), level: 'error' });
	}

	const rawFields = (body.fields && typeof body.fields === 'object' ? body.fields : {}) as Record<string, unknown>;
	const form: ShortcutEditForm = {
		targetPath: typeof rawFields.targetPath === 'string' ? rawFields.targetPath : '',
		arguments: typeof rawFields.arguments === 'string' ? rawFields.arguments : '',
		workingDirectory: typeof rawFields.workingDirectory === 'string' ? rawFields.workingDirectory : '',
		description: typeof rawFields.description === 'string' ? rawFields.description : '',
	};

	try {
		const bytes = await ctx.runtime.fileSystem.readFile(allowed);
		const parsed = new ParseShellLink().execute(bytes);
		if (!parsed.ok) {
			return jsonResponse(200, { type: 'wispkit.binary.status', text: `无法读取现有快捷方式：${parsed.error}`, level: 'error' });
		}
		const current = parsed.value;
		const edits = diffShortcutEdits(form, {
			targetPath: current.targetPath ?? current.environmentTarget,
			arguments: current.arguments,
			workingDirectory: current.workingDirectory,
			description: current.name,
		});
		if (!hasShortcutEdits(edits)) {
			return jsonResponse(200, { type: 'wispkit.binary.status', text: '没有需要保存的改动。', level: 'info' });
		}
		await ctx.runtime.shortcutWriter.rewrite(allowed, edits);
		return jsonResponse(200, { type: 'wispkit.binary.status', text: '已保存，属性已刷新。', level: 'ok' });
	} catch (error) {
		return jsonResponse(200, { type: 'wispkit.binary.status', text: `保存失败：${error instanceof Error ? error.message : String(error)}`, level: 'error' });
	}
}

async function runSystemTerminal(ctx: HttpContext, kind: string, folder: string): Promise<HttpResponse> {
	let allowed: string;
	try {
		allowed = await resolveAllowedPath(ctx.runtime, ctx.realRoot, folder);
	} catch (error) {
		return jsonResponse(200, { type: 'wispkit.subtree.status', message: error instanceof Error ? error.message : String(error), kind: 'error' });
	}
	const options = systemTerminalOptions(ctx.config.platform);
	const option = options.find(item => item.kind === kind) ?? options[0];
	if (!option) {
		return jsonResponse(200, { type: 'wispkit.subtree.status', message: '当前平台不支持系统终端', kind: 'error' });
	}
	const launches = planSystemTerminal(option.kind, allowed, ctx.config.platform);
	const launch = launches[0];
	if (!launch) {
		return jsonResponse(200, { type: 'wispkit.subtree.status', message: '无法生成终端启动计划', kind: 'error' });
	}
	const result = await ctx.runtime.processRunner.exec(launch.command, launch.args, { timeoutMs: 15_000 });
	return jsonResponse(200, { type: 'wispkit.subtree.status', message: result.ok ? '已在系统终端打开' : `打开系统终端失败：${result.error ?? result.stderr}` });
}

async function subtreeFileAction(ctx: HttpContext, body: Record<string, unknown>, state: MessageState): Promise<HttpResponse> {
	const action = typeof body.action === 'string' ? body.action : '';
	const targets = readPaths(body);
	try {
		switch (action) {
			case 'wispkit.subtree.cut':
			case 'wispkit.subtree.copy': {
				const allowed: string[] = [];
				for (const target of targets) {
					allowed.push(await resolveAllowedPath(ctx.runtime, ctx.realRoot, target));
				}
				state.clipboard = { op: action === 'wispkit.subtree.cut' ? 'cut' : 'copy', paths: allowed };
				return jsonResponse(200, { type: 'wispkit.subtree.status', message: '已复制/剪切' });
			}
			case 'wispkit.subtree.paste': {
				const clip = state.clipboard;
				if (!clip) {
					return jsonResponse(200, { type: 'wispkit.subtree.status', message: '剪贴板为空', kind: 'error' });
				}
				const targetDir = targets[0];
				if (!targetDir) {
					return jsonResponse(200, { type: 'wispkit.subtree.status', message: '没有目标目录', kind: 'error' });
				}
				const dir = await resolveAllowedPath(ctx.runtime, ctx.realRoot, targetDir);
				for (const source of clip.paths) {
					const allowedSource = await resolveAllowedPath(ctx.runtime, ctx.realRoot, source);
					const name = ctx.runtime.pathOps.basename(allowedSource);
					const destination = ctx.runtime.pathOps.join(dir, name);
					if (isReservedWispkitPath(destination, ctx.realRoot, ctx.runtime.pathOps)) {
						return jsonResponse(200, { type: 'wispkit.subtree.status', message: '不能写入 .wispkit 保留目录', kind: 'error' });
					}
					await assertNotSymlink(destination);
					await ctx.runtime.fileSystem.copy(allowedSource, destination);
					if (clip.op === 'cut') {
						await ctx.runtime.fileSystem.delete(allowedSource, true);
					}
				}
				if (clip.op === 'cut') {
					state.clipboard = undefined;
				}
				return jsonResponse(200, { type: 'wispkit.subtree.status', message: '已粘贴' });
			}
			case 'wispkit.subtree.rename': {
				const target = targets[0];
				const newName = typeof body.name === 'string' ? body.name : '';
				if (!target) {
					return jsonResponse(200, { type: 'wispkit.subtree.status', message: '没有目标', kind: 'error' });
				}
				const problem = validateEntryName(newName);
				if (problem) {
					return jsonResponse(200, { type: 'wispkit.subtree.status', message: problem, kind: 'error' });
				}
				const source = await resolveAllowedPath(ctx.runtime, ctx.realRoot, target);
				const destination = ctx.runtime.pathOps.join(ctx.runtime.pathOps.dirname(source), newName);
				if (isReservedWispkitPath(destination, ctx.realRoot, ctx.runtime.pathOps)) {
					return jsonResponse(200, { type: 'wispkit.subtree.status', message: '不能写入 .wispkit 保留目录', kind: 'error' });
				}
				await assertNotSymlink(destination);
				await ctx.runtime.fileSystem.rename(source, destination);
				return jsonResponse(200, { type: 'wispkit.subtree.status', message: '已重命名' });
			}
			case 'wispkit.subtree.delete': {
				for (const target of targets) {
					const allowed = await resolveAllowedPath(ctx.runtime, ctx.realRoot, target);
					await ctx.runtime.fileSystem.delete(allowed, true);
				}
				return jsonResponse(200, { type: 'wispkit.subtree.status', message: '已删除' });
			}
			case 'wispkit.subtree.newFile': {
				const dir = targets[0] ?? ctx.realRoot;
				const resolvedDir = await resolveAllowedPath(ctx.runtime, ctx.realRoot, dir);
				const name = typeof body.name === 'string' && body.name ? body.name : `新建文件-${Date.now()}.txt`;
				const problem = validateEntryName(name);
				if (problem) {
					return jsonResponse(200, { type: 'wispkit.subtree.status', message: problem, kind: 'error' });
				}
				const target = ctx.runtime.pathOps.join(resolvedDir, name);
				if (isReservedWispkitPath(target, ctx.realRoot, ctx.runtime.pathOps)) {
					return jsonResponse(200, { type: 'wispkit.subtree.status', message: '不能写入 .wispkit 保留目录', kind: 'error' });
				}
				await assertCreatable(target);
				await ctx.runtime.fileSystem.writeFile(target, new Uint8Array());
				return jsonResponse(200, { type: 'wispkit.subtree.status', message: '已新建文件' });
			}
			case 'wispkit.subtree.newFolder': {
				const dir = targets[0] ?? ctx.realRoot;
				const resolvedDir = await resolveAllowedPath(ctx.runtime, ctx.realRoot, dir);
				const name = typeof body.name === 'string' && body.name ? body.name : `新建文件夹-${Date.now()}`;
				const problem = validateEntryName(name);
				if (problem) {
					return jsonResponse(200, { type: 'wispkit.subtree.status', message: problem, kind: 'error' });
				}
				const target = ctx.runtime.pathOps.join(resolvedDir, name);
				if (isReservedWispkitPath(target, ctx.realRoot, ctx.runtime.pathOps)) {
					return jsonResponse(200, { type: 'wispkit.subtree.status', message: '不能写入 .wispkit 保留目录', kind: 'error' });
				}
				await assertCreatable(target);
				await ctx.runtime.fileSystem.createDirectory(target);
				return jsonResponse(200, { type: 'wispkit.subtree.status', message: '已新建文件夹' });
			}
			case 'wispkit.subtree.moveTo': {
				const destinationDir = typeof body.targetDir === 'string' ? body.targetDir : '';
				if (!destinationDir) {
					return jsonResponse(200, { type: 'wispkit.subtree.status', message: '缺少目标目录', kind: 'error' });
				}
				const dir = await resolveAllowedPath(ctx.runtime, ctx.realRoot, destinationDir);
				for (const source of targets) {
					const allowedSource = await resolveAllowedPath(ctx.runtime, ctx.realRoot, source);
					const name = ctx.runtime.pathOps.basename(allowedSource);
					const destination = ctx.runtime.pathOps.join(dir, name);
					if (isReservedWispkitPath(destination, ctx.realRoot, ctx.runtime.pathOps)) {
						return jsonResponse(200, { type: 'wispkit.subtree.status', message: '不能写入 .wispkit 保留目录', kind: 'error' });
					}
					await assertNotSymlink(destination);
					try {
						await ctx.runtime.fileSystem.rename(allowedSource, destination);
					} catch {
						await ctx.runtime.fileSystem.copy(allowedSource, destination);
						await ctx.runtime.fileSystem.delete(allowedSource, true);
					}
				}
				return jsonResponse(200, { type: 'wispkit.subtree.status', message: '已移动' });
			}
			case 'wispkit.subtree.drop': {
				const targetDir = typeof body.targetDir === 'string' ? body.targetDir : targets[0];
				const sources = typeof body.paths === 'string' ? [body.paths] : readPaths(body);
				if (!targetDir) {
					return jsonResponse(200, { type: 'wispkit.subtree.status', message: '没有目标目录', kind: 'error' });
				}
				const dir = await resolveAllowedPath(ctx.runtime, ctx.realRoot, targetDir);
				for (const source of sources) {
					const allowedSource = await resolveAllowedPath(ctx.runtime, ctx.realRoot, source);
					const name = ctx.runtime.pathOps.basename(allowedSource);
					const destination = ctx.runtime.pathOps.join(dir, name);
					if (isReservedWispkitPath(destination, ctx.realRoot, ctx.runtime.pathOps)) {
						return jsonResponse(200, { type: 'wispkit.subtree.status', message: '不能写入 .wispkit 保留目录', kind: 'error' });
					}
					await assertNotSymlink(destination);
					await ctx.runtime.fileSystem.copy(allowedSource, destination);
				}
				return jsonResponse(200, { type: 'wispkit.subtree.status', message: '已复制到目标' });
			}
			case 'wispkit.subtree.openDefault':
			case 'wispkit.subtree.openInSystemExplorer':
				if (targets[0]) {
					await resolveAllowedPath(ctx.runtime, ctx.realRoot, targets[0]);
					await ctx.runtime.systemOpener.openPath(targets[0]);
				}
				return jsonResponse(200, { type: 'wispkit.subtree.status', message: '已打开' });
			default:
				return jsonResponse(200, { type: 'wispkit.subtree.status', message: `未知操作：${action}`, kind: 'error' });
		}
	} catch (error) {
		return jsonResponse(200, { type: 'wispkit.subtree.status', message: error instanceof Error ? error.message : String(error), kind: 'error' });
	}
}
