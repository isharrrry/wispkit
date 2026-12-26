import * as vscode from 'vscode';
import * as os from 'node:os';
import * as path from 'node:path';
import { execFile, spawn } from 'node:child_process';
import { columnDefinition, formatCell, resolveColumns, type ColumnId } from './subtree/columns';
import { formatCommandLine, parseTools, resolveToolInvocation, type SubtreeToolConfig } from './subtree/config';
import { extractFileIcons } from './subtree/fileIcons';
import { isExecutablePath, isShellLinkPath } from './shellLink/policy';
import { collectExplorerCommands, filterAvailableCommands, hasExplorerContextMenu, localizeCommands, nlsFileCandidates, withSystemTerminalChildren, type ExplorerCommand, type ExtensionContribution } from './subtree/explorerCommands';
import { resolveLocale, t } from './i18n';
import { systemTerminalOptions } from './resourceTree/systemTerminal';
import { launchSystemTerminal } from './resourceTree/systemTerminalLaunch';
import {
	deleteConfirmation,
	describeClipboard,
	pasteTargetNames,
	resolvePasteDirectory,
	uniqueName,
	validateEntryName,
	type ClipboardState,
} from './subtree/fileActions';
import {
	decodeDataUrl,
	isMoveDropRequested,
	normalizeMime,
	parsePlainPathList,
	parseUriList,
	pickPrimaryString,
	renderContentForType,
	shortName,
	stemOfFileName,
	storageTypesFor,
	suggestedFileName,
	type DroppedFile,
	type DroppedString,
	type StorageType,
} from './subtree/drop';
import { renderSubtreePage, type SubtreeViewConfig } from './subtree/page';
import { findIconThemeFile, loadIconThemeDefinition, toWebviewIconTheme } from './subtree/iconThemeHost';
import type { IconThemeDefinition } from './subtree/iconTheme';
import { DEFAULT_SORT, parseSortState, sortEntries, type SortState } from './subtree/sort';
import type { TreeEntry } from './subtree/types';
import { strictContentSecurityPolicy } from './util/csp';
import { generateNonce } from './util/nonce';
import { openPathWithSystem } from './util/openSystem';

export const SUBTREE_VIEW_TYPE = 'wispkit.subtree';

/** 一次最多返回多少个子项：目录上千条时一次性塞进 webview 会把界面拖死。 */
const MAX_ENTRIES = 2000;

interface SubtreeRow {
	readonly name: string;
	readonly path: string;
	readonly isDirectory: boolean;
	/** 父目录：拖放落到文件行上时，目标目录取它的父目录。 */
	readonly parentPath: string;
	/** 按当前列定义格式化好的文本，前端直接摆放（列定义只有一份实现）。 */
	readonly cells: Readonly<Record<string, string>>;
}

interface ReadResult {
	readonly rows: SubtreeRow[];
	/** 原始条目：排序改的是顺序而不是内容，所以缓存下来重排即可，不必重读盘。 */
	readonly entries: TreeEntry[];
	readonly error?: string;
}

function isInside(rootPath: string, candidate: string): boolean {
	const relative = path.relative(rootPath, candidate);
	return relative === '' || (!relative.startsWith('..') && !path.isAbsolute(relative));
}

/**
 * 读扩展的 nls 文件：**当前语言优先，英文主版补缺**。
 *
 * 必须合并而不是二选一：扩展新增词条时经常只补 `package.nls.json`，中文包里还没有这条，
 * 这时若只读中文包，`nls[key]` 取不到值，界面就会退回派生名。
 */
async function readExtensionNls(extensionUri: vscode.Uri): Promise<Record<string, string> | undefined> {
	let merged: Record<string, string> | undefined;

	for (const file of nlsFileCandidates(vscode.env.language)) {
		try {
			const bytes = await vscode.workspace.fs.readFile(vscode.Uri.joinPath(extensionUri, file));
			const parsed: unknown = JSON.parse(new TextDecoder('utf-8').decode(bytes));
			if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
				continue;
			}
			const out: Record<string, string> = {};
			for (const [key, value] of Object.entries(parsed as Record<string, unknown>)) {
				if (typeof value === 'string') {
					out[key] = value;
				}
			}
			if (!merged) {
				merged = out;
				// 第一个可读的就是英文主版（或界面语言本来就是英文）→ 没有可补的
				if (file === 'package.nls.json') {
					return merged;
				}
				continue;
			}
			for (const [key, value] of Object.entries(out)) {
				if (!(key in merged)) {
					merged[key] = value;
				}
			}
			return merged;
		} catch {
			// 该语言没有 nls 文件就继续尝试下一个候选；全部缺失时交给 resolveCommandLabel 走派生名
		}
	}
	return merged;
}

/** 内置白名单里不存在的命令直接从界面上消失 —— 只筛内置，扩展贡献的留到执行时校验。 */
export async function availableExplorerCommands(): Promise<ExplorerCommand[]> {
	const contributions: ExtensionContribution[] = [];
	// 只有真的贡献了 explorer/context 的扩展才值得为它读一次 nls（异步 IO，不做无谓的）
	for (const extension of vscode.extensions.all) {
		if (!hasExplorerContextMenu(extension.packageJSON)) {
			continue;
		}
		contributions.push({
			id: extension.id,
			packageJson: extension.packageJSON,
			nls: await readExtensionNls(extension.extensionUri),
		});
	}

	const available = new Set(await vscode.commands.getCommands(true));
	return filterAvailableCommands(collectExplorerCommands(contributions), available);
}

function buildRows(
	entries: readonly TreeEntry[],
	columns: readonly ColumnId[],
	owner: string,
	sort: SortState,
): SubtreeRow[] {
	return sortEntries(entries, sort, owner).map(entry => {
		const cells: Record<string, string> = {};
		for (const column of columns) {
			cells[column] = formatCell(column, entry, { owner });
		}
		return {
			name: entry.name,
			path: entry.path,
			isDirectory: entry.isDirectory,
			parentPath: path.dirname(entry.path),
			cells,
		};
	});
}

/** 前端来的路径数组：新协议是 `paths`，同时兼容旧的单个 `path`。 */
function readPaths(message: Record<string, unknown>): string[] {
	if (Array.isArray(message.paths)) {
		return message.paths.filter((item): item is string => typeof item === 'string' && item.length > 0);
	}
	return typeof message.path === 'string' && message.path ? [message.path] : [];
}

/** 运行一次 PowerShell，返回是否成功 + stdout；失败不抛异常（拖出只是尽力而为）。 */
function runPowerShell(args: readonly string[], timeout: number): Promise<{ ok: boolean; stdout: string }> {
	return new Promise(resolve => {
		execFile('powershell.exe', [...args], { timeout, windowsHide: true, maxBuffer: 1024 * 1024 }, (error, stdout) => {
			resolve({ ok: !error, stdout: String(stdout ?? '') });
		});
	});
}

/** 光标下的资源管理器窗口当前目录；不是资源管理器 / 拿不到目录时返回空串。 */
export async function findExplorerDropTarget(scriptPath: string): Promise<string> {
	try {
		const result = await runPowerShell(['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', scriptPath], 8000);
		if (!result.ok) {
			return '';
		}
		const line = result.stdout.trim().split(/\r?\n/).filter(Boolean).pop() ?? '{}';
		const parsed = JSON.parse(line) as { ok?: unknown; folder?: unknown };
		return parsed?.ok === true && typeof parsed.folder === 'string' ? parsed.folder : '';
	} catch {
		return '';
	}
}

