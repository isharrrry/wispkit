import { t } from '../../../../application/shared/i18n/index.js';
import type { PathOps } from '../../../../application/shared/path-ops.js';
import type { SystemTerminalKind } from '../../../../application/shared/system-terminal.js';
import {
	DEFAULT_SORT,
	ReadSubtreeLevel,
	PlanToolInvocations,
	buildSubtreeRows,
	isInsideSubtree,
	parseSortState,
	resolveColumns,
	validateEntryName,
	uniqueName,
	pasteTargetNames,
	resolvePasteDirectory,
	deleteConfirmation,
	formatCommandLine,
	decodeDataUrl,
	isMoveDropRequested,
	normalizeMime,
	parsePlainPathList,
	parseUriList,
	pickPrimaryString,
	renderContentForType,
	shortName,
	storageTypesFor,
	suggestedFileName,
} from '../../../../application/subtree/index.js';
import type {
	ColumnId,
	ClipboardState,
	DroppedFile,
	DroppedString,
	FileIconExtractor,
	SortState,
	SubtreeFileSystem,
	SubtreeToolConfig,
	TreeEntry,
} from '../../../../application/subtree/index.js';

/**
 * 子树面板的入站适配器（宿主无关核心路径）。
 *
 * 不 import `vscode`：文件系统 / 命令 / 弹窗 / 终端 / 系统打开 / 系统终端启动全部经
 * `SubtreePanelHost` 注入，便于用 fake 单测。真实 VS Code 装配见
 * `src/composition/domains/subtree.ts`；旧 `src/subtreeProvider.ts` 仍保留旧导出，
 * 其内部通过旧 shim 委托 `src/application/subtree/**` 的新核心。
 */

export interface SubtreeQuickPickItem {
	readonly label: string;
	readonly description?: string;
	readonly value?: string;
	readonly operation?: 'copy' | 'move';
	readonly type?: unknown;
}

export interface SubtreeInputBoxOptions {
	readonly prompt: string;
	readonly value?: string;
	readonly valueSelection?: readonly [number, number];
	readonly placeHolder?: string;
	readonly validateInput?: (value: string) => string | undefined;
}

export interface SubtreeTerminalHandle {
	show(): void;
	sendText(text: string, addNewLine?: boolean): void;
}

/** silent 工具执行结果。 */
export interface ToolRunResult {
	readonly ok: boolean;
	readonly stdout: string;
	readonly stderr: string;
	/** 进程错误信息（启动失败 / 非零退出等），`ok` 为 false 时可用作兜底详情。 */
	readonly message?: string;
}

export interface SubtreePanelHost {
	readonly fs: SubtreeFileSystem;
	readonly pathOps: PathOps;
	readonly platform: NodeJS.Platform;
	readonly rootPath: string;
	readonly rootName: string;
	readonly owner: string;
	readonly columns: readonly ColumnId[];
	readonly tools: readonly SubtreeToolConfig[];
	readonly fileIcons: FileIconExtractor;
	readonly postMessage: (message: Record<string, unknown>) => Promise<void>;
	readonly getCommands: () => Promise<readonly string[]>;
	readonly executeCommand: (command: string, ...args: unknown[]) => Promise<void>;
	readonly showInputBox: (options: SubtreeInputBoxOptions) => Promise<string | undefined>;
	readonly showQuickPick: (items: readonly SubtreeQuickPickItem[], options: { placeHolder: string; ignoreFocusOut?: boolean }) => Promise<SubtreeQuickPickItem | undefined>;
	readonly pickDirectory: (options: { title: string }) => Promise<string | undefined>;
	readonly showWarning: (message: string) => void;
	readonly showInformation: (message: string) => void;
	readonly createTerminal: (options: { name?: string; cwd: string }) => SubtreeTerminalHandle;
	readonly activeTerminal: () => SubtreeTerminalHandle | undefined;
	readonly openWithSystem: (path: string) => Promise<void>;
	readonly launchSystemTerminal: (kind: SystemTerminalKind, folder: string) => Promise<{ ok: boolean; message?: string }>;
	/** 拖出到系统：非 Windows / 远程时写入文本剪贴板。 */
	readonly writeClipboardText: (text: string) => Promise<void>;
	/** 定位光标下资源管理器窗口当前目录（Windows 尽力而为）。 */
	readonly findExplorerDropTarget: (scriptPath: string) => Promise<string>;
	/** 把文件列表放进系统剪贴板（CF_HDROP）。 */
	readonly copyPathsToSystemClipboard: (paths: readonly string[]) => Promise<boolean>;
	readonly dropTargetScriptPath: string;
	readonly isRemote: boolean;
	/** silent：后台静默执行 command+args（capture stdout/stderr/退出状态），cwd 已注入。 */
	readonly runToolSilent: (command: string, args: readonly string[], cwd: string) => Promise<ToolRunResult>;
	/** external：detached 系统终端窗口执行整条命令行（不阻塞、不 capture）。 */
	readonly runToolExternal: (commandLine: string, cwd: string) => void;
}

export class SubtreePanelService {
	private readonly readLevelUseCase: ReadSubtreeLevel;
	private readonly planToolUseCase: PlanToolInvocations;
	private sortState: SortState = DEFAULT_SORT;
	private clipboard: ClipboardState | undefined;
	private readonly levelEntries = new Map<string, TreeEntry[]>();

