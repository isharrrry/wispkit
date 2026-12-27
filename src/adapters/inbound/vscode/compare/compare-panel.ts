import { t, resolveLocale } from '../../../../application/shared/i18n/index.js';
import type { PathOps } from '../../../../application/shared/path-ops.js';
import { systemTerminalOptions, type SystemTerminalKind } from '../../../../application/shared/system-terminal.js';
import {
	ReadSubtreeLevel,
	localizeCommands,
	normalizeMime,
	parsePlainPathList,
	parseUriList,
	pasteTargetNames,
	uniqueName,
	validateEntryName,
	deleteConfirmation,
} from '../../../../application/subtree/index.js';
import type {
	ColumnId,
	DroppedFile,
	DroppedString,
	ExplorerCommand,
	SubtreeFileSystem,
} from '../../../../application/subtree/index.js';
import type { ResourceTreeStore, WorkspaceFolderLike } from '../../../../application/resource-tree/index.js';
import {
	buildLocationGroups,
	isMoveDropRequested,
	isSameOrInside,
	readDropPaths,
	refreshDirectories,
	resolveCompareInput,
	samePath,
} from '../../../../application/compare/index.js';
import type {
	CompareLocationGroup,
	CompareLocationSource,
	CompareRoot,
} from '../../../../application/compare/index.js';

/**
 * 对比浏览面板的入站适配器（宿主无关核心路径）。
 *
 * 不 import `vscode`：文件系统 / 命令 / 弹窗 / 终端 / 系统打开 / diff / 剪贴板 /
 * 资源管理器拖放目标全部经 `ComparePanelHost` 注入，便于用 fake 单测。真实 VS Code
 * 装配见 `src/composition/domains/compare.ts`；旧 `src/compareProvider.ts` 仍保留旧导出
 * 与旧源码契约，其内部经旧 `src/compare/**` shim 委托 `application/compare` 的新核心。
 */

type PaneId = 'left' | 'right';

function isPaneId(value: unknown): value is PaneId {
	return value === 'left' || value === 'right';
}

export interface CompareQuickPickItem {
	readonly label: string;
	readonly description?: string;
	readonly value?: string;
	readonly operation?: 'copy' | 'move';
}

export interface CompareInputBoxOptions {
	readonly prompt: string;
	readonly value?: string;
	readonly valueSelection?: [number, number];
	readonly validateInput?: (value: string) => string | undefined;
}

export interface CompareTerminalHandle {
	show(): void;
}

export interface ComparePanelHost {
	readonly fs: SubtreeFileSystem;
	readonly pathOps: PathOps;
	readonly platform: NodeJS.Platform;
	readonly home: string;
	readonly owner: string;
	readonly defaults: { readonly left: CompareRoot; readonly right: CompareRoot };
	readonly columns: readonly ColumnId[];
	readonly source?: CompareLocationSource;
	readonly workspaceFolderLikes: () => readonly WorkspaceFolderLike[];
	readonly tempDirectory: string;
	readonly env: Readonly<Record<string, string | undefined>>;
	readonly postMessage: (message: Record<string, unknown>) => Promise<void>;
	readonly getCommands: () => Promise<readonly string[]>;
	readonly executeCommand: (command: string, ...args: unknown[]) => Promise<void>;
	readonly diff: (left: string, right: string, title: string) => Promise<void>;
	/** `file:` URI → 文件系统路径；非 file 方案返回 undefined。 */
	readonly fileUriToFsPath: (uri: string) => string | undefined;
	readonly showInputBox: (options: CompareInputBoxOptions) => Promise<string | undefined>;
	readonly showQuickPick: (items: readonly CompareQuickPickItem[], options: { placeHolder: string; ignoreFocusOut?: boolean }) => Promise<CompareQuickPickItem | undefined>;
	readonly pickDirectory: (options: { title: string }) => Promise<string | undefined>;
	/** 带可选按钮的警告；返回值是用户点的按钮文案，取消返回 undefined。 */
	readonly showWarning: (message: string, ...items: string[]) => Promise<string | undefined>;
	readonly showInformation: (message: string) => void;
	readonly createTerminal: (options: { name?: string; cwd: string }) => CompareTerminalHandle;
	readonly openWithSystem: (path: string) => Promise<void>;
	readonly launchSystemTerminal: (kind: SystemTerminalKind, folder: string) => Promise<{ ok: boolean; message?: string }>;
	readonly writeClipboardText: (text: string) => Promise<void>;
	readonly findExplorerDropTarget: (scriptPath: string) => Promise<string>;
	readonly copyPathsToSystemClipboard: (paths: readonly string[]) => Promise<boolean>;
	readonly dropTargetScriptPath: string;
	readonly isRemote: boolean;
}

function errorText(error: unknown): string {
	return error instanceof Error ? error.message : String(error);
}

export class ComparePanelService {
	private readonly readLevel: ReadSubtreeLevel;
	private readonly paneRoots: Record<PaneId, string>;
	private clipboard: { readonly op: 'copy' | 'cut'; readonly paths: readonly string[] } | undefined;
	private disposed = false;

	public constructor(private readonly host: ComparePanelHost) {
		this.readLevel = new ReadSubtreeLevel(host.fs, host.pathOps);
		this.paneRoots = { left: host.defaults.left.path, right: host.defaults.right.path };
	}