/** 把文件列表放进 Windows 剪贴板（CF_HDROP），资源管理器里可直接 Ctrl+V。 */
export async function copyPathsToSystemClipboard(paths: readonly string[]): Promise<boolean> {
	const encoded = Buffer.from(JSON.stringify(paths), 'utf8').toString('base64');
	const script = [
		'Add-Type -AssemblyName System.Windows.Forms',
		`$json=[Text.Encoding]::UTF8.GetString([Convert]::FromBase64String('${encoded}'))`,
		'$items=ConvertFrom-Json $json',
		'$list=New-Object System.Collections.Specialized.StringCollection',
		'foreach($p in $items){[void]$list.Add([string]$p)}',
		'[System.Windows.Forms.Clipboard]::SetFileDropList($list)',
	].join('; ');
	// 剪贴板偶尔被其他进程占用（OpenClipboard failed），重试几次即可
	for (let attempt = 0; attempt < 3; attempt += 1) {
		const result = await runPowerShell(['-NoProfile', '-STA', '-ExecutionPolicy', 'Bypass', '-Command', script], 10000);
		if (result.ok) {
			return true;
		}
		await new Promise(resolve => setTimeout(resolve, 150));
	}
	return false;
}

/**
 * 子树浏览面板。按文件夹复用：同一个文件夹重复点图标只 reveal，不叠新窗口。
 *
 * 目录读取走 `workspace.fs`（远程/虚拟工作区也能用），**懒加载** —— 展开哪层读哪层。
 */
export class SubtreePanel {
	private static readonly panels = new Map<string, SubtreePanel>();

	public static register(context: vscode.ExtensionContext): vscode.Disposable {
		const disposables: vscode.Disposable[] = [
			vscode.commands.registerCommand('wispkit.subtree.open', (uri?: vscode.Uri) => {
				const target = uri ?? vscode.workspace.workspaceFolders?.[0]?.uri;
				if (!target) {
					void vscode.window.showWarningMessage(t('没有可浏览的文件夹：请从资源管理器里右键一个文件夹。'));
					return;
				}
				void SubtreePanel.open(context, target);
			}),
		];

		const configurationSubscription = vscode.workspace.onDidChangeConfiguration(event => {
			if (!event.affectsConfiguration('wispkit.subtree')) {
				return;
			}
			for (const panel of SubtreePanel.panels.values()) {
				void panel.refreshConfig();
			}
		});

		disposables.push(configurationSubscription);
		return vscode.Disposable.from(...disposables);
	}

	public static async open(context: vscode.ExtensionContext, folderUri: vscode.Uri): Promise<SubtreePanel> {
		try {
			return await SubtreePanel.openInner(context, folderUri);
		} catch (error) {
			console.error('[wispkit-subtree] open failed:', error instanceof Error ? error.stack ?? error.message : String(error));
			throw error;
		}
	}

	private static async openInner(context: vscode.ExtensionContext, folderUri: vscode.Uri): Promise<SubtreePanel> {
		const key = folderUri.fsPath.toLowerCase();
		const existing = SubtreePanel.panels.get(key);
		if (existing) {
			existing.panel.reveal(vscode.ViewColumn.Active);
			return existing;
		}

		// 先把命令可用性问清楚再建页面：内置命令 id 随 VS Code 版本变动，
		// 不存在的必须在首屏就不出现，而不是点下去才发现没反应。
		const commands = await availableExplorerCommands();

		// 图标主题必须在建面板之前定位：localResourceRoots 只能在这一刻给，而主题的 svg
		// 在 VS Code 安装目录里（本机是内置扩展 theme-modern-icons），不放进 roots 的话
		// asWebviewUri 出来的地址会被 webview 拒绝加载，图标会整片消失。
		const iconFile = findIconThemeFile();
		const iconRoot = iconFile ? vscode.Uri.joinPath(iconFile, '..') : undefined;
		const resourceRoots = iconRoot ? [context.extensionUri, iconRoot] : [context.extensionUri];

		const panel = vscode.window.createWebviewPanel(
			SUBTREE_VIEW_TYPE,
			t('子树：{name}', { name: path.basename(folderUri.fsPath) || folderUri.fsPath }),
			vscode.ViewColumn.Active,
			{
				enableScripts: true,
				enableForms: false,
				retainContextWhenHidden: true,
				localResourceRoots: resourceRoots,
			},
		);

		// 读盘解析要等 webview 存在（asWebviewUri 依赖它）；解析不出来就回退自绘 sprite。
		const iconTheme = await loadIconThemeDefinition();

		const instance = new SubtreePanel(context, folderUri, panel, commands, iconTheme);
		SubtreePanel.panels.set(key, instance);
		return instance;
	}

	private readonly owner = os.userInfo().username;
	private readonly disposables: vscode.Disposable[] = [];
	/** 已读过的层级（path → 原始条目），排序时用它重排，不必重新读盘。 */
	private readonly levelEntries = new Map<string, TreeEntry[]>();
	private sortState: SortState = DEFAULT_SORT;
	/** 自研文件操作的剪贴板；只活在面板实例里，关掉面板即失效。 */
	private clipboard: ClipboardState | undefined;
	private explorerCommands: readonly ExplorerCommand[];

	private constructor(
		private readonly context: vscode.ExtensionContext,
		private readonly folderUri: vscode.Uri,
		private readonly panel: vscode.WebviewPanel,
		commands: readonly ExplorerCommand[],
		private readonly iconTheme?: { definition: IconThemeDefinition; root: vscode.Uri },
	) {
		this.explorerCommands = commands;
		this.panel.webview.html = this.buildHtml();
		this.disposables.push(
			this.panel.webview.onDidReceiveMessage(message => void this.handleMessage(message)),
			this.panel.onDidDispose(() => this.dispose()),
		);
	}

	private get columns(): ColumnId[] {
		return resolveColumns(vscode.workspace.getConfiguration('wispkit').get('subtree.columns'));
	}

	private get tools(): SubtreeToolConfig[] {
		return parseTools(vscode.workspace.getConfiguration('wispkit').get('subtree.tools'));
	}

	private viewConfig(): SubtreeViewConfig {
		return {
			rootPath: this.folderUri.fsPath,
			rootName: path.basename(this.folderUri.fsPath) || this.folderUri.fsPath,
			owner: this.owner,
			columns: this.columns.map(id => columnDefinition(id)),
			commands: localizeCommands(
				withSystemTerminalChildren(this.explorerCommands, systemTerminalOptions(process.platform)),
				resolveLocale(vscode.env.language),
			).map(command => ({
				id: command.id,
				label: command.label,
				kind: command.kind,
				source: command.source,
				group: command.group,
				groupLabel: command.groupLabel,
				icon: command.icon,
				appliesTo: command.appliesTo,
				disabledReason: command.disabledReason,
				children: command.children,
			})),
			tools: this.tools.map(tool => ({ label: tool.label, command: tool.command, shell: tool.shell })),
			sort: { key: this.sortState.key, direction: this.sortState.direction },
			clipboard: describeClipboard(this.clipboard),
			typeAhead: vscode.workspace.getConfiguration('wispkit').get<boolean>('subtree.typeAhead', true),
			// 转不出 URI（主题不可解析 / asWebviewUri 抛错）时为 undefined，前端回退自绘 sprite。
			iconTheme: this.iconTheme
				? toWebviewIconTheme(this.iconTheme.definition, this.iconTheme.root, this.panel.webview)
				: undefined,
		};
	}

	private buildHtml(): string {
		const webview = this.panel.webview;
		const nonce = generateNonce();
		// 前端是自包含 ESM，直接引 media/ 下的源文件（不经 esbuild 打包，所以没有 dist 产物）。
		const toUri = (...parts: string[]): string =>
			webview.asWebviewUri(vscode.Uri.joinPath(this.context.extensionUri, ...parts)).toString();

		return renderSubtreePage({
			title: t('子树：{name}', { name: path.basename(this.folderUri.fsPath) }),
			csp: strictContentSecurityPolicy(webview.cspSource, nonce),
			nonce,
			runtimeScript: toUri('media', 'subtree.js'),
			runtimeStyle: toUri('media', 'subtree.css'),
			config: this.viewConfig(),
		});
	}

	private async refreshConfig(): Promise<void> {
		this.explorerCommands = await availableExplorerCommands();
		void this.panel.webview.postMessage({ type: 'wispkit.subtree.config', config: this.viewConfig() });
	}