	public constructor(private readonly host: SubtreePanelHost) {
		this.readLevelUseCase = new ReadSubtreeLevel(host.fs, host.pathOps);
		this.planToolUseCase = new PlanToolInvocations(host.fs, host.pathOps);
	}

	public async handleMessage(message: Record<string, unknown>): Promise<void> {
		switch (message.type) {
			case 'wispkit.subtree.read':
				await this.readLevel(String(message.path ?? ''), String(message.requestId ?? ''));
				return;
			case 'wispkit.subtree.sort':
				await this.applySort(message);
				return;
			case 'wispkit.subtree.command':
				await this.runExplorerCommand(String(message.command ?? ''), this.readPaths(message));
				return;
			case 'wispkit.subtree.fileAction':
				await this.runFileAction(String(message.action ?? ''), this.readPaths(message));
				return;
			case 'wispkit.subtree.systemTerminal':
				await this.runSystemTerminal(String(message.kind ?? ''), this.readPaths(message));
				return;
			case 'wispkit.subtree.tool':
				await this.runTool(Number(message.index), this.readPaths(message));
				return;
			case 'wispkit.subtree.open':
				await this.openEntry(String(message.path ?? ''), message.view === 'convert');
				return;
			case 'wispkit.subtree.drop':
				await this.handleDrop(message);
				return;
			case 'wispkit.subtree.dragOut':
				await this.handleDragOut(message);
				return;
			default:
				return;
		}
	}

	private readPaths(message: Record<string, unknown>): string[] {
		if (Array.isArray(message.paths)) {
			return message.paths.filter((item): item is string => typeof item === 'string' && item.length > 0);
		}
		return typeof message.path === 'string' && message.path ? [message.path] : [];
	}

	private async readLevel(requestedPath: string, requestId: string): Promise<void> {
		if (!requestedPath || !isInsideSubtree(this.host.rootPath, requestedPath, this.host.pathOps)) {
			await this.host.postMessage({
				type: 'wispkit.subtree.level',
				requestId,
				path: requestedPath,
				rows: [],
				error: t('这个路径不在当前子树范围内。'),
			});
			return;
		}

		const result = await this.readLevelUseCase.execute(requestedPath, this.host.columns, this.host.owner, this.sortState);
		if (!result.error) {
			this.levelEntries.set(requestedPath, [...result.entries]);
		}
		const icons = await this.iconsFor(result.entries);
		await this.host.postMessage({
			type: 'wispkit.subtree.level',
			requestId,
			path: requestedPath,
			rows: result.rows,
			error: result.error,
			icons: icons && Object.keys(icons).length > 0 ? icons : undefined,
		});
	}

	private async iconsFor(entries: readonly TreeEntry[]): Promise<Record<string, string> | undefined> {
		const icons = await this.host.fileIcons.extractFileIcons(
			entries.map(entry => ({ path: entry.path, mtime: entry.mtime, size: entry.size })),
			this.host.platform,
		);
		return icons.size === 0 ? undefined : Object.fromEntries(icons);
	}

	private async applySort(message: Record<string, unknown>): Promise<void> {
		const columns = resolveColumns(this.host.columns);
		const state = parseSortState(message.key, message.direction, columns);
		if (!state) {
			await this.status(t('排序请求无效（列不在当前配置里）'), 'error');
			return;
		}
		this.sortState = state;
		const requested = Array.isArray(message.paths) ? message.paths.filter((item): item is string => typeof item === 'string') : [];
		for (const target of requested) {
			const entries = this.levelEntries.get(target);
			if (!entries) {
				continue;
			}
			const icons = await this.iconsFor(entries);
			await this.host.postMessage({
				type: 'wispkit.subtree.level',
				requestId: '',
				path: target,
				rows: buildSubtreeRows(entries, columns, this.host.owner, this.sortState, this.host.pathOps),
				icons: icons && Object.keys(icons).length > 0 ? icons : undefined,
			});
		}
	}

	private async status(message: string, kind?: 'error'): Promise<void> {
		await this.host.postMessage({ type: 'wispkit.subtree.status', message, kind });
	}

	private async runExplorerCommand(command: string, targets: readonly string[]): Promise<void> {
		if (!command || targets.length === 0) {
			return;
		}
		const available = new Set(await this.host.getCommands());
		if (!available.has(command)) {
			await this.status(t('命令 {command} 不可用', { command }), 'error');
			this.host.showWarning(t('Wispkit：命令 {command} 不可用（可能来自未安装的扩展，或已被重命名）。', { command }));
			return;
		}
		const failures: string[] = [];
		for (const target of targets) {
			try {
				await this.host.executeCommand(command, target);
			} catch (error) {
				failures.push(error instanceof Error ? error.message : String(error));
			}
		}
		const scope = targets.length > 1 ? t('（{count} 项）', { count: targets.length }) : '';
		if (failures.length > 0) {
			await this.status(t('执行 {command} 失败{scope}：{detail}', { command, scope, detail: failures[0] }), 'error');
			this.host.showWarning(t('Wispkit：执行 {command} 失败 —— {detail}', { command, detail: failures[0] }));
			return;
		}
		await this.status(t('已执行 {command}{scope}', { command, scope }));
	}