	private get caseInsensitive(): boolean {
		return this.host.platform === 'win32';
	}

	public dispose(): void {
		this.disposed = true;
	}

	public async handleMessage(message: Record<string, unknown>): Promise<void> {
		if (!message || typeof message !== 'object' || this.disposed) {
			return;
		}
		try {
			switch (message.type) {
				case 'wispkit.compare.read':
					await this.handleRead(String(message.pane ?? ''), String(message.path ?? ''), String(message.requestId ?? ''));
					return;
				case 'wispkit.compare.navigate':
					await this.handleNavigate(String(message.pane ?? ''), String(message.input ?? ''));
					return;
				case 'wispkit.compare.up':
					await this.handleUp(String(message.pane ?? ''));
					return;
				case 'wispkit.compare.refresh':
					await this.handleRefresh(String(message.pane ?? ''));
					return;
				case 'wispkit.compare.open':
					await this.handleOpen(String(message.pane ?? 'left'), String(message.path ?? ''));
					return;
				case 'wispkit.compare.drop':
					await this.handleDrop(String(message.pane ?? ''), message);
					return;
				case 'wispkit.compare.dragOut':
					await this.handleDragOut(String(message.pane ?? ''), message);
					return;
				case 'wispkit.compare.command':
					await this.runExplorerCommand(String(message.pane ?? ''), String(message.command ?? ''), readDropPaths(message.paths));
					return;
				case 'wispkit.compare.fileAction':
					await this.runFileAction(String(message.pane ?? ''), String(message.action ?? ''), readDropPaths(message.paths));
					return;
				case 'wispkit.compare.systemTerminal': {
					const paneId = String(message.pane ?? '');
					await this.runSystemTerminal(isPaneId(paneId) ? paneId : 'left', readDropPaths(message.paths), String(message.kind ?? ''));
					return;
				}
				case 'wispkit.compare.locations':
					await this.pushLocations();
					return;
				default:
					return;
			}
		} catch (error) {
			const pane = isPaneId(message.pane) ? message.pane : 'left';
			await this.status(pane, t('操作失败：{message}', { message: errorText(error) }), 'error');
		}
	}

	public buildLocations(): CompareLocationGroup[] {
		const workspaceFolders = this.host.workspaceFolderLikes();
		let store: ResourceTreeStore | undefined;
		let folderLikes = workspaceFolders;
		try {
			store = this.host.source?.getStore();
			folderLikes = this.host.source?.folderLikes() ?? workspaceFolders;
		} catch {
			// 资源树还没就绪时不影响下拉里的常用位置 / 工作区条目。
			store = undefined;
		}
		return buildLocationGroups({
			left: this.host.defaults.left,
			right: this.host.defaults.right,
			home: this.host.home,
			workspaceFolders,
			store,
			folderLikes,
			tempDirectory: this.host.tempDirectory,
		});
	}

	public async pushLocations(): Promise<void> {
		await this.host.postMessage({ type: 'wispkit.compare.locations', groups: this.buildLocations() });
	}

	private async status(pane: PaneId, message: string, kind?: 'error'): Promise<void> {
		await this.host.postMessage({ type: 'wispkit.compare.status', pane, message, kind });
	}

	private async postLevel(pane: PaneId, requestedPath: string, requestId: string): Promise<void> {
		const result = await this.readLevel.execute(requestedPath, this.host.columns, this.host.owner);
		await this.host.postMessage({
			type: 'wispkit.compare.level',
			pane,
			requestId,
			path: requestedPath,
			rows: result.rows,
			error: result.error,
		});
	}

	private async handleRead(paneId: string, requestedPath: string, requestId: string): Promise<void> {
		if (!isPaneId(paneId)) {
			return;
		}
		const root = this.paneRoots[paneId];
		if (!requestedPath || !root || !isSameOrInside(this.host.pathOps, root, requestedPath)) {
			await this.host.postMessage({
				type: 'wispkit.compare.level',
				pane: paneId,
				requestId,
				path: requestedPath,
				rows: [],
				error: requestedPath
					? t('这个路径不在当前浏览范围内。')
					: t('没有可浏览的路径。'),
			});
			return;
		}
		await this.postLevel(paneId, requestedPath, requestId);
	}

	private async handleNavigate(paneId: string, rawInput: string): Promise<void> {
		if (!isPaneId(paneId)) {
			return;
		}
		const resolved = resolveCompareInput({
			input: rawInput,
			base: this.paneRoots[paneId],
			home: this.host.home,
			env: this.host.env,
			platform: this.host.platform,
			pathOps: this.host.pathOps,
		});
		if ('error' in resolved) {
			await this.status(paneId, resolved.error, 'error');
			return;
		}

		const stat = await this.host.fs.stat(resolved.path);
		if (stat === undefined) {
			await this.status(paneId, t('无法访问「{path}」：{message}', { path: resolved.path, message: '目标不存在或无法访问。' }), 'error');
			return;
		}
		if (stat.isDirectory) {
			await this.setPaneRoot(paneId, resolved.path);
			return;
		}
		try {
			await this.host.executeCommand('vscode.open', resolved.path);
			await this.status(paneId, t('已在编辑器中打开文件：{path}', { path: resolved.path }));
		} catch (error) {
			await this.status(paneId, t('打开文件失败：{message}', { message: errorText(error) }), 'error');
		}
	}