	private async handleMessage(message: Record<string, unknown>): Promise<void> {
		if (!message || typeof message !== 'object') {
			return;
		}

		switch (message.type) {
			case 'wispkit.subtree.read':
				await this.readLevel(String(message.path ?? ''), String(message.requestId ?? ''));
				return;
			case 'wispkit.subtree.sort':
				await this.applySort(message);
				return;
			case 'wispkit.subtree.command':
				await this.runExplorerCommand(String(message.command ?? ''), readPaths(message));
				return;
			case 'wispkit.subtree.fileAction':
				await this.runFileAction(String(message.action ?? ''), readPaths(message));
				return;
			case 'wispkit.subtree.systemTerminal':
				await this.runSystemTerminal(String(message.kind ?? ''), readPaths(message));
				return;
			case 'wispkit.subtree.tool':
				await this.runTool(Number(message.index), readPaths(message));
				return;
			case 'wispkit.subtree.open':
				await this.openEntry(String(message.path ?? ''));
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

	/** 只读根目录之内的路径：前端传来的 path 不该能跳到别处去。 */
	private async readLevel(requestedPath: string, requestId: string): Promise<void> {
		const webview = this.panel.webview;

		if (!requestedPath || !isInside(this.folderUri.fsPath, requestedPath)) {
			await webview.postMessage({
				type: 'wispkit.subtree.level',
				requestId,
				path: requestedPath,
				rows: [],
				error: t('这个路径不在当前子树范围内。'),
			});
			return;
		}

		const result = await readDirectoryEntries(vscode.Uri.file(requestedPath), this.columns, this.owner, this.sortState);
		if (!result.error) {
			this.levelEntries.set(requestedPath, result.entries);
		}
		const icons = await this.iconsFor(result.entries);
		await webview.postMessage({
			type: 'wispkit.subtree.level',
			requestId,
			path: requestedPath,
			rows: result.rows,
			error: result.error,
			icons: icons && Object.keys(icons).length > 0 ? icons : undefined,
		});
	}

	/**
	 * 这一层里 `.lnk` / `.exe` 的真实图标。取不到就返回 undefined，前端照旧用图标主题，
	 * 绝不用占位图冒充。
	 *
	 * 不做「层」级缓存：`extractFileIcons` 自己按路径 + mtime + 大小缓存，命中时不会
	 * 再起进程；这样文件被替换后刷新一次就能拿到新图标。
	 */
	private async iconsFor(entries: readonly TreeEntry[]): Promise<Record<string, string> | undefined> {
		const icons = await extractFileIcons(entries.map(entry => ({
			path: entry.path,
			mtime: entry.mtime,
			size: entry.size,
		})));
		return icons.size === 0 ? undefined : Object.fromEntries(icons);
	}

	/** 排序：改状态 + 用缓存重排所有已加载层级，一个字节都不用重读。 */
	private async applySort(message: Record<string, unknown>): Promise<void> {
		const columns = this.columns;
		const state = parseSortState(message.key, message.direction, columns);
		if (!state) {
			this.status(t('排序请求无效（列不在当前配置里）'), 'error');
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
			await this.panel.webview.postMessage({
				type: 'wispkit.subtree.level',
				requestId: '',
				path: target,
				rows: buildRows(entries, columns, this.owner, this.sortState),
				icons: icons && Object.keys(icons).length > 0 ? icons : undefined,
			});
		}

		void this.panel.webview.postMessage({ type: 'wispkit.subtree.config', config: this.viewConfig() });
	}

	private status(message: string, kind?: 'error'): void {
		void this.panel.webview.postMessage({ type: 'wispkit.subtree.status', message, kind });
	}

	private async runExplorerCommand(command: string, targets: readonly string[]): Promise<void> {
		if (!command || targets.length === 0) {
			return;
		}

		// 内置白名单不保证每个 id 都存在（内置命令没有可枚举的清单），所以执行前再校验一次。
		const available = new Set(await vscode.commands.getCommands(true));
		if (!available.has(command)) {
			this.status(t('命令 {command} 不可用', { command }), 'error');
			void vscode.window.showWarningMessage(t('Wispkit：命令 {command} 不可用（可能来自未安装的扩展，或已被重命名）。', { command }));
			return;
		}

		const failures: string[] = [];
		for (const target of targets) {
			try {
				await vscode.commands.executeCommand(command, vscode.Uri.file(target));
			} catch (error) {
				failures.push(error instanceof Error ? error.message : String(error));
			}
		}

		const scope = targets.length > 1 ? t('（{count} 项）', { count: targets.length }) : '';
		if (failures.length > 0) {
			this.status(t('执行 {command} 失败{scope}：{detail}', { command, scope, detail: failures[0] }), 'error');
			void vscode.window.showWarningMessage(t('Wispkit：执行 {command} 失败 —— {detail}', { command, detail: failures[0] }));
			return;
		}
		this.status(t('已执行 {command}{scope}', { command, scope }));
	}

	/**
	 * 「系统终端打开」：在选中项所在目录启动**独立于 VS Code 的系统终端**。
	 *
	 * 选中的是文件时落到它的父目录（与资源管理器一致：对着文件点「在此处打开终端」，
	 * 终端落在文件所在文件夹）。逐项启动 —— 选中三个文件夹就是三个终端窗口，
	 * 而不是悄悄只取第一个。
	 */
	private async runSystemTerminal(kind: string, targets: readonly string[]): Promise<void> {
		const option = systemTerminalOptions(process.platform).find(item => item.kind === kind);
		if (!option) {
			this.status(t('当前平台不支持「{kind}」', { kind }), 'error');
			return;
		}
		if (targets.length === 0) {
			return;
		}

		const failures: string[] = [];
		for (const target of targets) {
			let folder = target;
			try {
				const stat = await vscode.workspace.fs.stat(vscode.Uri.file(target));
				if (!(stat.type & vscode.FileType.Directory)) {
					folder = path.dirname(target);
				}
			} catch {
				// stat 失败时按文件处理：终端落在父目录，一个失效条目不该把整批拖垮
				folder = path.dirname(target);
			}
			const outcome = await launchSystemTerminal(option.kind, folder);
			if (!outcome.ok) {
				failures.push(outcome.message);
			}
		}

		const scope = targets.length > 1 ? t('（{count} 项）', { count: targets.length }) : '';
		if (failures.length > 0) {
			this.status(t('打开系统终端失败{scope}：{detail}', { scope, detail: failures[0] }), 'error');
			void vscode.window.showWarningMessage(t('Wispkit：打开系统终端失败 —— {detail}', { detail: failures[0] }));
			return;
		}
		this.status(t('已在系统终端中打开{scope}', { scope }));
	}

	/**
	 * 自研文件操作。**对象永远是子树表格里的选中项**（`targets`）——
	 * 这正是不能用 `filesExplorer.*` 的原因：那些命令忽略传入的 uri，
	 * 只认资源管理器自己的选中状态，于是「对表格操作」变成了「对资源管理器操作」。
	 */
	private async runFileAction(action: string, targets: readonly string[]): Promise<void> {
		try {
			switch (action) {
				case 'wispkit.subtree.cut':
				case 'wispkit.subtree.copy': {
					const op = action === 'wispkit.subtree.cut' ? 'cut' : 'copy';
					this.clipboard = { op, paths: [...targets] };
					this.status(op === 'cut'
						? t('已剪切 {count} 项', { count: targets.length })
						: t('已复制 {count} 项', { count: targets.length }));
					void this.panel.webview.postMessage({ type: 'wispkit.subtree.config', config: this.viewConfig() });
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
					this.status(t('未知操作：{action}', { action }), 'error');
					return;
			}
		} catch (error) {
			const detail = error instanceof Error ? error.message : String(error);
			this.status(t('操作失败：{detail}', { detail }), 'error');
			void vscode.window.showWarningMessage(t('Wispkit：操作失败 —— {detail}', { detail }));
		}
	}

	private async pasteInto(targets: readonly string[]): Promise<void> {
		const state = this.clipboard;
		if (!state) {
			this.status(t('剪贴板是空的：先「复制」或「剪切」几个条目。'), 'error');
			return;
		}

		const directory = resolvePasteDirectory(
			targets,
			target => this.isDirectoryCached(target),
			path.dirname,
			this.folderUri.fsPath,
		);
		if (!isInside(this.folderUri.fsPath, directory)) {
			this.status(t('粘贴目标不在当前子树范围内。'), 'error');
			return;
		}

		const existing = new Set((await vscode.workspace.fs.readDirectory(vscode.Uri.file(directory))).map(([name]) => name));
		const names = pasteTargetNames(state.paths, existing, path.basename);

		for (let index = 0; index < state.paths.length; index += 1) {
			const source = vscode.Uri.file(state.paths[index]);
			const destination = vscode.Uri.joinPath(vscode.Uri.file(directory), names[index]);
			await vscode.workspace.fs.copy(source, destination, { overwrite: false });
			if (state.op === 'cut') {
				await vscode.workspace.fs.delete(source, { recursive: true, useTrash: true });
			}
		}

		const moved = state.op === 'cut';
		if (moved) {
			this.clipboard = undefined;
			void this.panel.webview.postMessage({ type: 'wispkit.subtree.config', config: this.viewConfig() });
		}
		const target = path.basename(directory) || directory;
		this.status(moved
			? t('已移动 {count} 项到 {target}', { count: state.paths.length, target })
			: t('已粘贴 {count} 项到 {target}', { count: state.paths.length, target }));
		await this.refreshLevelsFor([...state.paths, directory]);
	}

	/**
	 * 「打开」类命令的目标目录：文件取所在目录，目录取自己。
	 * 与「在系统文件管理器中显示」（定位选中文件）是两件事 —— 那个走 `revealFileInOS`。
	 */
	private async folderFor(target: string): Promise<string> {
		try {
			const stat = await vscode.workspace.fs.stat(vscode.Uri.file(target));
			return (stat.type & vscode.FileType.Directory) ? target : path.dirname(target);
		} catch {
			// stat 失败（条目已消失）时按文件处理：终端落在父目录，总比什么都不发生好
			return path.dirname(target);
		}
	}

	/**
	 * 在内置终端打开。**不委托 `openInTerminal`** —— 那是「Open in Terminal」扩展贡献的
	 * 命令 id，没装就静默不存在；这里直接用 `createTerminal`，不依赖任何第三方扩展。
	 */
	private async openInTerminal(targets: readonly string[]): Promise<void> {
		const target = targets[0];
		if (!target) {
			this.status(t('请先在子树里选中一个条目。'), 'error');
			return;
		}
		const folder = await this.folderFor(target);
		if (!isInside(this.folderUri.fsPath, folder)) {
			this.status(t('这个路径不在当前子树范围内。'), 'error');
			return;
		}
		const terminal = vscode.window.createTerminal({ name: path.basename(folder) || folder, cwd: folder });
		terminal.show();
		this.status(t('已在内置终端中打开 {name}', { name: path.basename(folder) || folder }));
	}

	/**
	 * 在 VS Code 中打开。`vscode.openFolder` 的第二参必须显式给 `{ forceNewWindow }`，
	 * 否则 VS Code 会弹窗问「是否在新窗口打开」—— 按钮上写的却是「打开」，等于行为与标签不符。
	 */
	private async openInVSCode(targets: readonly string[]): Promise<void> {
		const target = targets[0];
		if (!target) {
			this.status(t('请先在子树里选中一个条目。'), 'error');
			return;
		}
		const folder = await this.folderFor(target);
		await vscode.commands.executeCommand('vscode.openFolder', vscode.Uri.file(folder), { forceNewWindow: true });
	}

	/**
	 * 在系统资源管理器中打开 —— 打开的是**目录本身**（`openPathWithSystem`）。
	 * 内置 `revealFileInOS` 是「在父目录里定位选中该文件」，两个命令都保留。
	 */
	private async openInSystemExplorer(targets: readonly string[]): Promise<void> {
		const target = targets[0];
		if (!target) {
			this.status(t('请先在子树里选中一个条目。'), 'error');
			return;
		}
		const folder = await this.folderFor(target);
		const name = path.basename(folder) || folder;
		try {
			// 不用 `env.openExternal(目录 URI)`：Windows 上对目录 URI 会报 0x2「系统找不到指定的文件」
			await openPathWithSystem(folder);
		} catch (error) {
			const detail = error instanceof Error ? error.message : String(error);
			this.status(t('无法在系统资源管理器中打开 {name}：{detail}', { name, detail }), 'error');
			void vscode.window.showWarningMessage(t('Wispkit：无法打开系统资源管理器 —— {detail}', { detail }));
			return;
		}
		this.status(t('已在系统资源管理器中打开 {name}', { name }));
	}

	/**
	 * 用系统默认程序打开选中文件（等价于在资源管理器里双击它）。
	 *
	 * 不复用内置 `vscode.open`：那条要先过 `getCommands(true)` 校验，缺了就整条静默消失；
	 * 自己走 `openPathWithSystem` 至少能把失败变成一个看得见的错误。
	 */
	private async openDefault(targets: readonly string[]): Promise<void> {
		const target = targets[0];
		if (!target) {
			this.status(t('请先在子树里选中一个条目。'), 'error');
			return;
		}
		const name = path.basename(target) || target;
		try {
			await openPathWithSystem(target);
		} catch (error) {
			const detail = error instanceof Error ? error.message : String(error);
			this.status(t('无法用默认应用打开 {name}：{detail}', { name, detail }), 'error');
			void vscode.window.showWarningMessage(t('Wispkit：无法用默认应用打开 —— {detail}', { detail }));
			return;
		}
		this.status(t('已用默认应用打开 {name}', { name }));
	}

	/**
	 * 移动到…：选一个目标目录，逐个搬过去。
	 *
	 * `workspace.fs.rename` 在跨卷时会失败（Windows 上 C: → D: 就是这种情况），
	 * 所以失败后退化成「复制 + 删除」—— 语义相同，只是慢一点，而不是直接报错让用户手动搬。
	 */
	private async moveEntries(targets: readonly string[]): Promise<void> {
		if (targets.length === 0) {
			this.status(t('请先在子树里选中要移动的条目。'), 'error');
			return;
		}

		const picked = await vscode.window.showOpenDialog({
			canSelectFiles: false,
			canSelectFolders: true,
			canSelectMany: false,
			openLabel: t('移动到此处'),
			title: targets.length === 1
				? t('移动「{name}」到…', { name: path.basename(targets[0]) })
				: t('移动 {count} 项到…', { count: targets.length }),
		});
		const destination = picked?.[0]?.fsPath;
		if (!destination) {
			return;
		}
		if (!isInside(this.folderUri.fsPath, destination)) {
			this.status(t('目标目录不在当前子树范围内。'), 'error');
			return;
		}

		const failures: string[] = [];
		const moved: string[] = [];
		for (const target of targets) {
			const name = path.basename(target);
			if (destination === target || isInside(target, destination)) {
				failures.push(t('{name}：不能移动到它自己或它的子目录里', { name }));
				continue;
			}
			const next = vscode.Uri.joinPath(vscode.Uri.file(destination), name);
			try {
				await vscode.workspace.fs.rename(vscode.Uri.file(target), next, { overwrite: false });
				moved.push(target);
			} catch {
				try {
					await vscode.workspace.fs.copy(vscode.Uri.file(target), next, { overwrite: false });
					await vscode.workspace.fs.delete(vscode.Uri.file(target), { recursive: true, useTrash: true });
					moved.push(target);
				} catch (copyError) {
					const detail = copyError instanceof Error ? copyError.message : String(copyError);
					failures.push(t('{name}：{message}', { name, message: detail }));
				}
			}
		}

		const scope = targets.length > 1 ? t('（{count} 项）', { count: targets.length }) : '';
		const folderName = path.basename(destination) || destination;
		if (failures.length > 0) {
			this.status(t('移动失败{scope}：{detail}', { scope, detail: failures[0] }), 'error');
			void vscode.window.showWarningMessage(t('Wispkit：移动失败 —— {detail}', { detail: failures[0] }));
		} else {
			this.status(t('已移动 {count} 项到 {target}', { count: moved.length, target: folderName }));
		}
		await this.refreshLevelsFor([...moved, destination]);
	}

	private async renameEntry(target: string | undefined): Promise<void> {
		if (!target) {
			this.status(t('请先在子树里选中一个条目。'), 'error');
			return;
		}

		const currentName = path.basename(target);
		const dot = currentName.lastIndexOf('.');
		const input = await vscode.window.showInputBox({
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
			this.status(problem, 'error');
			return;
		}

		await vscode.workspace.fs.rename(
			vscode.Uri.file(target),
			vscode.Uri.joinPath(vscode.Uri.file(path.dirname(target)), name),
			{ overwrite: false },
		);
		this.status(t('已重命名为 {name}', { name }));
		await this.refreshLevelsFor([target]);
	}

	private async deleteEntries(targets: readonly string[]): Promise<void> {
		if (targets.length === 0) {
			this.status(t('请先在子树里选中要删除的条目。'), 'error');
			return;
		}

		const confirmed = await vscode.window.showWarningMessage(
			deleteConfirmation(targets.length, path.basename(targets[0])),
			{ modal: true },
			t('删除'),
		);
		if (confirmed !== t('删除')) {
			this.status(t('已取消删除'));
			return;
		}

		const failures: string[] = [];
		for (const target of targets) {
			try {
				await vscode.workspace.fs.delete(vscode.Uri.file(target), { recursive: true, useTrash: true });
			} catch (error) {
				failures.push(t('{name}：{message}', {
					name: path.basename(target),
					message: error instanceof Error ? error.message : String(error),
				}));
			}
		}

		const scope = targets.length > 1 ? t('（{count} 项）', { count: targets.length }) : '';
		if (failures.length > 0) {
			this.status(t('删除失败{scope}：{detail}', { scope, detail: failures[0] }), 'error');
			void vscode.window.showWarningMessage(t('Wispkit：删除失败 —— {detail}', { detail: failures[0] }));
		} else {
			this.status(t('已删除{scope}', { scope }));
		}
		await this.refreshLevelsFor(targets);
	}

	private async createEntry(targets: readonly string[], asFolder: boolean): Promise<void> {
		// 未选中 = 对根目录操作；选中文件夹 = 对它操作；选中的是文件 = 落在它所在目录
		const directory = targets.length === 0
			? this.folderUri.fsPath
			: (this.isDirectoryCached(targets[0]) ? targets[0] : path.dirname(targets[0]));

		if (!isInside(this.folderUri.fsPath, directory)) {
			this.status(t('目标目录不在当前子树范围内。'), 'error');
			return;
		}

		const existing = new Set((await vscode.workspace.fs.readDirectory(vscode.Uri.file(directory))).map(([name]) => name));
		const suggested = uniqueName(existing, asFolder ? t('新建文件夹') : t('新建文件.txt'));
		const dot = suggested.lastIndexOf('.');

		const input = await vscode.window.showInputBox({
			prompt: asFolder
				? t('新建文件夹于 {name}', { name: path.basename(directory) || directory })
				: t('新建文件于 {name}', { name: path.basename(directory) || directory }),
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
			this.status(problem, 'error');
			return;
		}

		const target = vscode.Uri.joinPath(vscode.Uri.file(directory), name);
		if (asFolder) {
			await vscode.workspace.fs.createDirectory(target);
		} else {
			await vscode.workspace.fs.writeFile(target, new Uint8Array());
		}
		this.status(t('已新建 {name}', { name }));
		await this.refreshLevelsFor([target.fsPath]);
	}

	/** 用 `vscode.diff` 而不是内置的 `compareSelected`：后者只认资源管理器的多选。 */
	private async compareEntries(targets: readonly string[]): Promise<void> {
		if (targets.length !== 2) {
			this.status(t('比较需要恰好选中两个文件。'), 'error');
			return;
		}
		const [left, right] = targets;
		await vscode.commands.executeCommand(
			'vscode.diff',
			vscode.Uri.file(left),
			vscode.Uri.file(right),
			`${path.basename(left)} ↔ ${path.basename(right)}`,
		);
	}

	/** 表格条目的类型查已读层级的缓存 —— 顶层条目一定在某个已读层级里。 */
	private isDirectoryCached(target: string): boolean {
		for (const entries of this.levelEntries.values()) {
			const found = entries.find(entry => entry.path === target);
			if (found) {
				return found.isDirectory;
			}
		}
		return false;
	}

	/** 操作后重读受影响的层级：只重读**已经读过**的目录，没展开的不必管。 */
	private async refreshLevelsFor(paths: readonly string[]): Promise<void> {
		const directories = new Set<string>();
		for (const target of paths) {
			directories.add(path.dirname(target));
		}
		for (const directory of directories) {
			if (this.levelEntries.has(directory)) {
				await this.readLevel(directory, '');
			}
		}
	}

	private async runTool(index: number, targets: readonly string[]): Promise<void> {
		const tools = this.tools;
		const tool = Number.isInteger(index) && index >= 0 && index < tools.length ? tools[index] : undefined;
		if (!tool) {
			this.status(t('工具配置已变化，请刷新后重试'), 'error');
			return;
		}
		if (targets.length === 0) {
			return;
		}

		const resolved: Array<{ invocation: ReturnType<typeof resolveToolInvocation>; cwd: string }> = [];
		for (const target of targets) {
			const entry = await entryFor(target);
			if (!entry) {
				this.status(t('找不到条目：{target}', { target }), 'error');
				return;
			}
			const workspaceFolder = vscode.workspace.getWorkspaceFolder(vscode.Uri.file(target))?.uri.fsPath;
			resolved.push({
				invocation: resolveToolInvocation(tool, entry, workspaceFolder),
				cwd: entry.isDirectory ? entry.path : path.dirname(entry.path),
			});
		}

		const scope = targets.length > 1 ? t('（{count} 项）', { count: targets.length }) : '';

		try {
			switch (tool.shell) {
				case 'currentTerminal': {
					const terminal = vscode.window.activeTerminal
						?? vscode.window.createTerminal({ cwd: resolved[0].cwd });
					terminal.show();
					// 多选时复用同一个终端：否则 20 个选中项会炸出 20 个终端
					for (const item of resolved) {
						terminal.sendText(formatCommandLine(item.invocation), true);
					}
					this.status(t('已在当前终端执行：{tool}{scope}', { tool: tool.label, scope }));
					return;
				}
				case 'newTerminal': {
					const terminal = vscode.window.createTerminal({ name: tool.label, cwd: resolved[0].cwd });
					terminal.show();
					for (const item of resolved) {
						terminal.sendText(formatCommandLine(item.invocation), true);
					}
					this.status(t('已在新终端执行：{tool}{scope}', { tool: tool.label, scope }));
					return;
				}
				case 'external': {
					// 系统终端窗口：detached + shell，Windows 上会弹出独立控制台窗口
					for (const item of resolved) {
						const child = spawn(formatCommandLine(item.invocation), {
							cwd: item.cwd,
							detached: true,
							stdio: 'ignore',
							shell: true,
							windowsHide: false,
						});
						child.unref();
					}
					this.status(t('已在系统终端执行：{tool}{scope}', { tool: tool.label, scope }));
					return;
				}
				default: {
					this.status(t('正在执行：{tool}{scope}', { tool: tool.label, scope }));
					for (const item of resolved) {
						execFile(
							item.invocation.command,
							[...item.invocation.args],
							{ cwd: item.cwd, windowsHide: true },
							(error, stdout, stderr) => {
								if (error) {
									const detail = (stderr || error.message || '').split('\n')[0].trim();
									this.status(t('{tool} 失败：{detail}', { tool: tool.label, detail }), 'error');
									void vscode.window.showWarningMessage(t('Wispkit：{tool} 失败 —— {detail}', { tool: tool.label, detail }));
									return;
								}
								const firstLine = stdout.split('\n').map(line => line.trim()).filter(Boolean)[0];
								this.status(firstLine
									? t('{tool} 完成：{line}', { tool: tool.label, line: firstLine })
									: t('{tool} 完成', { tool: tool.label }));
							},
						);
					}
					return;
				}
			}
		} catch (error) {
			const detail = error instanceof Error ? error.message : String(error);
			this.status(t('{tool} 执行失败：{detail}', { tool: tool.label, detail }), 'error');
			void vscode.window.showWarningMessage(t('Wispkit：{tool} 执行失败 —— {detail}', { tool: tool.label, detail }));
		}
	}

	/**
	 * 指针拖到 webview 之外松手 = 拖出到系统。
	 *
	 * VS Code 1.137 的 webview 一旦走 HTML5 原生拖拽（`draggable=true`）就会进入
	 * 原生 OLE 拖拽循环并把主进程卡死（拖到资源管理器时必现）。所以拖拽改用
	 * Pointer Events；松手后由宿主模拟落点：
	 * 1. 光标在资源管理器窗口上 → 直接复制 / 移动到该窗口当前目录（Ctrl = 移动）；
	 * 2. 否则把文件放进 Windows 剪贴板（CF_HDROP），用户可在资源管理器 Ctrl+V 粘贴。
	 */
	private async handleDragOut(message: Record<string, unknown>): Promise<void> {
		const paths = readPaths(message);
		if (paths.length === 0) {
			return;
		}
		const moveRequested = message.moveRequested === true;
		if (process.platform !== 'win32' || vscode.env.remoteName) {
			await vscode.env.clipboard.writeText(paths.join('\r\n'));
			this.status(t('已把条目路径复制到剪贴板（拖出到系统只支持本机 Windows）。'));
			return;
		}
		const folder = await findExplorerDropTarget(this.context.asAbsolutePath(path.join('resources', 'drop-target.ps1')));
		if (folder) {
			await this.copyOrMoveDroppedPaths(paths, folder, moveRequested, false);
			return;
		}
		const copied = await copyPathsToSystemClipboard(paths);
		if (copied) {
			this.status(t('已把 {count} 个条目放入剪贴板，在资源管理器里 Ctrl+V 即可粘贴。', { count: paths.length }));
			void vscode.window.showInformationMessage(t('Wispkit：已把文件放入剪贴板，可在资源管理器里按 Ctrl+V 粘贴。'));
			return;
		}
		this.status(t('没有找到可放置的资源管理器窗口。'), 'error');
	}

	/**
	 * 拖入资源。三类来源走三条路：
	 * 1. `text/uri-list` / `text/plain` 里能解析出真实路径 → 复制 / 移动；
	 * 2. OS 直接拖入的 File（只有内容、没有源路径）→ 询问后复制内容；
	 * 3. 文本 / HTML / 图片等字符串资源 → 选择存储类型 + 填写文件名后另存。
	 */
	private async handleDrop(message: Record<string, unknown>): Promise<void> {
		const targetDir = String(message.targetDir ?? '');
		if (!targetDir || !isInside(this.folderUri.fsPath, targetDir)) {
			this.status(t('拖放目标不在当前子树范围内。'), 'error');
			return;
		}
		try {
			const stat = await vscode.workspace.fs.stat(vscode.Uri.file(targetDir));
			if ((stat.type & vscode.FileType.Directory) === 0) {
				this.status(t('拖放目标不是文件夹。'), 'error');
				return;
			}
		} catch (error) {
			this.status(t('拖放目标不可用：{detail}', { detail: error instanceof Error ? error.message : String(error) }), 'error');
			return;
		}

		const files = readDroppedFiles(message.files);
		const strings = readDroppedStrings(message.strings);
		if (files.length === 0 && strings.length === 0) {
			this.status(t('拖入的内容为空或无法读取。'), 'error');
			return;
		}

		try {
			const sourcePaths = await this.resolveDroppedPaths(strings);
			if (sourcePaths.length > 0) {
				await this.copyOrMoveDroppedPaths(sourcePaths, targetDir, isMoveDropRequested(message));
				return;
			}
			// 浏览器 / 其他应用拖来的图片等常同时带 File 与 HTML/链接：
			// 这属于“其他类型资源”，应该问存储类型和名称，而不是当普通文件复制。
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
				this.status(t('拖入的内容里没有可保存的资源。'), 'error');
				return;
			}
			await this.saveDroppedString(primary, targetDir);
		} catch (error) {
			const detail = error instanceof Error ? error.message : String(error);
			this.status(t('处理拖入内容失败：{detail}', { detail }), 'error');
			void vscode.window.showWarningMessage(t('Wispkit：处理拖入内容失败 —— {detail}', { detail }));
		}
	}

	/** 从 uri-list / 纯文本路径里找出**真实存在**的源路径。 */
	private async resolveDroppedPaths(strings: readonly DroppedString[]): Promise<string[]> {
		const candidates: string[] = [];
		const uriList = strings
			.filter(item => normalizeMime(item.mime) === 'text/uri-list')
			.map(item => item.text)
			.join('\r\n');
		for (const entry of parseUriList(uriList)) {
			try {
				const uri = vscode.Uri.parse(entry);
				if (uri.scheme === 'file') {
					candidates.push(uri.fsPath);
				}
			} catch {
				// 非法 URI 忽略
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
			try {
				await vscode.workspace.fs.stat(vscode.Uri.file(candidate));
				out.push(candidate);
			} catch {
				// 不存在的条目当作普通文本资源，不在这里报错
			}
		}
		return out;
	}

	/**
	 * 变更路径广播给所有打开的面板：左右子树互拖时，drop 由目标面板处理，
	 * 但被移走的条目在**源面板**里 —— 它只缓存自己的层级，必须让它刷新，
	 * 否则源树会留下一条点了就报错的过期行。各面板只处理自己根目录内的路径。
	 */
	private static refreshAcrossPanels(paths: readonly string[], self: SubtreePanel): Promise<void> {
		for (const panel of SubtreePanel.panels.values()) {
			if (panel === self) {
				continue;
			}
			const inside = paths.filter(item => isInside(panel.folderUri.fsPath, item));
			if (inside.length > 0) {
				void panel.refreshLevelsFor(inside);
			}
		}
		return self.refreshLevelsFor(paths);
	}

	/**
	 * 有源路径：询问复制 / 移动，然后按 workspace.fs 执行。
	 *
	 * `moveByModifier` 为 true 表示用户拖拽时按着 Ctrl/Cmd（且拖拽源自 Wispkit 子树）——
	 * 直接按移动执行，不再弹「复制还是移动」。同名冲突仍然要问，避免覆盖丢数据。
	 */
	private async copyOrMoveDroppedPaths(
		sources: readonly string[],
		targetDir: string,
		moveByModifier = false,
		ask = true,
	): Promise<void> {
		const targetName = shortName(path.basename(targetDir) || targetDir, 30);
		let operation: 'copy' | 'move';
		if (moveByModifier) {
			operation = 'move';
		} else if (!ask) {
			// 拖到系统资源管理器 = 默认复制（按住 Ctrl 已经是 moveByModifier）
			operation = 'copy';
		} else {
			const choice = await vscode.window.showQuickPick(
				[
					{ label: `$(files) ${t('复制')}`, description: t('保留源文件，把副本放到目标文件夹'), operation: 'copy' as const },
					{ label: `$(move) ${t('移动')}`, description: t('把源文件移到目标文件夹（源位置删除）'), operation: 'move' as const },
				],
				{
					placeHolder: sources.length > 1
						? t('把 {count} 个条目放到 {target}：复制还是移动？', { count: sources.length, target: targetName })
						: t('把「{name}」放到 {target}：复制还是移动？', { name: shortName(path.basename(sources[0]), 30), target: targetName }),
					ignoreFocusOut: true,
				},
			);
			if (!choice) {
				this.status(t('已取消拖入。'));
				return;
			}
			operation = choice.operation;
		}

		const existing = new Set((await vscode.workspace.fs.readDirectory(vscode.Uri.file(targetDir))).map(([name]) => name));
		const existingLower = new Set([...existing].map(name => name.toLowerCase()));
		const conflicts = sources.filter(source => existingLower.has(path.basename(source).toLowerCase()));
		let mode: 'overwrite' | 'rename' | 'cancel' = 'rename';
		if (conflicts.length > 0) {
			const conflictChoice = await vscode.window.showQuickPick(
				[
					{ label: `$(warning) ${t('覆盖')}`, description: t('目标文件夹里已有同名条目（{names}）', { names: conflicts.map(name => path.basename(name)).join(t('、')) }), value: 'overwrite' as const },
					{ label: `$(diff-renamed) ${t('自动重命名')}`, description: t('用「副本」后缀避开冲突'), value: 'rename' as const },
					{ label: `$(close) ${t('取消')}`, value: 'cancel' as const },
				],
				{ placeHolder: t('目标文件夹里有 {count} 个同名条目，怎么处理？', { count: conflicts.length }), ignoreFocusOut: true },
			);
			if (!conflictChoice || conflictChoice.value === 'cancel') {
				this.status(t('已取消拖入。'));
				return;
			}
			mode = conflictChoice.value;
		}

		const names = mode === 'rename'
			? pasteTargetNames(sources, existing, path.basename)
			: sources.map(source => path.basename(source));
		const failures: string[] = [];
		const touched: string[] = [];

		for (let index = 0; index < sources.length; index += 1) {
			const source = sources[index];
			const destination = vscode.Uri.joinPath(vscode.Uri.file(targetDir), names[index]);
			if (path.resolve(source) === path.resolve(destination.fsPath)) {
				// 源和目标同一个条目：复制/移动都没有可做的事（“覆盖自己”也算成功）
				continue;
			}

			try {
				const sourceStat = await vscode.workspace.fs.stat(vscode.Uri.file(source));
				const isDirectory = (sourceStat.type & vscode.FileType.Directory) !== 0;
				if (isDirectory && isInside(source, targetDir)) {
					failures.push(t('{name}：不能把文件夹放到它自己里面', { name: path.basename(source) }));
					continue;
				}

				if (operation === 'copy') {
					await vscode.workspace.fs.copy(vscode.Uri.file(source), destination, { overwrite: mode === 'overwrite' });
				} else {
					await this.movePath(source, destination.fsPath, mode === 'overwrite');
				}
				touched.push(source, destination.fsPath);
			} catch (error) {
				failures.push(t('{name}：{message}', {
					name: path.basename(source),
					message: error instanceof Error ? error.message : String(error),
				}));
			}
		}

		// 先刷新再报结果：前端收到 level 消息会清空状态栏，反过来会把“已移动”吃掉
		await SubtreePanel.refreshAcrossPanels([...touched, targetDir], this);
		if (failures.length > 0) {
			this.status(t('拖入失败：{detail}', { detail: failures[0] }), 'error');
			void vscode.window.showWarningMessage(t('Wispkit：拖入失败 —— {detail}', { detail: failures[0] }));
		} else {
			const target = path.basename(targetDir) || targetDir;
			this.status(operation === 'copy'
				? t('已复制 {count} 个条目到 {target}', { count: sources.length, target })
				: t('已移动 {count} 个条目到 {target}', { count: sources.length, target }));
		}
	}

	/** 移动：优先 rename（同盘原子）；跨盘时退回「复制 + 删除」。 */
	private async movePath(source: string, destination: string, overwrite: boolean): Promise<void> {
		try {
			await vscode.workspace.fs.rename(vscode.Uri.file(source), vscode.Uri.file(destination), { overwrite });
			return;
		} catch {
			// 跨卷 / 目标被占用时 rename 会失败，走复制再删
		}
		await vscode.workspace.fs.copy(vscode.Uri.file(source), vscode.Uri.file(destination), { overwrite });
		await vscode.workspace.fs.delete(vscode.Uri.file(source), { recursive: true, useTrash: true });
	}

	/** OS 直接拖入的 File：内容在手上，但系统不提供源路径，只能复制。 */
	private async importDroppedFiles(files: readonly DroppedFile[], targetDir: string): Promise<void> {
		const usable = files.filter(file => file.bytes && file.bytes.byteLength > 0);
		const broken = files.find(file => file.error || !file.bytes);
		if (usable.length === 0) {
			this.status(broken?.error || t('拖入的文件没有可读取的内容。'), 'error');
			return;
		}

		const choice = await vscode.window.showQuickPick(
			[
				{ label: `$(files) ${t('复制')}`, description: t('把文件内容写入目标文件夹'), operation: 'copy' as const },
				{ label: `$(move) ${t('移动')}`, description: t('系统拖拽没有提供源路径，无法移动；请先在资源管理器里移动'), operation: 'move' as const },
			],
			{ placeHolder: t('把 {count} 个文件放到 {target}：复制还是移动？', { count: usable.length, target: shortName(path.basename(targetDir) || targetDir, 30) }), ignoreFocusOut: true },
		);
		if (!choice) {
			this.status(t('已取消拖入。'));
			return;
		}
		if (choice.operation === 'move') {
			this.status(t('系统拖拽的文件没有源路径，无法移动；请改用复制。'), 'error');
			void vscode.window.showInformationMessage(t('Wispkit：从系统拖入的文件不带源路径（VS Code webview 限制），只能复制；如需移动请在资源管理器里操作。'));
			return;
		}

		const existing = new Set((await vscode.workspace.fs.readDirectory(vscode.Uri.file(targetDir))).map(([name]) => name));
		const desiredNames = usable.map((file, index) => {
			const name = path.basename(String(file.name ?? '').replace(/[\\/]+/g, '/'));
			return name && !validateEntryName(name) ? name : t('拖入文件-{index}', { index: index + 1 });
		});
		const existingLower = new Set([...existing].map(name => name.toLowerCase()));
		const conflicts = desiredNames.filter(name => existingLower.has(name.toLowerCase()));
		let mode: 'overwrite' | 'rename' | 'cancel' = 'rename';
		if (conflicts.length > 0) {
			const conflictChoice = await vscode.window.showQuickPick(
				[
					{ label: `$(warning) ${t('覆盖')}`, description: t('已有同名文件：{names}', { names: conflicts.join(t('、')) }), value: 'overwrite' as const },
					{ label: `$(diff-renamed) ${t('自动重命名')}`, description: t('用「副本」后缀避开冲突'), value: 'rename' as const },
					{ label: `$(close) ${t('取消')}`, value: 'cancel' as const },
				],
				{ placeHolder: t('目标文件夹里有 {count} 个同名文件，怎么处理？', { count: conflicts.length }), ignoreFocusOut: true },
			);
			if (!conflictChoice || conflictChoice.value === 'cancel') {
				this.status(t('已取消拖入。'));
				return;
			}
			mode = conflictChoice.value;
		}

		const names = mode === 'rename'
			? pasteTargetNames(desiredNames, existing, name => name)
			: desiredNames;
		const failures: string[] = [];
		const touched: string[] = [];
		for (let index = 0; index < usable.length; index += 1) {
			const file = usable[index];
			const destination = vscode.Uri.joinPath(vscode.Uri.file(targetDir), names[index]);
			try {
				await vscode.workspace.fs.writeFile(destination, file.bytes!);
				touched.push(destination.fsPath);
			} catch (error) {
				failures.push(t('{name}：{message}', {
					name: file.name,
					message: error instanceof Error ? error.message : String(error),
				}));
			}
		}

		if (failures.length > 0) {
			this.status(t('拖入失败：{detail}', { detail: failures[0] }), 'error');
			void vscode.window.showWarningMessage(t('Wispkit：拖入失败 —— {detail}', { detail: failures[0] }));
		} else {
			this.status(t('已复制 {count} 个文件到 {target}', { count: usable.length, target: path.basename(targetDir) || targetDir }));
		}
		await this.refreshLevelsFor([...touched, targetDir]);
	}

	/** 字符串资源：选类型 → 填名称 → 处理同名 → 落盘。 */
	private async saveDroppedString(primary: DroppedString, targetDir: string): Promise<void> {
		let mime = normalizeMime(primary.mime);
		let text: string | undefined = primary.text;
		let bytes: Uint8Array | undefined;

		if (/^data:/i.test(text.trim())) {
			const decoded = decodeDataUrl(text);
			if (decoded) {
				mime = decoded.mime;
				bytes = decoded.bytes;
				text = undefined;
			}
		}
		await this.saveDroppedResource(mime, text, bytes, undefined, targetDir);
	}

	/** 「其他类型资源」的另存流程：选类型 → 填名称 → 冲突处理 → 落盘。 */
	private async saveDroppedResource(
		mime: string,
		text: string | undefined,
		bytes: Uint8Array | undefined,
		fileName: string | undefined,
		targetDir: string,
	): Promise<void> {
		const types = storageTypesFor(mime, fileName);
		let type: StorageType | undefined;
		if (types.length === 1) {
			type = types[0];
		} else {
			const picked = await vscode.window.showQuickPick(
				types.map(item => ({ label: item.label, description: item.description, type: item })),
				{ placeHolder: t('拖入的是 {mime} 内容，存为哪种类型？', { mime }), ignoreFocusOut: true },
			);
			type = picked?.type;
		}
		if (!type) {
			this.status(t('已取消另存。'));
			return;
		}

		const suggestion = bytes
			? (fileName ? `${stemOfFileName(fileName)}${type.extension}` : '')
			: suggestedFileName(mime, text ?? '', type.extension);
		const input = await vscode.window.showInputBox({
			prompt: t('将拖入的 {mime} 内容存为 {extension} 文件（{type}）', { mime, extension: type.extension, type: type.label }),
			value: suggestion,
			placeHolder: suggestion ? undefined : t('未能从内容中提取名称，请自行填写文件名'),
			validateInput: value => validateEntryName(value),
		});
		if (input === undefined) {
			this.status(t('已取消另存。'));
			return;
		}

		let name = input.trim();
		if (!path.extname(name)) {
			name += type.extension;
		}
		const problem = validateEntryName(name);
		if (problem) {
			this.status(problem, 'error');
			return;
		}

		const existing = new Set((await vscode.workspace.fs.readDirectory(vscode.Uri.file(targetDir))).map(([entry]) => entry));
		const existingLower = new Set([...existing].map(entry => entry.toLowerCase()));
		if (existingLower.has(name.toLowerCase())) {
			const overwrite = await vscode.window.showQuickPick(
				[
					{ label: `$(warning) ${t('覆盖')}`, description: t('已有 {name}', { name }), value: 'overwrite' as const },
					{ label: `$(diff-renamed) ${t('自动重命名')}`, description: t('用「副本」后缀避开冲突'), value: 'rename' as const },
					{ label: `$(close) ${t('取消')}`, value: 'cancel' as const },
				],
				{ placeHolder: t('{name} 已存在，怎么处理？', { name }), ignoreFocusOut: true },
			);
			if (!overwrite || overwrite.value === 'cancel') {
				this.status(t('已取消另存。'));
				return;
			}
			if (overwrite.value === 'rename') {
				name = uniqueName(existing, name);
			}
		}

		const content = renderContentForType(type, { mime, text, bytes });
		const destination = vscode.Uri.joinPath(vscode.Uri.file(targetDir), name);
		if (content.bytes) {
			await vscode.workspace.fs.writeFile(destination, content.bytes);
		} else {
			await vscode.workspace.fs.writeFile(destination, Buffer.from(content.text ?? '', 'utf8'));
		}
		this.status(t('已保存 {name} 到 {target}', { name, target: path.basename(targetDir) || targetDir }));
		await this.refreshLevelsFor([destination.fsPath, targetDir]);
	}

	private async openEntry(targetPath: string): Promise<void> {
		try {
			// `.lnk` / `.exe` 走「默认响应方式」：交接给系统或内部视图，别让它们落进文本编辑器。
			if (isShellLinkPath(targetPath) || isExecutablePath(targetPath)) {
				await vscode.commands.executeCommand('wispkit.openDefault', vscode.Uri.file(targetPath));
				return;
			}
			await vscode.commands.executeCommand('vscode.open', vscode.Uri.file(targetPath));
		} catch (error) {
			this.status(t('打开失败：{detail}', { detail: error instanceof Error ? error.message : String(error) }), 'error');
		}
	}

	private dispose(): void {
		SubtreePanel.panels.delete(this.folderUri.fsPath.toLowerCase());
		for (const disposable of this.disposables) {
			disposable.dispose();
		}
	}
}

/** 消息里的字符串条目：只收 kind='string'、有 mime 与文本的对象。 */
export function readDroppedStrings(value: unknown): DroppedString[] {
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

/** 消息里的文件条目：字节可能是 ArrayBuffer / Uint8Array / Buffer（跨进程序列化会变）。 */
export function readDroppedFiles(value: unknown): DroppedFile[] {
	if (!Array.isArray(value)) {
		return [];
	}
	const out: DroppedFile[] = [];
	for (const raw of value) {
		if (!raw || typeof raw !== 'object') {
			continue;
		}
		const item = raw as Record<string, unknown>;
		const name = typeof item.name === 'string' ? path.basename(item.name.replace(/[\\/]+/g, '/')) : '';
		if (!name) {
			continue;
		}
		out.push({
			kind: 'file',
			name,
			mime: typeof item.mime === 'string' ? item.mime : 'application/octet-stream',
			size: typeof item.size === 'number' && Number.isFinite(item.size) ? item.size : 0,
			lastModified: typeof item.lastModified === 'number' ? item.lastModified : 0,
			bytes: toBytes(item.data),
			error: typeof item.error === 'string' ? item.error : undefined,
			sourcePath: typeof item.sourcePath === 'string' ? item.sourcePath : undefined,
		});
	}
	return out;
}

function toBytes(value: unknown): Uint8Array | undefined {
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

async function entryFor(targetPath: string): Promise<TreeEntry | undefined> {
	try {
		const uri = vscode.Uri.file(targetPath);
		const stat = await vscode.workspace.fs.stat(uri);
		return {
			name: path.basename(targetPath),
			path: targetPath,
			isDirectory: (stat.type & vscode.FileType.Directory) !== 0,
			size: stat.size,
			mtime: stat.mtime,
			ctime: stat.ctime,
			// VS Code 的 FileStat 不暴露 atime / POSIX 权限位，这两列恒为 `-`
			atime: 0,
			mode: 0,
		};
	} catch {
		return undefined;
	}
}

/** 读一层目录并排好序。排序在宿主做 —— 它有原始 size/mtime，前端只有格式化后的文本。 */
export async function readDirectoryEntries(
	folderUri: vscode.Uri,
	columns: readonly ColumnId[],
	owner: string,
	sort: SortState = DEFAULT_SORT,
): Promise<ReadResult> {
	let children: [string, vscode.FileType][];
	try {
		children = await vscode.workspace.fs.readDirectory(folderUri);
	} catch (error) {
		const detail = error instanceof Error ? error.message : String(error);
		return { rows: [], entries: [], error: t('无法读取：{detail}', { detail }) };
	}

	const limited = children.length > MAX_ENTRIES;
	const entries: TreeEntry[] = [];

	for (const [name, type] of children.slice(0, MAX_ENTRIES)) {
		const childUri = vscode.Uri.joinPath(folderUri, name);
		let stat: vscode.FileStat | undefined;
		try {
			stat = await vscode.workspace.fs.stat(childUri);
		} catch {
			// 断链的符号链接之类：拿不到 stat 也要把这一行显示出来
			stat = undefined;
		}

		entries.push({
			name,
			path: childUri.fsPath,
			isDirectory: (type & vscode.FileType.Directory) !== 0,
			size: stat?.size ?? 0,
			mtime: stat?.mtime ?? 0,
			ctime: stat?.ctime ?? 0,
			// VS Code 的 FileStat 不暴露 atime，这一列恒为 `-`（配置里仍可保留该列）
			atime: 0,
			mode: 0,
		});
	}

	return {
		rows: buildRows(entries, columns, owner, sort),
		entries,
		error: limited ? t('条目过多，只显示了前 {count} 项。', { count: MAX_ENTRIES }) : undefined,
	};
}