	private async runSystemTerminal(kind: string, targets: readonly string[]): Promise<void> {
		if (targets.length === 0) {
			return;
		}
		const failures: string[] = [];
		for (const target of targets) {
			const folder = await this.folderFor(target);
			const outcome = await this.host.launchSystemTerminal(kind as SystemTerminalKind, folder);
			if (!outcome.ok) {
				failures.push(outcome.message ?? '启动器执行失败。');
			}
		}
		const scope = targets.length > 1 ? t('（{count} 项）', { count: targets.length }) : '';
		if (failures.length > 0) {
			await this.status(t('打开系统终端失败{scope}：{detail}', { scope, detail: failures[0] }), 'error');
			this.host.showWarning(t('Wispkit：打开系统终端失败 —— {detail}', { detail: failures[0] }));
			return;
		}
		await this.status(t('已在系统终端中打开{scope}', { scope }));
	}

	private async folderFor(target: string): Promise<string> {
		const stat = await this.host.fs.stat(target);
		return stat?.isDirectory ? target : this.host.pathOps.dirname(target);
	}

	private async runTool(index: number, targets: readonly string[]): Promise<void> {
		const tool = Number.isInteger(index) && index >= 0 && index < this.host.tools.length ? this.host.tools[index] : undefined;
		if (!tool) {
			await this.status(t('工具配置已变化，请刷新后重试'), 'error');
			return;
		}
		if (targets.length === 0) {
			return;
		}
		let resolved;
		try {
			resolved = await this.planToolUseCase.execute(tool, targets);
		} catch (error) {
			await this.status(error instanceof Error ? error.message : String(error), 'error');
			return;
		}
		const firstResolved = resolved[0];
		if (!firstResolved) {
			return;
		}
		const scope = targets.length > 1 ? t('（{count} 项）', { count: targets.length }) : '';
		try {
			switch (tool.shell) {
				case 'currentTerminal': {
					const terminal = this.host.activeTerminal() ?? this.host.createTerminal({ cwd: firstResolved.cwd });
					terminal.show();
					for (const item of resolved) {
						terminal.sendText(formatCommandLine(item.invocation), true);
					}
					await this.status(t('已在当前终端执行：{tool}{scope}', { tool: tool.label, scope }));
					return;
				}
				case 'newTerminal': {
					const terminal = this.host.createTerminal({ name: tool.label, cwd: firstResolved.cwd });
					terminal.show();
					for (const item of resolved) {
						terminal.sendText(formatCommandLine(item.invocation), true);
					}
					await this.status(t('已在新终端执行：{tool}{scope}', { tool: tool.label, scope }));
					return;
				}
				case 'external': {
					// 系统终端窗口：detached + shell，Windows 上会弹出独立控制台窗口，不阻塞。
					for (const item of resolved) {
						this.host.runToolExternal(formatCommandLine(item.invocation), item.cwd);
					}
					await this.status(t('已在系统终端执行：{tool}{scope}', { tool: tool.label, scope }));
					return;
				}
				default: {
					// silent：后台静默执行，capture stdout/stderr，逐项回传完成 / 失败。
					await this.status(t('正在执行：{tool}{scope}', { tool: tool.label, scope }));
					for (const item of resolved) {
						const result = await this.host.runToolSilent(item.invocation.command, [...item.invocation.args], item.cwd);
						if (!result.ok) {
							const detail = (result.stderr || result.message || '').split('\n')[0]?.trim() ?? '';
							await this.status(t('{tool} 失败：{detail}', { tool: tool.label, detail }), 'error');
							this.host.showWarning(t('Wispkit：{tool} 失败 —— {detail}', { tool: tool.label, detail }));
						} else {
							const firstLine = result.stdout.split('\n').map(line => line.trim()).filter(Boolean)[0];
							await this.status(firstLine
								? t('{tool} 完成：{line}', { tool: tool.label, line: firstLine })
								: t('{tool} 完成', { tool: tool.label }));
						}
					}
					return;
				}
			}
		} catch (error) {
			const detail = error instanceof Error ? error.message : String(error);
			await this.status(t('{tool} 执行失败：{detail}', { tool: tool.label, detail }), 'error');
			this.host.showWarning(t('Wispkit：{tool} 执行失败 —— {detail}', { tool: tool.label, detail }));
		}
	}

	private async runFileAction(action: string, targets: readonly string[]): Promise<void> {
		try {
			switch (action) {
				case 'wispkit.subtree.cut':
				case 'wispkit.subtree.copy': {
					const op = action === 'wispkit.subtree.cut' ? 'cut' : 'copy';
					this.clipboard = { op, paths: [...targets] };
					await this.status(op === 'cut' ? t('已剪切 {count} 项', { count: targets.length }) : t('已复制 {count} 项', { count: targets.length }));
					return;
				}
				case 'wispkit.subtree.paste':
					await this.pasteInto(targets);
					return;
				case 'wispkit.subtree.rename':
					await this.renameEntry(targets[0]);
					return;
				case 'wispkit.subtree.delete':
					await this.deleteEntries(targets);
					return;
				case 'wispkit.subtree.newFile':
					await this.createEntry(targets, false);
					return;
				case 'wispkit.subtree.newFolder':
					await this.createEntry(targets, true);
					return;
				case 'wispkit.subtree.compare':
					await this.compareEntries(targets);
					return;
				case 'wispkit.subtree.openInTerminal':
					await this.openInTerminal(targets);
					return;
				case 'wispkit.subtree.openInVSCode':
					await this.openInVSCode(targets);
					return;
				case 'wispkit.subtree.openInSystemExplorer':
					await this.openInSystemExplorer(targets);
					return;
				case 'wispkit.subtree.openDefault':
					await this.openDefault(targets);
					return;
				case 'wispkit.subtree.moveTo':
					await this.moveEntries(targets);
					return;
				default:
					await this.status(t('未知操作：{action}', { action }), 'error');
					return;
			}
		} catch (error) {
			const detail = error instanceof Error ? error.message : String(error);
			await this.status(t('操作失败：{detail}', { detail }), 'error');
			this.host.showWarning(t('Wispkit：操作失败 —— {detail}', { detail }));
		}
	}