	private async setPaneRoot(paneId: PaneId, fsPath: string): Promise<void> {
		this.paneRoots[paneId] = fsPath;
		await this.host.postMessage({
			type: 'wispkit.compare.root',
			pane: paneId,
			root: fsPath,
			title: this.host.pathOps.basename(fsPath) || fsPath,
		});
		await this.postLevel(paneId, fsPath, '');
	}

	private async handleUp(paneId: string): Promise<void> {
		if (!isPaneId(paneId)) {
			return;
		}
		const root = this.paneRoots[paneId];
		const parent = root ? this.host.pathOps.dirname(root) : '';
		if (!parent || parent === root) {
			await this.status(paneId, t('已经在顶层文件夹。'));
			return;
		}
		await this.setPaneRoot(paneId, parent);
	}

	private async handleRefresh(paneId: string): Promise<void> {
		if (!isPaneId(paneId)) {
			return;
		}
		const root = this.paneRoots[paneId];
		if (!root) {
			await this.status(paneId, t('没有可刷新的文件夹。'), 'error');
			return;
		}
		await this.postLevel(paneId, root, '');
	}

	private async handleOpen(paneId: string, targetPath: string): Promise<void> {
		if (!targetPath) {
			return;
		}
		const pane: PaneId = isPaneId(paneId) ? paneId : 'left';
		try {
			await this.host.executeCommand('vscode.open', targetPath);
		} catch (error) {
			await this.status(pane, t('打开失败：{message}', { message: errorText(error) }), 'error');
		}
	}

	private async runExplorerCommand(paneId: string, command: string, targets: readonly string[]): Promise<void> {
		const pane: PaneId = isPaneId(paneId) ? paneId : 'left';
		if (!command || targets.length === 0) {
			return;
		}
		const available = new Set(await this.host.getCommands());
		if (!available.has(command)) {
			await this.status(pane, t('命令 {command} 不可用', { command }), 'error');
			void this.host.showWarning(t('Wispkit：命令 {command} 不可用（可能来自未安装的扩展，或已被重命名）。', { command }));
			return;
		}
		const failures: string[] = [];
		for (const target of targets) {
			try {
				await this.host.executeCommand(command, target);
			} catch (error) {
				failures.push(errorText(error));
			}
		}
		const scope = targets.length > 1 ? t('（{count} 项）', { count: targets.length }) : '';
		if (failures.length > 0) {
			await this.status(pane, t('执行 {command} 失败{scope}：{message}', { command, scope, message: failures[0] }), 'error');
			return;
		}
		await this.status(pane, t('已执行 {command}{scope}', { command, scope }));
	}

	private async runFileAction(paneId: string, action: string, targets: readonly string[]): Promise<void> {
		const pane: PaneId = isPaneId(paneId) ? paneId : 'left';
		try {
			switch (action) {
				case 'wispkit.subtree.cut':
				case 'wispkit.subtree.copy': {
					const op = action === 'wispkit.subtree.cut' ? 'cut' : 'copy';
					this.clipboard = { op, paths: [...targets] };
					await this.status(pane, t('已{operation} {count} 项', {
						operation: op === 'cut' ? t('剪切') : t('复制'),
						count: targets.length,
					}));
					return;
				}
				case 'wispkit.subtree.paste':
					await this.pasteInto(pane, targets);
					return;
				case 'wispkit.subtree.rename':
					await this.renameEntry(pane, targets[0]);
					return;
				case 'wispkit.subtree.delete':
					await this.deleteEntries(pane, targets);
					return;
				case 'wispkit.subtree.newFile':
					await this.createEntry(pane, targets, false);
					return;
				case 'wispkit.subtree.newFolder':
					await this.createEntry(pane, targets, true);
					return;
				case 'wispkit.subtree.compare':
					await this.compareEntries(pane, targets);
					return;
				case 'wispkit.subtree.openDefault':
					await this.openDefault(pane, targets);
					return;
				case 'wispkit.subtree.openInVSCode':
					await this.openInVSCode(pane, targets);
					return;
				case 'wispkit.subtree.openInSystemExplorer':
					await this.openInSystemExplorer(pane, targets);
					return;
				case 'wispkit.subtree.openInTerminal':
					await this.openInTerminal(pane, targets);
					return;
				case 'wispkit.subtree.moveTo':
					await this.moveEntries(pane, targets);
					return;
				case 'wispkit.subtree.systemTerminal':
					await this.runSystemTerminal(pane, targets, '');
					return;
				default:
					await this.status(pane, t('未知操作：{action}', { action }), 'error');
					return;
			}
		} catch (error) {
			const detail = errorText(error);
			await this.status(pane, t('操作失败：{message}', { message: detail }), 'error');
			void this.host.showWarning(t('Wispkit：操作失败 —— {message}', { message: detail }));
		}
	}

	private displayDirectoryName(targetDir: string): string {
		const name = this.host.pathOps.basename(targetDir) || targetDir;
		return name.length > 40 ? `${name.slice(0, 39)}…` : name;
	}

	private async directoryFor(pane: PaneId, targets: readonly string[]): Promise<string> {
		const first = targets[0];
		if (first === undefined) {
			return this.paneRoots[pane];
		}
		const stat = await this.host.fs.stat(first);
		if (stat?.isDirectory) {
			return first;
		}
		return this.host.pathOps.dirname(first);
	}

	private async openDefault(pane: PaneId, targets: readonly string[]): Promise<void> {
		const target = targets[0];
		if (!target) {
			await this.status(pane, t('请先在子树里选中一个条目。'), 'error');
			return;
		}
		const name = this.host.pathOps.basename(target) || target;
		try {
			await this.host.openWithSystem(target);
		} catch (error) {
			await this.status(pane, t('无法用默认应用打开 {name}：{detail}', { name, detail: errorText(error) }), 'error');
			return;
		}
		await this.status(pane, t('已用默认应用打开 {name}', { name }));
	}

	private async openInVSCode(pane: PaneId, targets: readonly string[]): Promise<void> {
		const folder = await this.directoryFor(pane, targets);
		try {
			await this.host.executeCommand('vscode.openFolder', folder, { forceNewWindow: true });
		} catch (error) {
			await this.status(pane, t('在 VS Code 中打开失败：{detail}', { detail: errorText(error) }), 'error');
		}
	}

	private async openInSystemExplorer(pane: PaneId, targets: readonly string[]): Promise<void> {
		const folder = await this.directoryFor(pane, targets);
		const name = this.host.pathOps.basename(folder) || folder;
		try {
			await this.host.openWithSystem(folder);
		} catch (error) {
			await this.status(pane, t('无法在系统资源管理器中打开 {name}：{detail}', { name, detail: errorText(error) }), 'error');
			return;
		}
		await this.status(pane, t('已在系统资源管理器中打开 {name}', { name }));
	}

	private async openInTerminal(pane: PaneId, targets: readonly string[]): Promise<void> {
		const folder = await this.directoryFor(pane, targets);
		const name = this.host.pathOps.basename(folder) || folder;
		const terminal = this.host.createTerminal({ name, cwd: folder });
		terminal.show();
		await this.status(pane, t('已在内置终端中打开 {name}', { name }));
	}

	private async runSystemTerminal(pane: PaneId, targets: readonly string[], kind: string): Promise<void> {
		const options = systemTerminalOptions(this.host.platform);
		const option = options.find(candidate => candidate.kind === kind) ?? options[0];
		if (!option) {
			await this.status(pane, t('当前平台不支持「{kind}」', { kind: kind || 'system' }), 'error');
			return;
		}
		const folder = await this.directoryFor(pane, targets);
		const outcome = await this.host.launchSystemTerminal(option.kind, folder);
		if (!outcome.ok) {
			await this.status(pane, t('打开系统终端失败{scope}：{detail}', { scope: '', detail: outcome.message ?? '启动器执行失败。' }), 'error');
			return;
		}
		await this.status(pane, t('已在系统终端中打开{scope}', { scope: '' }));
	}

	private async moveEntries(pane: PaneId, targets: readonly string[]): Promise<void> {
		if (targets.length === 0) {
			await this.status(pane, t('请先在子树里选中要移动的条目。'), 'error');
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

		const failures: string[] = [];
		const moved: string[] = [];
		for (const target of targets) {
			const name = this.host.pathOps.basename(target);
			if (destination === target || isSameOrInside(this.host.pathOps, target, destination)) {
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
					failures.push(t('{name}：{message}', { name, message: errorText(copyError) }));
				}
			}
		}

		const folderName = this.host.pathOps.basename(destination) || destination;
		if (failures.length > 0) {
			await this.status(pane, t('移动失败{scope}：{detail}', { scope: '', detail: failures[0] }), 'error');
			void this.host.showWarning(t('Wispkit：移动失败 —— {detail}', { detail: failures[0] }));
		} else {
			await this.status(pane, t('已移动 {count} 项到 {target}', { count: moved.length, target: folderName }));
		}
		await this.refreshDirs([...moved.map(target => this.host.pathOps.dirname(target)), destination]);
	}

	private async pasteInto(pane: PaneId, targets: readonly string[]): Promise<void> {
		const state = this.clipboard;
		if (!state) {
			await this.status(pane, t('剪贴板是空的：先「复制」或「剪切」几个条目。'), 'error');
			return;
		}
		const directory = await this.directoryFor(pane, targets);
		if (!isSameOrInside(this.host.pathOps, this.paneRoots[pane], directory)) {
			await this.status(pane, t('粘贴目标不在这一侧的浏览范围内。'), 'error');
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
			await this.host.fs.copy(sourcePath, this.host.pathOps.join(directory, name), false);
			if (state.op === 'cut') {
				await this.host.fs.delete(sourcePath, true, true);
			}
		}
		const moved = state.op === 'cut';
		if (moved) {
			this.clipboard = undefined;
		}
		await this.status(pane, t('已{operation} {count} 项到 {directory}', {
			operation: moved ? t('移动') : t('粘贴'),
			count: state.paths.length,
			directory: this.displayDirectoryName(directory),
		}));
		await this.refreshDirs([directory, ...state.paths.map(source => this.host.pathOps.dirname(source))]);
	}

	private async renameEntry(pane: PaneId, target: string | undefined): Promise<void> {
		if (!target) {
			await this.status(pane, t('请先选中一个条目。'), 'error');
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
			await this.status(pane, problem, 'error');
			return;
		}
		await this.host.fs.rename(target, this.host.pathOps.join(this.host.pathOps.dirname(target), name), false);
		await this.status(pane, t('已重命名为 {name}', { name }));
		await this.refreshDirs([this.host.pathOps.dirname(target)], [target]);
	}