	private async pasteInto(targets: readonly string[]): Promise<void> {
		const state = this.clipboard;
		if (!state) {
			await this.status(t('剪贴板是空的：先「复制」或「剪切」几个条目。'), 'error');
			return;
		}
		const directory = resolvePasteDirectory(
			targets,
			path => this.isDirectoryCached(path),
			path => this.host.pathOps.dirname(path),
			this.host.rootPath,
		);
		if (!isInsideSubtree(this.host.rootPath, directory, this.host.pathOps)) {
			await this.status(t('粘贴目标不在当前子树范围内。'), 'error');
			return;
		}
		const existing = new Set((await this.host.fs.readDirectory(directory)).map(entry => entry.name));
		const names = pasteTargetNames(state.paths, existing, path => this.host.pathOps.basename(path));
		for (let index = 0; index < state.paths.length; index += 1) {
			const sourcePath = state.paths[index];
			const name = names[index];
			if (sourcePath === undefined || name === undefined) {
				continue;
			}
			const destination = this.host.pathOps.join(directory, name);
			await this.host.fs.copy(sourcePath, destination, false);
			if (state.op === 'cut') {
				await this.host.fs.delete(sourcePath, true, true);
			}
		}
		if (state.op === 'cut') {
			this.clipboard = undefined;
		}
		const target = this.host.pathOps.basename(directory) || directory;
		await this.status(state.op === 'cut'
			? t('已移动 {count} 项到 {target}', { count: state.paths.length, target })
			: t('已粘贴 {count} 项到 {target}', { count: state.paths.length, target }));
	}

	private isDirectoryCached(target: string): boolean {
		for (const entries of this.levelEntries.values()) {
			const found = entries.find(entry => entry.path === target);
			if (found) {
				return found.isDirectory;
			}
		}
		return false;
	}

	private async renameEntry(target: string | undefined): Promise<void> {
		if (!target) {
			await this.status(t('请先在子树里选中一个条目。'), 'error');
			return;
		}
		const currentName = this.host.pathOps.basename(target);
		const dot = currentName.lastIndexOf('.');
		const input = await this.host.showInputBox({
			prompt: t('重命名 {name}', { name: currentName }),
			value: currentName,
			valueSelection: [0, dot > 0 ? dot : currentName.length],
			validateInput: value => validateEntryName(value),
		});
		if (input === undefined || input.trim() === currentName) {
			return;
		}
		const name = input.trim();
		const problem = validateEntryName(name);
		if (problem) {
			await this.status(problem, 'error');
			return;
		}
		await this.host.fs.rename(target, this.host.pathOps.join(this.host.pathOps.dirname(target), name), false);
		await this.status(t('已重命名为 {name}', { name }));
	}

	private async deleteEntries(targets: readonly string[]): Promise<void> {
		if (targets.length === 0) {
			await this.status(t('请先在子树里选中要删除的条目。'), 'error');
			return;
		}
		const [firstTarget = ''] = targets;
		const confirmed = await this.host.showQuickPick(
			[{ label: t('删除') }],
			{ placeHolder: deleteConfirmation(targets.length, this.host.pathOps.basename(firstTarget)) },
		);
		if (!confirmed) {
			await this.status(t('已取消删除'));
			return;
		}
		const failures: string[] = [];
		for (const target of targets) {
			try {
				await this.host.fs.delete(target, true, true);
			} catch (error) {
				failures.push(t('{name}：{message}', {
					name: this.host.pathOps.basename(target),
					message: error instanceof Error ? error.message : String(error),
				}));
			}
		}
		const scope = targets.length > 1 ? t('（{count} 项）', { count: targets.length }) : '';
		if (failures.length > 0) {
			await this.status(t('删除失败{scope}：{detail}', { scope, detail: failures[0] }), 'error');
			this.host.showWarning(t('Wispkit：删除失败 —— {detail}', { detail: failures[0] }));
		} else {
			await this.status(t('已删除{scope}', { scope }));
		}
	}

	private async createEntry(targets: readonly string[], asFolder: boolean): Promise<void> {
		const [selected] = targets;
		const directory = selected === undefined
			? this.host.rootPath
			: (this.isDirectoryCached(selected) ? selected : this.host.pathOps.dirname(selected));
		if (!isInsideSubtree(this.host.rootPath, directory, this.host.pathOps)) {
			await this.status(t('目标目录不在当前子树范围内。'), 'error');
			return;
		}
		const existing = new Set((await this.host.fs.readDirectory(directory)).map(entry => entry.name));
		const suggested = uniqueName(existing, asFolder ? t('新建文件夹') : t('新建文件.txt'));
		const dot = suggested.lastIndexOf('.');
		const input = await this.host.showInputBox({
			prompt: asFolder
				? t('新建文件夹于 {name}', { name: this.host.pathOps.basename(directory) || directory })
				: t('新建文件于 {name}', { name: this.host.pathOps.basename(directory) || directory }),
			value: suggested,
			valueSelection: [0, asFolder ? suggested.length : (dot > 0 ? dot : suggested.length)],
			validateInput: value => validateEntryName(value),
		});
		if (input === undefined) {
			return;
		}
		const name = input.trim();
		const problem = validateEntryName(name);
		if (problem) {
			await this.status(problem, 'error');
			return;
		}
		const target = this.host.pathOps.join(directory, name);
		if (asFolder) {
			await this.host.fs.createDirectory(target);
		} else {
			await this.host.fs.writeFile(target, new Uint8Array());
		}
		await this.status(t('已新建 {name}', { name }));
	}