	private async deleteEntries(pane: PaneId, targets: readonly string[]): Promise<void> {
		if (targets.length === 0) {
			await this.status(pane, t('请先选中要删除的条目。'), 'error');
			return;
		}
		const removeLabel = t('删除');
		const [firstTarget = ''] = targets;
		const confirmed = await this.host.showWarning(
			deleteConfirmation(targets.length, this.host.pathOps.basename(firstTarget)),
			removeLabel,
		);
		if (confirmed !== removeLabel) {
			await this.status(pane, t('已取消删除'));
			return;
		}
		const failures: string[] = [];
		for (const target of targets) {
			try {
				await this.host.fs.delete(target, true, true);
			} catch (error) {
				failures.push(t('{name}：{message}', { name: this.host.pathOps.basename(target), message: errorText(error) }));
			}
		}
		const scope = targets.length > 1 ? t('（{count} 项）', { count: targets.length }) : '';
		if (failures.length > 0) {
			await this.status(pane, t('删除失败{scope}：{message}', { scope, message: failures[0] }), 'error');
			void this.host.showWarning(t('Wispkit：删除失败 —— {message}', { message: failures[0] }));
		} else {
			await this.status(pane, t('已删除{scope}', { scope }));
		}
		await this.refreshDirs(targets.map(target => this.host.pathOps.dirname(target)), targets);
	}

	private async createEntry(pane: PaneId, targets: readonly string[], asFolder: boolean): Promise<void> {
		const directory = await this.directoryFor(pane, targets);
		if (!isSameOrInside(this.host.pathOps, this.paneRoots[pane], directory)) {
			await this.status(pane, t('目标目录不在这一侧的浏览范围内。'), 'error');
			return;
		}
		const existing = new Set((await this.host.fs.readDirectory(directory)).map(entry => entry.name));
		const suggested = uniqueName(existing, asFolder ? t('新建文件夹') : t('新建文件.txt'));
		const dot = suggested.lastIndexOf('.');
		const input = await this.host.showInputBox({
			prompt: t('{action}于 {directory}', {
				action: asFolder ? t('新建文件夹') : t('新建文件'),
				directory: this.host.pathOps.basename(directory) || directory,
			}),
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
			await this.status(pane, problem, 'error');
			return;
		}
		const target = this.host.pathOps.join(directory, name);
		if (asFolder) {
			await this.host.fs.createDirectory(target);
		} else {
			await this.host.fs.writeFile(target, new Uint8Array());
		}
		await this.status(pane, t('已新建 {name}', { name }));
		await this.refreshDirs([directory]);
	}

	private async compareEntries(pane: PaneId, targets: readonly string[]): Promise<void> {
		if (targets.length !== 2) {
			await this.status(pane, t('比较需要恰好选中两个文件。'), 'error');
			return;
		}
		const [left, right] = targets;
		if (left === undefined || right === undefined) {
			return;
		}
		await this.host.diff(
			left,
			right,
			`${this.host.pathOps.basename(left)} ↔ ${this.host.pathOps.basename(right)}`,
		);
	}

	private async refreshDirs(dirs: readonly string[], removed: readonly string[] = []): Promise<void> {
		const unique = Array.from(new Set(dirs.filter(Boolean)));
		await this.host.postMessage({
			type: 'wispkit.compare.refreshDirs',
			dirs: unique,
			removed: [...removed],
		});
	}

	private async handleDragOut(paneId: string, message: Record<string, unknown>): Promise<void> {
		const pane: PaneId = isPaneId(paneId) ? paneId : 'left';
		const paths = readDropPaths(message.paths);
		if (paths.length === 0) {
			return;
		}
		const moveRequested = message.moveRequested === true;
		if (this.host.platform !== 'win32' || this.host.isRemote) {
			await this.host.writeClipboardText(paths.join('\r\n'));
			await this.status(pane, t('已把条目路径复制到剪贴板（拖出到系统只支持本机 Windows）。'));
			return;
		}
		const folder = await this.host.findExplorerDropTarget(this.host.dropTargetScriptPath);
		if (folder) {
			await this.copyOrMoveDroppedPaths(paths, folder, moveRequested, false, pane);
			return;
		}
		const copied = await this.host.copyPathsToSystemClipboard(paths);
		if (copied) {
			await this.status(pane, t('已把 {count} 个条目放入剪贴板，在资源管理器里 Ctrl+V 即可粘贴。', { count: paths.length }));
			this.host.showInformation(t('Wispkit：已把文件放入剪贴板，可在资源管理器里按 Ctrl+V 粘贴。'));
			return;
		}
		await this.status(pane, t('没有找到可放置的资源管理器窗口。'), 'error');
	}

	private async copyOrMoveDroppedPaths(
		sources: readonly string[],
		targetDir: string,
		moveByModifier: boolean,
		ask: boolean,
		pane: PaneId,
	): Promise<void> {
		let operation: 'copy' | 'move';
		if (!ask) {
			operation = moveByModifier ? 'move' : 'copy';
		} else {
			const choice = await this.host.showQuickPick(
				[
					{ label: `$(files) ${t('复制')}`, description: t('保留源文件，把副本放到目标文件夹'), operation: 'copy' },
					{ label: `$(move) ${t('移动')}`, description: t('把源文件移到目标文件夹（源位置删除）'), operation: 'move' },
				],
				{
					placeHolder: t('把 {count} 个条目放到 {target}：复制还是移动？', {
						count: sources.length,
						target: this.displayDirectoryName(targetDir),
					}),
					ignoreFocusOut: true,
				},
			);
			if (!choice?.operation) {
				await this.status(pane, t('已取消拖入。'));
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
					{ label: `$(warning) ${t('覆盖')}`, description: t('目标文件夹里已有同名条目（{names}）', { names: conflicts.map(name => this.host.pathOps.basename(name)).join('、') }), value: 'overwrite' },
					{ label: `$(diff-renamed) ${t('自动重命名')}`, description: t('用「副本」后缀避开冲突'), value: 'rename' },
					{ label: `$(close) ${t('取消')}`, value: 'cancel' },
				],
				{ placeHolder: t('目标文件夹里有 {count} 个同名条目，怎么处理？', { count: conflicts.length }), ignoreFocusOut: true },
			);
			if (!conflictChoice || conflictChoice.value === 'cancel') {
				await this.status(pane, t('已取消拖入。'));
				return;
			}
			mode = conflictChoice.value as 'overwrite' | 'rename';
		}

		const names = mode === 'rename'
			? pasteTargetNames(sources, existing, path => this.host.pathOps.basename(path))
			: sources.map(source => this.host.pathOps.basename(source));
		const failures: string[] = [];
		const touchedDirectories = new Set<string>([targetDir]);

		for (let index = 0; index < sources.length; index += 1) {
			const source = sources[index];
			const name = names[index];
			if (source === undefined || name === undefined) {
				continue;
			}
			const destination = this.host.pathOps.join(targetDir, name);
			if (samePath(this.host.pathOps, this.caseInsensitive, source, destination)) {
				continue;
			}
			try {
				const stat = await this.host.fs.stat(source);
				if (stat?.isDirectory && isSameOrInside(this.host.pathOps, source, targetDir)) {
					failures.push(t('{name}：不能把文件夹放到它自己里面', { name: this.host.pathOps.basename(source) }));
					continue;
				}
				if (operation === 'copy') {
					await this.host.fs.copy(source, destination, mode === 'overwrite');
				} else {
					await this.movePath(source, destination, mode === 'overwrite');
					touchedDirectories.add(this.host.pathOps.dirname(source));
				}
			} catch (error) {
				failures.push(t('{name}：{message}', { name: this.host.pathOps.basename(source), message: errorText(error) }));
			}
		}

		await this.refreshDirs([...touchedDirectories]);
		if (failures.length > 0) {
			await this.status(pane, t('拖入失败：{message}', { message: failures[0] }), 'error');
			void this.host.showWarning(t('Wispkit：拖入失败 —— {message}', { message: failures[0] }));
		} else {
			await this.status(pane, t('已{operation} {count} 个条目到 {target}', {
				operation: operation === 'copy' ? t('复制') : t('移动'),
				count: sources.length,
				target: this.displayDirectoryName(targetDir),
			}));
		}
	}

	private async importDroppedFiles(pane: PaneId, files: readonly DroppedFile[], targetDir: string): Promise<void> {
		const usable = files.filter(file => file.bytes && file.bytes.byteLength > 0);
		const broken = files.find(file => file.error || !file.bytes);
		if (usable.length === 0) {
			await this.status(pane, broken?.error || t('拖入的文件没有可读取的内容。'), 'error');
			return;
		}
		const existing = new Set((await this.host.fs.readDirectory(targetDir)).map(entry => entry.name));
		const desiredNames = usable.map((file, index) => {
			const name = this.host.pathOps.basename(String(file.name ?? '').replace(/[\\/]+/g, '/'));
			return name && !validateEntryName(name) ? name : `拖入文件-${index + 1}`;
		});
		const existingLower = new Set([...existing].map(name => name.toLowerCase()));
		const conflicts = desiredNames.filter(name => existingLower.has(name.toLowerCase()));
		let mode: 'overwrite' | 'rename' | 'cancel' = 'rename';
		if (conflicts.length > 0) {
			const choice = await this.host.showQuickPick(
				[
					{ label: `$(warning) ${t('覆盖')}`, description: t('已有同名文件：{names}', { names: conflicts.join('、') }), value: 'overwrite' },
					{ label: `$(diff-renamed) ${t('自动重命名')}`, description: t('用「副本」后缀避开冲突'), value: 'rename' },
					{ label: `$(close) ${t('取消')}`, value: 'cancel' },
				],
				{ placeHolder: t('目标文件夹里有 {count} 个同名文件，怎么处理？', { count: conflicts.length }), ignoreFocusOut: true },
			);
			if (!choice || choice.value === 'cancel') {
				await this.status(pane, t('已取消拖入。'));
				return;
			}
			mode = choice.value as 'overwrite' | 'rename';
		}
		const names = mode === 'rename'
			? pasteTargetNames(desiredNames, existing, name => name)
			: desiredNames;
		const failures: string[] = [];
		for (let index = 0; index < usable.length; index += 1) {
			const file = usable[index];
			const name = names[index];
			if (file === undefined || name === undefined) {
				continue;
			}
			const destination = this.host.pathOps.join(targetDir, name);
			try {
				await this.host.fs.writeFile(destination, file.bytes ?? new Uint8Array());
			} catch (error) {
				failures.push(t('{name}：{message}', { name: file.name, message: errorText(error) }));
			}
		}
		await this.refreshDirs([targetDir]);
		if (failures.length > 0) {
			await this.status(pane, t('拖入失败：{message}', { message: failures[0] }), 'error');
			void this.host.showWarning(t('Wispkit：拖入失败 —— {message}', { message: failures[0] }));
		} else {
			await this.status(pane, t('已复制 {count} 个文件到 {target}', { count: usable.length, target: this.displayDirectoryName(targetDir) }));
		}
	}