	private async compareEntries(targets: readonly string[]): Promise<void> {
		if (targets.length !== 2) {
			await this.status(t('比较需要恰好选中两个文件。'), 'error');
			return;
		}
		const [left, right] = targets;
		if (left === undefined || right === undefined) {
			return;
		}
		await this.host.executeCommand(
			'vscode.diff',
			left,
			right,
			`${this.host.pathOps.basename(left)} ↔ ${this.host.pathOps.basename(right)}`,
		);
	}

	private async openInTerminal(targets: readonly string[]): Promise<void> {
		const target = targets[0];
		if (!target) {
			await this.status(t('请先在子树里选中一个条目。'), 'error');
			return;
		}
		const folder = await this.folderFor(target);
		if (!isInsideSubtree(this.host.rootPath, folder, this.host.pathOps)) {
			await this.status(t('这个路径不在当前子树范围内。'), 'error');
			return;
		}
		const name = this.host.pathOps.basename(folder) || folder;
		const terminal = this.host.createTerminal({ name, cwd: folder });
		terminal.show();
		await this.status(t('已在内置终端中打开 {name}', { name }));
	}

	private async openInVSCode(targets: readonly string[]): Promise<void> {
		const target = targets[0];
		if (!target) {
			await this.status(t('请先在子树里选中一个条目。'), 'error');
			return;
		}
		const folder = await this.folderFor(target);
		await this.host.executeCommand('vscode.openFolder', folder, { forceNewWindow: true });
	}

	private async openInSystemExplorer(targets: readonly string[]): Promise<void> {
		const target = targets[0];
		if (!target) {
			await this.status(t('请先在子树里选中一个条目。'), 'error');
			return;
		}
		const folder = await this.folderFor(target);
		const name = this.host.pathOps.basename(folder) || folder;
		try {
			await this.host.openWithSystem(folder);
		} catch (error) {
			const detail = error instanceof Error ? error.message : String(error);
			await this.status(t('无法在系统资源管理器中打开 {name}：{detail}', { name, detail }), 'error');
			this.host.showWarning(t('Wispkit：无法打开系统资源管理器 —— {detail}', { detail }));
			return;
		}
		await this.status(t('已在系统资源管理器中打开 {name}', { name }));
	}

	private async openDefault(targets: readonly string[]): Promise<void> {
		const target = targets[0];
		if (!target) {
			await this.status(t('请先在子树里选中一个条目。'), 'error');
			return;
		}
		const name = this.host.pathOps.basename(target) || target;
		try {
			await this.host.openWithSystem(target);
		} catch (error) {
			const detail = error instanceof Error ? error.message : String(error);
			await this.status(t('无法用默认应用打开 {name}：{detail}', { name, detail }), 'error');
			this.host.showWarning(t('Wispkit：无法用默认应用打开 —— {detail}', { detail }));
			return;
		}
		await this.status(t('已用默认应用打开 {name}', { name }));
	}

	private async moveEntries(targets: readonly string[]): Promise<void> {
		if (targets.length === 0) {
			await this.status(t('请先在子树里选中要移动的条目。'), 'error');
			return;
		}
		const [firstTarget = ''] = targets;
		const destination = await this.host.pickDirectory({
			title: targets.length === 1
				? t('移动「{name}」到…', { name: this.host.pathOps.basename(firstTarget) })
				: t('移动 {count} 项到…', { count: targets.length }),
		});
		if (!destination) {
			return;
		}
		if (!isInsideSubtree(this.host.rootPath, destination, this.host.pathOps)) {
			await this.status(t('目标目录不在当前子树范围内。'), 'error');
			return;
		}

		const failures: string[] = [];
		const moved: string[] = [];
		for (const target of targets) {
			const name = this.host.pathOps.basename(target);
			if (destination === target || isInsideSubtree(target, destination, this.host.pathOps)) {
				failures.push(t('{name}：不能移动到它自己或它的子目录里', { name }));
				continue;
			}
			const next = this.host.pathOps.join(destination, name);
			try {
				await this.host.fs.rename(target, next, false);
				moved.push(target);
			} catch {
				try {
					await this.host.fs.copy(target, next, false);
					await this.host.fs.delete(target, true, true);
					moved.push(target);
				} catch (copyError) {
					const detail = copyError instanceof Error ? copyError.message : String(copyError);
					failures.push(t('{name}：{message}', { name, message: detail }));
				}
			}
		}

		const scope = targets.length > 1 ? t('（{count} 项）', { count: targets.length }) : '';
		const folderName = this.host.pathOps.basename(destination) || destination;
		if (failures.length > 0) {
			await this.status(t('移动失败{scope}：{detail}', { scope, detail: failures[0] }), 'error');
			this.host.showWarning(t('Wispkit：移动失败 —— {detail}', { detail: failures[0] }));
		} else {
			await this.status(t('已移动 {count} 项到 {target}', { count: moved.length, target: folderName }));
		}
	}