	private async handleDrop(paneId: string, message: Record<string, unknown>): Promise<void> {
		if (!isPaneId(paneId)) {
			return;
		}
		const paneRoot = this.paneRoots[paneId];
		const targetDir = String(message.targetDir ?? '');
		if (!targetDir) {
			await this.status(paneId, t('没有可放置的目标文件夹。'), 'error');
			return;
		}
		if (!paneRoot || !isSameOrInside(this.host.pathOps, paneRoot, targetDir)) {
			await this.status(paneId, t('拖放目标不在这一侧的浏览范围内。'), 'error');
			return;
		}

		const targetStat = await this.host.fs.stat(targetDir);
		if (targetStat === undefined) {
			await this.status(paneId, t('拖放目标不可用：{message}', { message: '目标不存在或无法访问。' }), 'error');
			return;
		}
		if (!targetStat.isDirectory) {
			await this.status(paneId, t('拖放目标不是文件夹。'), 'error');
			return;
		}

		const stringDrops = this.readDroppedStrings(message.strings);
		const fileDrops = this.readDroppedFiles(message.files);
		const sources = this.resolveDropSources(message);
		for (const extra of await this.resolveDroppedStringPaths(stringDrops)) {
			if (!sources.some(existing => samePath(this.host.pathOps, this.caseInsensitive, existing, extra))) {
				sources.push(extra);
			}
		}
		if (sources.length === 0) {
			if (fileDrops.length > 0) {
				await this.importDroppedFiles(paneId, fileDrops, targetDir);
				return;
			}
			await this.status(paneId, t('没有可拖动的条目：请从 Wispkit 面板或资源管理器拖动文件。'), 'error');
			return;
		}

		const operation: 'copy' | 'move' = isMoveDropRequested(message) ? 'move' : 'copy';
		const failures: string[] = [];
		const usable: string[] = [];

		for (const source of sources) {
			try {
				const stat = await this.host.fs.stat(source);
				if (samePath(this.host.pathOps, this.caseInsensitive, source, targetDir)) {
					continue;
				}
				if (stat?.isDirectory && isSameOrInside(this.host.pathOps, source, targetDir)) {
					failures.push(t('{name}：不能把文件夹放到它自己里面', { name: this.host.pathOps.basename(source) }));
					continue;
				}
				if (operation === 'move' && samePath(this.host.pathOps, this.caseInsensitive, this.host.pathOps.dirname(source), targetDir)) {
					continue;
				}
				usable.push(source);
			} catch (error) {
				failures.push(t('{name}：{message}', { name: this.host.pathOps.basename(source), message: errorText(error) }));
			}
		}

		if (usable.length === 0) {
			await this.finishDrop(paneId, {
				operation,
				targetDir,
				moved: [],
				refresh: [],
				error: failures[0],
				message: failures[0] ? t('拖放失败：{message}', { message: failures[0] }) : t('没有需要处理的条目。'),
			});
			return;
		}

		let existing: Set<string>;
		try {
			existing = new Set((await this.host.fs.readDirectory(targetDir)).map(entry => entry.name));
		} catch (error) {
			await this.status(paneId, t('无法读取目标文件夹：{message}', { message: errorText(error) }), 'error');
			return;
		}

		const existingLower = new Set([...existing].map(name => name.toLowerCase()));
		const conflicts = usable.filter(source =>
			!samePath(this.host.pathOps, this.caseInsensitive, this.host.pathOps.join(targetDir, this.host.pathOps.basename(source)), source)
			&& existingLower.has(this.host.pathOps.basename(source).toLowerCase()));

		let mode: 'overwrite' | 'rename' | 'cancel' = 'rename';
		if (conflicts.length > 0) {
			const choice = await this.host.showQuickPick(
				[
					{
						label: `$(diff-renamed) ${t('自动重命名')}`,
						description: t('目标里已有同名条目（{names}），用「副本」后缀避开冲突', { names: conflicts.map(name => this.host.pathOps.basename(name)).join('、') }),
						value: 'rename',
					},
					{
						label: `$(warning) ${t('覆盖')}`,
						description: t('用拖过来的条目替换目标里的同名条目'),
						value: 'overwrite',
					},
					{ label: `$(close) ${t('取消')}`, value: 'cancel' },
				],
				{ placeHolder: t('目标文件夹里有 {count} 个同名条目，怎么处理？', { count: conflicts.length }), ignoreFocusOut: true },
			);
			if (!choice || choice.value === 'cancel') {
				await this.status(paneId, t('已取消拖放。'));
				return;
			}
			mode = choice.value as 'overwrite' | 'rename';
		}

		const taken = new Set(existing);
		const names = usable.map(source => {
			const desired = this.host.pathOps.basename(source);
			if (mode === 'rename' || samePath(this.host.pathOps, this.caseInsensitive, this.host.pathOps.join(targetDir, desired), source)) {
				const name = uniqueName(taken, desired);
				taken.add(name);
				return name;
			}
			return desired;
		});

		let copiedCount = 0;
		const moved: string[] = [];
		for (let index = 0; index < usable.length; index += 1) {
			const source = usable[index];
			const name = names[index];
			if (source === undefined || name === undefined) {
				continue;
			}
			const destination = this.host.pathOps.join(targetDir, name);
			if (samePath(this.host.pathOps, this.caseInsensitive, source, destination)) {
				continue;
			}
			try {
				if (operation === 'copy') {
					await this.host.fs.copy(source, destination, mode === 'overwrite');
					copiedCount += 1;
				} else {
					await this.movePath(source, destination, mode === 'overwrite');
					moved.push(source);
				}
			} catch (error) {
				failures.push(t('{name}：{message}', { name: this.host.pathOps.basename(source), message: errorText(error) }));
			}
		}

		const successCount = operation === 'copy' ? copiedCount : moved.length;
		let summary: string;
		let error: string | undefined;
		if (successCount === 0 && failures.length === 0) {
			summary = t('没有需要处理的条目。');
		} else if (failures.length === 0) {
			summary = t('已{operation} {count} 个条目到 {target}', {
				operation: operation === 'copy' ? t('复制') : t('移动'),
				count: successCount,
				target: this.displayDirectoryName(targetDir),
			});
		} else if (successCount > 0) {
			error = failures[0];
			summary = t('已{operation} {count} 个条目，{failed} 个失败：{message}', {
				operation: operation === 'copy' ? t('复制') : t('移动'),
				count: successCount,
				failed: failures.length,
				message: failures[0],
			});
		} else {
			error = failures[0];
			summary = t('拖放失败：{message}', { message: failures[0] });
		}

		await this.finishDrop(paneId, {
			operation,
			targetDir,
			moved,
			refresh: refreshDirectories(this.host.pathOps, targetDir, moved, operation),
			error,
			message: summary,
		});
		if (error) {
			void this.host.showWarning(t('Wispkit：{message}', { message: summary }));
		}
	}