	private async openEntry(targetPath: string, convert: boolean): Promise<void> {
		try {
			if (convert) {
				if (targetPath && isInsideSubtree(this.host.rootPath, targetPath, this.host.pathOps)) {
					await this.host.executeCommand('wispkit.convert', targetPath);
				}
				return;
			}
			await this.host.executeCommand('vscode.open', targetPath);
		} catch (error) {
			await this.status(t('打开失败：{detail}', { detail: error instanceof Error ? error.message : String(error) }), 'error');
		}
	}

	// ── 拖入 / 拖出 ───────────────────────────────────────────────────────

	private async refreshLevelsFor(paths: readonly string[]): Promise<void> {
		const directories = new Set<string>();
		for (const target of paths) {
			directories.add(this.host.pathOps.dirname(target));
		}
		for (const directory of directories) {
			if (this.levelEntries.has(directory)) {
				await this.readLevel(directory, '');
			}
		}
	}

	private async handleDragOut(message: Record<string, unknown>): Promise<void> {
		const paths = this.readPaths(message);
		if (paths.length === 0) {
			return;
		}
		const moveRequested = message.moveRequested === true;
		if (this.host.platform !== 'win32' || this.host.isRemote) {
			await this.host.writeClipboardText(paths.join('\r\n'));
			await this.status(t('已把条目路径复制到剪贴板（拖出到系统只支持本机 Windows）。'));
			return;
		}
		const folder = await this.host.findExplorerDropTarget(this.host.dropTargetScriptPath);
		if (folder) {
			await this.copyOrMoveDroppedPaths(paths, folder, moveRequested, false);
			return;
		}
		const copied = await this.host.copyPathsToSystemClipboard(paths);
		if (copied) {
			await this.status(t('已把 {count} 个条目放入剪贴板，在资源管理器里 Ctrl+V 即可粘贴。', { count: paths.length }));
			this.host.showInformation(t('Wispkit：已把文件放入剪贴板，可在资源管理器里按 Ctrl+V 粘贴。'));
			return;
		}
		await this.status(t('没有找到可放置的资源管理器窗口。'), 'error');
	}

	private async handleDrop(message: Record<string, unknown>): Promise<void> {
		const targetDir = String(message.targetDir ?? '');
		if (!targetDir || !isInsideSubtree(this.host.rootPath, targetDir, this.host.pathOps)) {
			await this.status(t('拖放目标不在当前子树范围内。'), 'error');
			return;
		}
		const targetStat = await this.host.fs.stat(targetDir);
		if (!targetStat) {
			await this.status(t('拖放目标不可用：{detail}', { detail: t('目标不存在或无法访问。') }), 'error');
			return;
		}
		if (!targetStat.isDirectory) {
			await this.status(t('拖放目标不是文件夹。'), 'error');
			return;
		}

		const files = this.readDroppedFiles(message.files);
		const strings = this.readDroppedStrings(message.strings);
		if (files.length === 0 && strings.length === 0) {
			await this.status(t('拖入的内容为空或无法读取。'), 'error');
			return;
		}

		try {
			const sourcePaths = await this.resolveDroppedPaths(strings);
			if (sourcePaths.length > 0) {
				await this.copyOrMoveDroppedPaths(sourcePaths, targetDir, isMoveDropRequested(message));
				return;
			}
			const resourceHint = strings.some(item => {
				const mime = normalizeMime(item.mime);
				return mime === 'text/html'
					|| (mime === 'text/uri-list' && parseUriList(item.text).some(uri => /^https?:/i.test(uri)));
			});
			if (files.length > 0 && resourceHint) {
				const file = files.find(item => item.bytes && item.bytes.byteLength > 0);
				if (file) {
					await this.saveDroppedResource(file.mime, undefined, file.bytes, file.name, targetDir);
					return;
				}
			}
			if (files.length > 0) {
				await this.importDroppedFiles(files, targetDir);
				return;
			}
			const primary = pickPrimaryString(strings);
			if (!primary) {
				await this.status(t('拖入的内容里没有可保存的资源。'), 'error');
				return;
			}
			await this.saveDroppedString(primary, targetDir);
		} catch (error) {
			const detail = error instanceof Error ? error.message : String(error);
			await this.status(t('处理拖入内容失败：{detail}', { detail }), 'error');
			this.host.showWarning(t('Wispkit：处理拖入内容失败 —— {detail}', { detail }));
		}
	}

	private async resolveDroppedPaths(strings: readonly DroppedString[]): Promise<string[]> {
		const candidates: string[] = [];
		const uriList = strings
			.filter(item => normalizeMime(item.mime) === 'text/uri-list')
			.map(item => item.text)
			.join('\r\n');
		for (const entry of parseUriList(uriList)) {
			const uri = entry.startsWith('file:') ? entry : undefined;
			if (uri) {
				try {
					const fsPath = new URL(uri).pathname;
					if (fsPath) {
						candidates.push(decodeURIComponent(fsPath));
					}
				} catch {
					// 非法 file URI 忽略
				}
			}
		}
		if (candidates.length === 0) {
			const plain = strings
				.filter(item => normalizeMime(item.mime) === 'text/plain')
				.map(item => item.text)
				.join('\r\n');
			candidates.push(...parsePlainPathList(plain));
		}
		const out: string[] = [];
		const seen = new Set<string>();
		for (const candidate of candidates) {
			const key = candidate.toLowerCase();
			if (!candidate || seen.has(key)) {
				continue;
			}
			seen.add(key);
			const stat = await this.host.fs.stat(candidate);
			if (stat) {
				out.push(candidate);
			}
		}
		return out;
	}

	private async copyOrMoveDroppedPaths(
		sources: readonly string[],
		targetDir: string,
		moveByModifier: boolean,
		ask = true,
	): Promise<void> {
		const targetName = shortName(this.host.pathOps.basename(targetDir) || targetDir, 30);
		let operation: 'copy' | 'move';
		if (moveByModifier) {
			operation = 'move';
		} else if (!ask) {
			operation = 'copy';
		} else {
			const choice = await this.host.showQuickPick(
				[
					{ label: `$(files) ${t('复制')}`, description: t('保留源文件，把副本放到目标文件夹'), operation: 'copy' },
					{ label: `$(move) ${t('移动')}`, description: t('把源文件移到目标文件夹（源位置删除）'), operation: 'move' },
				],
				{
					placeHolder: sources.length > 1
						? t('把 {count} 个条目放到 {target}：复制还是移动？', { count: sources.length, target: targetName })
						: t('把「{name}」放到 {target}：复制还是移动？', { name: shortName(this.host.pathOps.basename(sources[0] ?? ''), 30), target: targetName }),
					ignoreFocusOut: true,
				},
			);
			if (!choice?.operation) {
				await this.status(t('已取消拖入。'));
				return;
			}
			operation = choice.operation;
		}

		const existing = new Set((await this.host.fs.readDirectory(targetDir)).map(entry => entry.name));
		const existingLower = new Set([...existing].map(name => name.toLowerCase()));
		const conflicts = sources.filter(source => existingLower.has(this.host.pathOps.basename(source).toLowerCase()));
		let mode: 'overwrite' | 'rename' | 'cancel' = 'rename';
		if (conflicts.length > 0) {
			const conflictChoice = await this.host.showQuickPick(
				[
					{ label: `$(warning) ${t('覆盖')}`, description: t('目标文件夹里已有同名条目（{names}）', { names: conflicts.map(name => this.host.pathOps.basename(name)).join(t('、')) }), value: 'overwrite' },
					{ label: `$(diff-renamed) ${t('自动重命名')}`, description: t('用「副本」后缀避开冲突'), value: 'rename' },
					{ label: `$(close) ${t('取消')}`, value: 'cancel' },
				],
				{ placeHolder: t('目标文件夹里有 {count} 个同名条目，怎么处理？', { count: conflicts.length }), ignoreFocusOut: true },
			);
			if (!conflictChoice || conflictChoice.value === 'cancel') {
				await this.status(t('已取消拖入。'));
				return;
			}
			mode = conflictChoice.value as 'overwrite' | 'rename';
		}

		const names = mode === 'rename'
			? pasteTargetNames(sources, existing, path => this.host.pathOps.basename(path))
			: sources.map(source => this.host.pathOps.basename(source));
		const failures: string[] = [];
		const touched: string[] = [];

		for (let index = 0; index < sources.length; index += 1) {
			const source = sources[index];
			const name = names[index];
			if (source === undefined || name === undefined) {
				continue;
			}
			const destination = this.host.pathOps.join(targetDir, name);
			if (destination === source) {
				continue;
			}
			try {
				const stat = await this.host.fs.stat(source);
				if (stat?.isDirectory && isInsideSubtree(source, targetDir, this.host.pathOps)) {
					failures.push(t('{name}：不能把文件夹放到它自己里面', { name: this.host.pathOps.basename(source) }));
					continue;
				}
				if (operation === 'copy') {
					await this.host.fs.copy(source, destination, mode === 'overwrite');
				} else {
					await this.movePath(source, destination, mode === 'overwrite');
					touched.push(this.host.pathOps.dirname(source));
				}
			} catch (error) {
				failures.push(t('{name}：{message}', { name: this.host.pathOps.basename(source), message: error instanceof Error ? error.message : String(error) }));
			}
		}

		await this.refreshLevelsFor([...touched, targetDir]);
		if (failures.length > 0) {
			await this.status(t('拖入失败：{message}', { message: failures[0] }), 'error');
			this.host.showWarning(t('Wispkit：拖入失败 —— {message}', { message: failures[0] }));
		} else {
			await this.status(t('已{operation} {count} 个条目到 {target}', {
				operation: operation === 'copy' ? t('复制') : t('移动'),
				count: sources.length,
				target: targetName,
			}));
		}
	}

	private async movePath(source: string, destination: string, overwrite: boolean): Promise<void> {
		try {
			await this.host.fs.rename(source, destination, overwrite);
			return;
		} catch {
			// 跨卷 / 目标被占用时 rename 失败，走复制再删
		}
		await this.host.fs.copy(source, destination, overwrite);
		await this.host.fs.delete(source, true, true);
	}