	private resolveDropSources(message: Record<string, unknown>): string[] {
		const out: string[] = [];
		const seen = new Set<string>();
		const add = (value: string): void => {
			const resolved = this.host.pathOps.resolve(value);
			const key = this.caseInsensitive ? resolved.toLowerCase() : resolved;
			if (seen.has(key)) {
				return;
			}
			seen.add(key);
			out.push(value);
		};
		for (const item of readDropPaths(message.paths)) {
			add(item);
		}
		for (const item of readDropPaths(message.uris)) {
			const fsPath = this.host.fileUriToFsPath(item);
			if (fsPath) {
				add(fsPath);
			}
		}
		return out;
	}

	private async resolveDroppedStringPaths(strings: readonly DroppedString[]): Promise<string[]> {
		const uriList = strings
			.filter(item => normalizeMime(item.mime) === 'text/uri-list')
			.map(item => item.text)
			.join('\r\n');
		const candidates: string[] = [];
		for (const entry of parseUriList(uriList)) {
			const fsPath = this.host.fileUriToFsPath(entry);
			if (fsPath) {
				candidates.push(fsPath);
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
		for (const candidate of candidates) {
			if (!candidate || out.some(existing => samePath(this.host.pathOps, this.caseInsensitive, existing, candidate))) {
				continue;
			}
			try {
				await this.host.fs.stat(candidate);
				out.push(candidate);
			} catch {
				// 不存在的条目当作普通文本，不在这里报错
			}
		}
		return out;
	}

	private async movePath(source: string, destination: string, overwrite: boolean): Promise<void> {
		try {
			await this.host.fs.rename(source, destination, overwrite);
			return;
		} catch {
			// 跨卷 / 目标被占用时 rename 会失败，走复制再删
		}
		await this.host.fs.copy(source, destination, overwrite);
		await this.host.fs.delete(source, true, true);
	}

	private async finishDrop(
		paneId: PaneId,
		result: {
			readonly operation: 'copy' | 'move';
			readonly targetDir: string;
			readonly moved: readonly string[];
			readonly refresh: readonly string[];
			readonly error?: string;
			readonly message: string;
		},
	): Promise<void> {
		await this.host.postMessage({
			type: 'wispkit.compare.dropResult',
			pane: paneId,
			operation: result.operation,
			targetDir: result.targetDir,
			moved: result.moved,
			refresh: {
				left: result.refresh.filter(item => isSameOrInside(this.host.pathOps, this.paneRoots.left, item)),
				right: result.refresh.filter(item => isSameOrInside(this.host.pathOps, this.paneRoots.right, item)),
			},
			error: result.error,
			message: result.message,
		});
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
			const name = typeof item.name === 'string' ? this.host.pathOps.basename(item.name.replace(/[\\/]+/g, '/')) : '';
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

/** 供其它宿主直接复用：把命令表本地化到目标语言（旧的 provider 也在用同一份逻辑）。 */
export function localizeCompareCommands(commands: readonly ExplorerCommand[], language: string): readonly ExplorerCommand[] {
	return localizeCommands(commands, resolveLocale(language));
}