	private async importDroppedFiles(files: readonly DroppedFile[], targetDir: string): Promise<void> {
		const usable = files.filter(file => file.bytes && file.bytes.byteLength > 0);
		const broken = files.find(file => file.error || !file.bytes);
		if (usable.length === 0) {
			await this.status(broken?.error || t('拖入的文件没有可读取的内容。'), 'error');
			return;
		}
		const existing = new Set((await this.host.fs.readDirectory(targetDir)).map(entry => entry.name));
		const desiredNames = usable.map((file, index) => {
			const name = this.host.pathOps.basename(String(file.name ?? '').replace(/[\\/]+/g, '/'));
			return name && !validateEntryName(name) ? name : `拖入文件-${index + 1}`;
		});
		const names = pasteTargetNames(desiredNames, existing, name => name);
		const failures: string[] = [];
		for (let index = 0; index < usable.length; index += 1) {
			const file = usable[index];
			const name = names[index];
			if (file === undefined || name === undefined) {
				continue;
			}
			try {
				await this.host.fs.writeFile(this.host.pathOps.join(targetDir, name), file.bytes ?? new Uint8Array());
			} catch (error) {
				failures.push(t('{name}：{message}', { name: file.name, message: error instanceof Error ? error.message : String(error) }));
			}
		}
		await this.refreshLevelsFor([targetDir]);
		if (failures.length > 0) {
			await this.status(t('拖入失败：{message}', { message: failures[0] }), 'error');
			this.host.showWarning(t('Wispkit：拖入失败 —— {message}', { message: failures[0] }));
		} else {
			await this.status(t('已复制 {count} 个文件到 {target}', { count: usable.length, target: shortName(this.host.pathOps.basename(targetDir) || targetDir) }));
		}
	}

	private async saveDroppedResource(
		mime: string,
		text: string | undefined,
		bytes: Uint8Array | undefined,
		fileName: string,
		targetDir: string,
	): Promise<void> {
		const types = storageTypesFor(mime, fileName);
		const picked = await this.host.showQuickPick(
			types.map(type => ({ label: type.label, description: type.description, value: type.id, type })),
			{ placeHolder: t('选择保存类型') },
		);
		if (!picked) {
			await this.status(t('已取消拖入。'));
			return;
		}
		const type = (picked as SubtreeQuickPickItem & { type?: { extension: string } }).type;
		const extension = type?.extension ?? '.bin';
		const suggested = suggestedFileName(mime, text ?? '', extension) || fileName || '拖入资源';
		const existing = new Set((await this.host.fs.readDirectory(targetDir)).map(entry => entry.name));
		const name = uniqueName(existing, suggested);
		const content = renderContentForType(
			{ id: 'picked', label: name, extension },
			{ mime, text, bytes },
		);
		if (content.bytes) {
			await this.host.fs.writeFile(this.host.pathOps.join(targetDir, name), content.bytes);
		} else {
			await this.host.fs.writeFile(this.host.pathOps.join(targetDir, name), new TextEncoder().encode(content.text ?? ''));
		}
		await this.refreshLevelsFor([targetDir]);
		await this.status(t('已保存 {name} 到 {target}', {
			name,
			target: this.host.pathOps.basename(targetDir) || targetDir,
		}));
	}

	private async saveDroppedString(primary: DroppedString, targetDir: string): Promise<void> {
		const data = decodeDataUrl(primary.text);
		if (data) {
			await this.saveDroppedResource(data.mime, undefined, data.bytes, '', targetDir);
			return;
		}
		await this.saveDroppedResource(primary.mime, primary.text, undefined, '', targetDir);
	}

	private readDroppedStrings(value: unknown): DroppedString[] {
		if (!Array.isArray(value)) {
			return [];
		}
		const out: DroppedString[] = [];
		for (const raw of value) {
			if (!raw || typeof raw !== 'object') {
				continue;
			}
			const item = raw as Record<string, unknown>;
			if (item.kind !== 'string' || typeof item.mime !== 'string' || typeof item.text !== 'string') {
				continue;
			}
			out.push({ kind: 'string', mime: item.mime, text: item.text });
		}
		return out;
	}

	private readDroppedFiles(value: unknown): DroppedFile[] {
		if (!Array.isArray(value)) {
			return [];
		}
		const out: DroppedFile[] = [];
		for (const raw of value) {
			if (!raw || typeof raw !== 'object') {
				continue;
			}
			const item = raw as Record<string, unknown>;
			const name = typeof item.name === 'string' ? item.name.replace(/[\\/]+/g, '/') : '';
			if (!name) {
				continue;
			}
			out.push({
				kind: 'file',
				name: this.host.pathOps.basename(name),
				mime: typeof item.mime === 'string' ? item.mime : 'application/octet-stream',
				size: typeof item.size === 'number' && Number.isFinite(item.size) ? item.size : 0,
				lastModified: typeof item.lastModified === 'number' ? item.lastModified : 0,
				bytes: this.toBytes(item.data),
				error: typeof item.error === 'string' ? item.error : undefined,
				sourcePath: typeof item.sourcePath === 'string' ? item.sourcePath : undefined,
			});
		}
		return out;
	}

	private toBytes(value: unknown): Uint8Array | undefined {
		if (value instanceof Uint8Array) {
			return value;
		}
		if (value instanceof ArrayBuffer) {
			return new Uint8Array(value);
		}
		if (ArrayBuffer.isView(value)) {
			const view = value as ArrayBufferView;
			return new Uint8Array(view.buffer, view.byteOffset, view.byteLength);
		}
		return undefined;
	}
}
