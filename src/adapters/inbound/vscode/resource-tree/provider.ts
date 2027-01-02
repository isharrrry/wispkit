import * as vscode from 'vscode';
import { t } from '../../../../application/shared/i18n/index.js';
import type { SystemTerminalKind } from '../../../../application/shared/system-terminal.js';
import {
	addFolder,
	addGroup,
	countNodes,
	countStoreNodes,
	createStore,
	findNode,
	flattenContainers,
	folderNameFromPath,
	isDescendant,
	moveNode,
	moveSibling,
	removeNode,
	renameNode,
	resolveStoredPath,
	displayStoredPath,
	serializeStore,
	toStoredPath,
	FolderStateCache,
	planExplorerFolderAdd,
	planImport,
	classifyExternalChange,
	decodeStoreText,
	type CachedFolderState,
	type ExternalChangeKind,
	type LoadResult,
	type ResourceFolderNode,
	type ResourceTreeStore,
	type ResourceTreeNode,
	type SystemTerminalLauncher,
	type UriClassification,
	type WorkspaceFolderLike,
} from '../../../../application/resource-tree/index.js';
import {
	clickCommandFor,
	folderDescription,
	folderOpenHint,
	folderStateFromCached,
	terminalNameFor,
} from '../../../../ui/resource-tree/presentation.js';

/**
 * 「自定义资源管理」的 VS Code 入站适配器：TreeDataProvider + 拖放控制器 + 命令层。
 *
 * 所有 IO / 跨域能力经 `deps` 注入（composition 装配出站实现），本文件不直接
 * import 出站适配器；纯模型 / 路径 / 状态 / 导入导出逻辑在 application/ui 核心。
 */

export const RESOURCE_TREE_VIEW_TYPE = 'wispkit.resourceTree';

const INTERNAL_MIME = 'application/vnd.code.tree.wispkit.resourcetree';
const URI_LIST_MIME = 'text/uri-list';
const STATE_REFRESH_DELAY_MS = 25;

export interface ResourceTreeStorage {
	workspaceFolderLikes(): WorkspaceFolderLike[];
	currentStorageResolution(): { readonly uri?: vscode.Uri; readonly error?: string; readonly usedDefault?: boolean };
	currentStorageUri(): vscode.Uri | undefined;
	storageDescription(uri: vscode.Uri | undefined): string;
	readStore(uri: vscode.Uri): Promise<LoadResult>;
	writeStore(uri: vscode.Uri, store: ResourceTreeStore): Promise<void>;
	writeTextAtomically(uri: vscode.Uri, text: string): Promise<void>;
	isFileNotFound(error: unknown): boolean;
	errorText(error: unknown): string;
}

export interface ResourceTreeOpeners {
	openSubtree(context: vscode.ExtensionContext, uri: vscode.Uri): Promise<void>;
	openCompare(context: vscode.ExtensionContext, provider: { getStore(): ResourceTreeStore; folderLikes(): WorkspaceFolderLike[] }): Promise<void>;
	openInSystemExplorer(fsPath: string): Promise<void>;
}

export interface ResourceTreeProviderDeps {
	readonly context: vscode.ExtensionContext;
	readonly storage: ResourceTreeStorage;
	readonly launchSystemTerminal: SystemTerminalLauncher;
	readonly openers: ResourceTreeOpeners;
}

function isResourceNode(value: unknown): value is ResourceTreeNode {
	if (!value || typeof value !== 'object') {
		return false;
	}
	const record = value as Record<string, unknown>;
	return (record.type === 'group' || record.type === 'folder')
		&& typeof record.id === 'string'
		&& typeof record.name === 'string'
		&& Array.isArray(record.children);
}

function folderNodes(nodes: readonly ResourceTreeNode[]): ResourceFolderNode[] {
	const result: ResourceFolderNode[] = [];
	for (const node of nodes) {
		if (node.type === 'folder') {
			result.push(node);
		}
		result.push(...folderNodes(node.children));
	}
	return result;
}

export class ResourceTreeProvider implements
	vscode.TreeDataProvider<ResourceTreeNode>,
	vscode.TreeDragAndDropController<ResourceTreeNode>,
	vscode.Disposable {
	public static readonly viewType = RESOURCE_TREE_VIEW_TYPE;

	readonly dragMimeTypes: readonly string[] = [INTERNAL_MIME, URI_LIST_MIME];
	readonly dropMimeTypes: readonly string[] = [INTERNAL_MIME, URI_LIST_MIME];

	private store: ResourceTreeStore = createStore();
	private storageUri: vscode.Uri | undefined;
	private lastPersistedText: string | undefined;
	private storageMessage: string | undefined;
	private view: vscode.TreeView<ResourceTreeNode> | undefined;
	private ready: Promise<void> | undefined;
	private readonly emitter = new vscode.EventEmitter<ResourceTreeNode | undefined | void>();
	private loadChain: Promise<void> = Promise.resolve();
	private readonly stateCache = new FolderStateCache({
		ttlMs: 30_000,
		maxEntries: 2000,
		maxConcurrency: 8,
		stat: async fsPath => {
			const stat = await vscode.workspace.fs.stat(vscode.Uri.file(fsPath));
			if ((stat.type & vscode.FileType.SymbolicLink)
				&& !(stat.type & vscode.FileType.Directory)
				&& !(stat.type & vscode.FileType.File)) {
				return 'broken-link';
			}
			return (stat.type & vscode.FileType.Directory) ? 'directory' : 'file';
		},
	});
	private readonly pendingStatePaths = new Set<string>();
	private stateRefreshTimer: ReturnType<typeof setTimeout> | undefined;
	private disposed = false;

	readonly onDidChangeTreeData = this.emitter.event;

	public constructor(public readonly deps: ResourceTreeProviderDeps) { }

	public attachView(view: vscode.TreeView<ResourceTreeNode>): void {
		this.view = view;
		this.updateViewState();
	}

	public initialize(): Promise<void> {
		if (!this.ready) {
			this.ready = this.reload(false).then(() => undefined);
		}
		return this.ready;
	}

	public async ensureReady(): Promise<void> {
		if (this.ready) {
			await this.ready;
		}
	}

	public getStore(): ResourceTreeStore {
		return this.store;
	}

	public getStorageUri(): vscode.Uri | undefined {
		return this.storageUri;
	}

	public folderLikes(): WorkspaceFolderLike[] {
		return this.deps.storage.workspaceFolderLikes();
	}

	// ── TreeDataProvider ─────────────────────────────────────────────────

	public getTreeItem(element: ResourceTreeNode): vscode.TreeItem {
		const collapsible = element.children.length > 0
			? vscode.TreeItemCollapsibleState.Collapsed
			: vscode.TreeItemCollapsibleState.None;
		const item = new vscode.TreeItem(element.name, collapsible);
		item.id = element.id;
		item.contextValue = element.type === 'folder' ? 'wispkitResourceFolder' : 'wispkitResourceGroup';

		if (element.type === 'group') {
			item.iconPath = new vscode.ThemeIcon('folder-library');
			item.description = element.children.length > 0 ? t('{count} 项', { count: element.children.length }) : '';
			item.tooltip = [
				element.name,
				t('类型：虚拟分组（只用于命名和归类，不对应磁盘文件夹）'),
				t('子项：{count}', { count: element.children.length }),
				t('点击只提示不能浏览；文件夹节点才对应磁盘目录'),
			].join('\n');
			const groupCommand = clickCommandFor(element);
			item.command = { ...groupCommand, arguments: [element] };
			return item;
		}

		const resolved = resolveStoredPath(element.path, this.folderLikes());
		const state = resolved
			? folderStateFromCached(this.cachedFolderState(resolved))
			: 'unresolved';
		if (state === 'directory' || state === 'unknown') {
			item.iconPath = new vscode.ThemeIcon('folder');
		} else {
			item.iconPath = new vscode.ThemeIcon('warning', new vscode.ThemeColor('problemsWarningIcon.foreground'));
		}
		const relative = resolved ? vscode.workspace.asRelativePath(resolved, false) : '';
		item.description = folderDescription(element.name, state, relative);
		item.tooltip = [
			element.name,
			t('类型：文件夹'),
			t('路径：{path}', { path: displayStoredPath(element.path, this.folderLikes()) }),
			t('子项：{count}', { count: element.children.length }),
			folderOpenHint(state),
		].join('\n');
		const folderCommand = clickCommandFor(element);
		item.command = { ...folderCommand, arguments: [element] };
		return item;
	}

	public getChildren(element?: ResourceTreeNode): ResourceTreeNode[] {
		const children = element ? [...element.children] : [...this.store.roots];
		this.prefetchFolderStates(children);
		return children;
	}

	public getParent(element: ResourceTreeNode): ResourceTreeNode | undefined {
		return findNode(this.store, element.id)?.parent;
	}

	// ── 文件夹状态缓存 ──────────────────────────────────────────────────

	private cachedFolderState(resolved: string): CachedFolderState | undefined {
		const lookup = this.stateCache.lookup(resolved);
		if (!lookup.fresh) {
			this.pendingStatePaths.add(resolved);
			this.scheduleStateRefresh();
		}
		return lookup.state;
	}

	private scheduleStateRefresh(): void {
		if (this.stateRefreshTimer) {
			return;
		}
		this.stateRefreshTimer = setTimeout(() => {
			this.stateRefreshTimer = undefined;
			const paths = [...this.pendingStatePaths];
			this.pendingStatePaths.clear();
			if (paths.length === 0) {
				return;
			}
			void this.stateCache.refresh(paths).then(changed => {
				if (changed) {
					this.fire();
				}
			});
		}, STATE_REFRESH_DELAY_MS);
	}

	private prefetchFolderStates(nodes: readonly ResourceTreeNode[]): void {
		const folders = nodes.filter((node): node is ResourceFolderNode => node.type === 'folder');
		if (folders.length === 0) {
			return;
		}
		const likes = this.folderLikes();
		const paths: string[] = [];
		for (const folder of folders) {
			const resolved = resolveStoredPath(folder.path, likes);
			if (resolved) {
				paths.push(resolved);
			}
		}
		if (paths.length === 0) {
			return;
		}
		void this.stateCache.refresh(paths).then(changed => {
			if (changed) {
				this.fire();
			}
		});
	}

	private async rebuildStateCache(force: boolean): Promise<void> {
		const likes = this.folderLikes();
		const paths = folderNodes(this.store.roots)
			.map(node => resolveStoredPath(node.path, likes))
			.filter((value): value is string => value !== undefined);
		this.stateCache.prune(paths);
		this.pendingStatePaths.clear();
		await this.stateCache.refresh(paths, { force });
	}

	private clearStateCache(): void {
		if (this.stateRefreshTimer) {
			clearTimeout(this.stateRefreshTimer);
			this.stateRefreshTimer = undefined;
		}
		this.pendingStatePaths.clear();
		this.stateCache.clear();
	}

	// ── 加载 / 保存 ──────────────────────────────────────────────────────

	public reload(notify: boolean): Promise<boolean> {
		const run = this.loadChain
			.then(() => this.doReload(notify))
			.catch(error => {
				this.showError(t('刷新资源树失败'), error);
				return false;
			});
		this.loadChain = run.then(() => undefined, () => undefined);
		return run;
	}

	private async doReload(notify: boolean): Promise<boolean> {
		const folders = vscode.workspace.workspaceFolders;
		if (!folders || folders.length === 0) {
			const changed = this.store.roots.length > 0;
			this.store = createStore();
			this.storageUri = undefined;
			this.lastPersistedText = undefined;
			this.storageMessage = undefined;
			this.clearStateCache();
			if (changed) {
				this.fire();
			}
			this.updateViewState();
			if (notify) {
				void vscode.window.showWarningMessage(t('当前没有打开工作区文件夹，资源树没有可保存的 JSON。'));
			}
			return false;
		}
		const resolution = this.deps.storage.currentStorageResolution();
		if (!resolution.uri) {
			this.storageMessage = resolution.error ?? t('资源树存储路径配置无效。');
			this.updateViewState();
			void vscode.window.showErrorMessage(t('资源树配置错误：{detail}', { detail: this.storageMessage }));
			return false;
		}
		const uri = resolution.uri;
		let result;
		try {
			result = await this.deps.storage.readStore(uri);
		} catch (error) {
			this.showError(t('刷新资源树失败'), error);
			return false;
		}
		if (result.error) {
			this.storageMessage = result.error;
			this.updateViewState();
			void vscode.window.showWarningMessage(t('资源树刷新失败：{error} 当前树保持不变，文件不会被覆盖。', {
				error: result.error,
			}));
			return false;
		}
		this.storageUri = uri;
		this.storageMessage = undefined;
		this.store = result.store;
		this.lastPersistedText = result.exists ? serializeStore(result.store) : undefined;
		await this.rebuildStateCache(true);
		this.fire();
		this.updateViewState();
		if (result.warnings.length > 0) {
			const preview = result.warnings.slice(0, 3).join('；');
			void vscode.window.showWarningMessage(t('资源树 JSON 有 {count} 处问题：{preview}', {
				count: result.warnings.length,
				preview,
			}));
		}
		if (notify) {
			if (!result.exists) {
				void vscode.window.showInformationMessage(t('资源树文件不存在，已按空树显示；第一次编辑时会自动创建。'));
			} else {
				void vscode.window.showInformationMessage(t('资源树已刷新：{count} 个节点。', {
					count: countStoreNodes(this.store),
				}));
			}
		}
		return true;
	}

	private updateViewState(): void {
		if (!this.view) {
			return;
		}
		this.view.description = this.deps.storage.storageDescription(this.storageUri);
		this.view.message = this.storageMessage
			?? (this.storageUri
				? undefined
				: t('请先打开一个工作区文件夹；资源树会保存在第一个工作区的 .WispkitView/resource-tree.json。'));
	}

	private fire(): void {
		if (this.disposed) {
			return;
		}
		this.emitter.fire();
	}

	private async commit(next: ResourceTreeStore): Promise<boolean> {
		if (next === this.store) {
			return false;
		}
		const resolution = this.deps.storage.currentStorageResolution();
		if (!resolution.uri) {
			void vscode.window.showErrorMessage(
				t('保存资源树失败：{detail}', {
					detail: resolution.error ?? t('没有可用的资源树存储位置。'),
				}),
			);
			return false;
		}
		const uri = resolution.uri;
		const external = await this.detectExternalChange(uri);
		if (external.kind !== 'none' && !await this.confirmExternalOverwrite(external)) {
			return false;
		}
		try {
			await this.deps.storage.writeStore(uri, next);
		} catch (error) {
			this.showError(t('保存资源树失败（旧文件保持不变）'), error);
			return false;
		}
		this.store = next;
		this.storageUri = uri;
		this.storageMessage = undefined;
		this.lastPersistedText = serializeStore(next);
		await this.rebuildStateCache(false);
		this.fire();
		this.updateViewState();
		return true;
	}

	private showError(prefix: string, error: unknown): void {
		const detail = error instanceof Error ? error.message : String(error);
		console.error(`[wispkit-resource-tree] ${prefix}:`, error);
		void vscode.window.showErrorMessage(`${prefix}：${detail}`);
	}

	private async detectExternalChange(uri: vscode.Uri): Promise<{ kind: ExternalChangeKind; detail: string }> {
		const knownText = this.storageUri && this.storageUri.toString() === uri.toString()
			? this.lastPersistedText
			: undefined;
		let result;
		try {
			result = await this.deps.storage.readStore(uri);
		} catch (error) {
			return {
				kind: 'modified',
				detail: t('读取失败：{detail}', { detail: this.deps.storage.errorText(error) }),
			};
		}
		if (result.error) {
			return { kind: 'modified', detail: result.error };
		}
		if (!result.exists) {
			return { kind: classifyExternalChange(knownText, undefined), detail: t('文件已不存在') };
		}
		const diskText = serializeStore(result.store);
		const kind = classifyExternalChange(knownText, diskText);
		return { kind, detail: kind === 'none' ? '' : t('内容与扩展上次确认的版本不同') };
	}

	private async confirmExternalOverwrite(
		change: { kind: ExternalChangeKind; detail: string },
	): Promise<boolean> {
		const what = change.kind === 'created'
			? t('资源树文件在外部被创建')
			: change.kind === 'deleted'
				? t('资源树文件已被外部删除')
				: t('资源树文件已被外部修改');
		const overwrite = t('覆盖外部修改');
		const cancel = t('取消');
		const answer = await vscode.window.showWarningMessage(
			t('{what}（{detail}）。继续保存会用当前树覆盖外部内容；此检查只发生在写入前，外部未保存的编辑之后保存时仍可能覆盖本次写入。', {
				what,
				detail: change.detail,
			}),
			overwrite,
			cancel,
		);
		if (answer === overwrite) {
			return true;
		}
		void vscode.window.showInformationMessage(t('已取消保存：资源树文件保持外部内容。'));
		return false;
	}

	public markPersisted(): void {
		this.lastPersistedText = serializeStore(this.store);
	}

	public async reveal(node: ResourceTreeNode | undefined): Promise<void> {
		if (!node || !this.view) {
			return;
		}
		try {
			await this.view.reveal(node, { select: true, focus: false, expand: true });
		} catch {
			// 树还没刷新到该节点时 reveal 会失败，忽略即可。
		}
	}

	// ── 变更 ────────────────────────────────────────────────────────────

	public async createGroup(parentId: string | null | undefined, name: string): Promise<ResourceTreeNode | undefined> {
		await this.ensureReady();
		const result = addGroup(this.store, parentId, name);
		if (!result.node) {
			void vscode.window.showWarningMessage(t('无法新建分组：已达到节点数量或层级上限。'));
			return undefined;
		}
		if (!await this.commit(result.store)) {
			return undefined;
		}
		await this.reveal(result.node);
		return result.node;
	}

	public async createFolder(
		parentId: string | null | undefined,
		name: string,
		path: string,
	): Promise<ResourceTreeNode | undefined> {
		await this.ensureReady();
		const result = addFolder(this.store, parentId, name, path);
		if (!result.node) {
			void vscode.window.showWarningMessage(t('无法添加文件夹：路径为空或已达到节点数量 / 层级上限。'));
			return undefined;
		}
		if (!await this.commit(result.store)) {
			return undefined;
		}
		await this.reveal(result.node);
		return result.node;
	}

	public async createFolders(
		parentId: string | null | undefined,
		items: ReadonlyArray<{ name: string; path: string }>,
	): Promise<number> {
		await this.ensureReady();
		let next = this.store;
		let last: ResourceTreeNode | undefined;
		let created = 0;
		for (const item of items) {
			const result = addFolder(next, parentId, item.name, item.path);
			if (result.node) {
				next = result.store;
				last = result.node;
				created += 1;
			}
		}
		if (created === 0) {
			void vscode.window.showWarningMessage(t('没有添加任何文件夹（路径为空或达到上限）。'));
			return 0;
		}
		if (!await this.commit(next)) {
			return 0;
		}
		await this.reveal(last);
		return created;
	}

	public async rename(id: string, name: string): Promise<boolean> {
		await this.ensureReady();
		const next = renameNode(this.store, id, name);
		if (next === this.store) {
			return false;
		}
		const ok = await this.commit(next);
		if (ok) {
			await this.reveal(findNode(next, id)?.node);
		}
		return ok;
	}

	public async remove(id: string): Promise<boolean> {
		await this.ensureReady();
		const next = removeNode(this.store, id);
		if (next === this.store) {
			return false;
		}
		return this.commit(next);
	}

	public async move(id: string, targetParentId: string | null | undefined): Promise<boolean> {
		await this.ensureReady();
		const next = moveNode(this.store, id, targetParentId);
		if (next === this.store) {
			void vscode.window.showWarningMessage(t('无法移动：目标不能是节点自身或它的子节点。'));
			return false;
		}
		const ok = await this.commit(next);
		if (ok) {
			await this.reveal(findNode(next, id)?.node);
		}
		return ok;
	}

	public async moveMany(ids: readonly string[], targetParentId: string | null | undefined): Promise<boolean> {
		await this.ensureReady();
		let next = this.store;
		for (const id of ids) {
			next = moveNode(next, id, targetParentId);
		}
		if (next === this.store) {
			void vscode.window.showWarningMessage(t('没有可移动的节点（目标可能位于节点自身内部）。'));
			return false;
		}
		return this.commit(next);
	}

	public async moveSibling(id: string, delta: number): Promise<boolean> {
		await this.ensureReady();
		const next = moveSibling(this.store, id, delta);
		if (next === this.store) {
			return false;
		}
		const ok = await this.commit(next);
		if (ok) {
			await this.reveal(findNode(next, id)?.node);
		}
		return ok;
	}

	public async replaceStore(store: ResourceTreeStore): Promise<boolean> {
		await this.ensureReady();
		return this.commit(store);
	}

	// ── 拖拽 ────────────────────────────────────────────────────────────

	public handleDrag(source: readonly ResourceTreeNode[], dataTransfer: vscode.DataTransfer): void {
		const ids = source.map(node => node.id);
		if (ids.length === 0) {
			return;
		}
		dataTransfer.set(INTERNAL_MIME, new vscode.DataTransferItem(JSON.stringify(ids)));
		const folders = folderNodes(source)
			.map(node => resolveStoredPath(node.path, this.folderLikes()))
			.filter((value): value is string => value !== undefined)
			.map(value => vscode.Uri.file(value).toString());
		if (folders.length > 0) {
			dataTransfer.set(URI_LIST_MIME, new vscode.DataTransferItem(folders.join('\r\n')));
		}
	}

	public async handleDrop(
		target: ResourceTreeNode | undefined,
		dataTransfer: vscode.DataTransfer,
		_token: vscode.CancellationToken,
	): Promise<void> {
		await this.ensureReady();
		const targetId = target ? target.id : null;

		const internal = dataTransfer.get(INTERNAL_MIME);
		if (internal) {
			let ids: string[] = [];
			try {
				const parsed: unknown = JSON.parse(await internal.asString());
				if (Array.isArray(parsed)) {
					ids = parsed.filter((value): value is string => typeof value === 'string');
				}
			} catch {
				return;
			}
			if (ids.length === 0) {
				return;
			}
			await this.moveMany(ids, targetId);
			return;
		}

		const uriList = dataTransfer.get(URI_LIST_MIME);
		if (!uriList) {
			return;
		}
		const raw = await uriList.asString();
		const items: Array<{ name: string; path: string }> = [];
		let skipped = 0;
		for (const line of raw.split(/\r?\n/)) {
			const value = line.trim();
			if (!value || value.startsWith('#')) {
				continue;
			}
			let uri: vscode.Uri;
			try {
				uri = vscode.Uri.parse(value);
			} catch {
				skipped += 1;
				continue;
			}
			try {
				const stat = await vscode.workspace.fs.stat(uri);
				if (!(stat.type & vscode.FileType.Directory)) {
					skipped += 1;
					continue;
				}
			} catch {
				skipped += 1;
				continue;
			}
			const fsPath = uri.fsPath || uri.path;
			items.push({
				name: folderNameFromPath(fsPath),
				path: toStoredPath(fsPath, this.folderLikes()),
			});
		}
		if (items.length === 0) {
			void vscode.window.showWarningMessage(t('拖入的内容里没有可添加的文件夹。'));
			return;
		}
		const created = await this.createFolders(targetId, items);
		if (skipped > 0) {
			void vscode.window.showWarningMessage(t('已添加 {created} 个文件夹，跳过 {skipped} 个非文件夹条目。', {
				created,
				skipped,
			}));
		}
	}

	public dispose(): void {
		this.disposed = true;
		this.clearStateCache();
		this.emitter.dispose();
	}
}

// ── 命令层 ────────────────────────────────────────────────────────────────

interface CommandDeps {
	readonly provider: ResourceTreeProvider;
	readonly view: vscode.TreeView<ResourceTreeNode>;
}

function selectedNode(deps: CommandDeps, arg: unknown): ResourceTreeNode | undefined {
	if (isResourceNode(arg)) {
		return arg;
	}
	return deps.view.selection[0];
}

function containerArg(arg: unknown): ResourceTreeNode | undefined {
	return isResourceNode(arg) ? arg : undefined;
}

function run(action: (...args: never[]) => Promise<void>): (...args: unknown[]) => void {
	return (...args: unknown[]) => {
		void action(...(args as never[])).catch(error => {
			console.error('[wispkit-resource-tree] command failed:', error);
			void vscode.window.showErrorMessage(t('操作失败：{detail}', {
				detail: error instanceof Error ? error.message : String(error),
			}));
		});
	};
}

function validateName(value: string): string | undefined {
	return value.trim().length === 0 ? t('名称不能为空') : undefined;
}

async function addGroupCommand(deps: CommandDeps, arg?: unknown): Promise<void> {
	const parent = containerArg(arg);
	const name = await vscode.window.showInputBox({
		title: parent ? t('在「{name}」下新建虚拟组', { name: parent.name }) : t('新建虚拟组'),
		prompt: t('虚拟组只用于命名和分组，不对应磁盘文件夹'),
		value: t('新建分组'),
		validateInput: validateName,
	});
	if (name === undefined) {
		return;
	}
	await deps.provider.createGroup(parent?.id ?? null, name);
}

async function addFolderCommand(deps: CommandDeps, arg?: unknown): Promise<void> {
	const parent = containerArg(arg);
	const picked = await vscode.window.showOpenDialog({
		canSelectFiles: false,
		canSelectFolders: true,
		canSelectMany: true,
		title: parent ? t('添加文件夹到「{name}」', { name: parent.name }) : t('添加文件夹到自定义资源管理'),
		openLabel: t('添加文件夹'),
		defaultUri: vscode.workspace.workspaceFolders?.[0]?.uri,
	});
	if (!picked || picked.length === 0) {
		return;
	}
	const items: Array<{ name: string; path: string }> = [];
	let skipped = 0;
	for (const uri of picked) {
		try {
			const stat = await vscode.workspace.fs.stat(uri);
			if (!(stat.type & vscode.FileType.Directory)) {
				skipped += 1;
				continue;
			}
		} catch {
			skipped += 1;
			continue;
		}
		const base = folderNameFromPath(uri.fsPath || uri.path);
		let name = base;
		if (picked.length === 1) {
			const input = await vscode.window.showInputBox({
				title: t('文件夹显示名称'),
				prompt: t('只影响树里的显示名，不会重命名磁盘文件夹'),
				value: base,
				validateInput: validateName,
			});
			if (input === undefined) {
				return;
			}
			name = input.trim() || base;
		}
		items.push({ name, path: toStoredPath(uri.fsPath || uri.path, deps.provider.folderLikes()) });
	}
	if (items.length === 0) {
		void vscode.window.showWarningMessage(t('选择的内容里没有可添加的文件夹。'));
		return;
	}
	const created = await deps.provider.createFolders(parent?.id ?? null, items);
	if (skipped > 0) {
		void vscode.window.showWarningMessage(t('已添加 {created} 个文件夹，跳过 {skipped} 个非文件夹条目。', {
			created,
			skipped,
		}));
	}
}

async function addFolderFromExplorerCommand(deps: CommandDeps, ...args: unknown[]): Promise<void> {
	const plan = await planExplorerFolderAdd(args, {
		folders: deps.provider.folderLikes(),
		classify: async (uri): Promise<UriClassification> => {
			try {
				const stat = await vscode.workspace.fs.stat(uri as vscode.Uri);
				return (stat.type & vscode.FileType.Directory) ? 'directory' : 'not-directory';
			} catch (error) {
				return { error: error instanceof Error ? error.message : String(error) };
			}
		},
		promptName: async (defaultName: string) => vscode.window.showInputBox({
			title: t('添加到自定义资源管理'),
			prompt: t('显示名称（不会重命名磁盘文件夹）'),
			value: defaultName,
			validateInput: validateName,
		}),
	});
	switch (plan.kind) {
		case 'no-selection':
			void vscode.window.showInformationMessage(t('请从资源管理器右键一个文件夹再使用此命令。'));
			return;
		case 'invalid-single':
			void vscode.window.showWarningMessage(t('只能添加文件夹。'));
			return;
		case 'stat-failed':
			void vscode.window.showWarningMessage(t('无法读取文件夹：{message}', { message: plan.message }));
			return;
		case 'no-folders':
			void vscode.window.showWarningMessage(t('选择的内容里没有可添加的文件夹。'));
			return;
		case 'cancelled':
			return;
		case 'ready': {
			const created = await deps.provider.createFolders(null, plan.items);
			if (plan.skipped > 0) {
				void vscode.window.showWarningMessage(t('已添加 {created} 个文件夹，跳过 {skipped} 个非文件夹条目。', {
					created,
					skipped: plan.skipped,
				}));
			} else if (created > 1) {
				void vscode.window.showInformationMessage(t('已添加 {created} 个文件夹。', { created }));
			}
			return;
		}
	}
}

async function renameCommand(deps: CommandDeps, arg?: unknown): Promise<void> {
	const node = selectedNode(deps, arg);
	if (!node) {
		return;
	}
	const name = await vscode.window.showInputBox({
		title: t('重命名「{name}」', { name: node.name }),
		prompt: node.type === 'folder' ? t('只改树里的显示名，不会重命名磁盘文件夹') : t('虚拟组名称'),
		value: node.name,
		validateInput: validateName,
	});
	if (name === undefined || name.trim() === node.name) {
		return;
	}
	await deps.provider.rename(node.id, name.trim());
}

async function removeCommand(deps: CommandDeps, arg?: unknown): Promise<void> {
	const node = selectedNode(deps, arg);
	if (!node) {
		return;
	}
	const count = countNodes(node);
	const detail = count > 1
		? t('「{name}」及其 {count} 个子节点', { name: node.name, count: count - 1 })
		: t('「{name}」', { name: node.name });
	const confirmDelete = t('删除');
	const answer = await vscode.window.showWarningMessage(
		t('确定从自定义资源管理中删除{detail}？不会删除磁盘上的任何文件。', { detail }),
		{ modal: true },
		confirmDelete,
	);
	if (answer !== confirmDelete) {
		return;
	}
	await deps.provider.remove(node.id);
}

interface MovePick extends vscode.QuickPickItem {
	readonly targetId: string | null;
}

async function moveToCommand(deps: CommandDeps, arg?: unknown): Promise<void> {
	const node = selectedNode(deps, arg);
	if (!node) {
		return;
	}
	const store = deps.provider.getStore();
	const items: MovePick[] = [{
		label: t('$(home) 根目录'),
		description: t('移到资源树最外层'),
		targetId: null,
	}];
	for (const entry of flattenContainers(store)) {
		if (entry.node.id === node.id || isDescendant(store, node.id, entry.node.id)) {
			continue;
		}
		items.push({
			label: `${'　'.repeat(entry.depth)}$(folder) ${entry.node.name}`,
			description: entry.path.join(' / '),
			targetId: entry.node.id,
		});
	}
	const picked = await vscode.window.showQuickPick(items, {
		title: t('移动「{name}」到…', { name: node.name }),
		placeHolder: t('选择目标分组 / 文件夹'),
		matchOnDescription: true,
	});
	if (!picked) {
		return;
	}
	await deps.provider.move(node.id, picked.targetId);
}

async function moveUpCommand(deps: CommandDeps, arg?: unknown): Promise<void> {
	const node = selectedNode(deps, arg);
	if (node) {
		await deps.provider.moveSibling(node.id, -1);
	}
}

async function moveDownCommand(deps: CommandDeps, arg?: unknown): Promise<void> {
	const node = selectedNode(deps, arg);
	if (node) {
		await deps.provider.moveSibling(node.id, 1);
	}
}

function folderPath(
	node: ResourceTreeNode,
	likes: WorkspaceFolderLike[],
	action: string,
): string | undefined {
	if (node.type !== 'folder') {
		void vscode.window.showInformationMessage(t('虚拟分组不对应真实文件夹，不能{action}。', { action }));
		return undefined;
	}
	const resolved = resolveStoredPath(node.path, likes);
	if (!resolved) {
		void vscode.window.showWarningMessage(t('无法解析路径「{path}」；请检查工作区是否匹配。', { path: node.path }));
		return undefined;
	}
	return resolved;
}

async function folderTarget(
	node: ResourceTreeNode,
	likes: WorkspaceFolderLike[],
	action: string,
): Promise<vscode.Uri | undefined> {
	const resolved = folderPath(node, likes, action);
	if (!resolved) {
		return undefined;
	}
	const uri = vscode.Uri.file(resolved);
	try {
		const stat = await vscode.workspace.fs.stat(uri);
		if ((stat.type & vscode.FileType.SymbolicLink)
			&& !(stat.type & vscode.FileType.Directory)
			&& !(stat.type & vscode.FileType.File)) {
			void vscode.window.showWarningMessage(t('链接已断开（目标不存在）：{path}', { path: resolved }));
			return undefined;
		}
		if (!(stat.type & vscode.FileType.Directory)) {
			void vscode.window.showWarningMessage(t('目标路径不是文件夹。'));
			return undefined;
		}
	} catch {
		void vscode.window.showWarningMessage(t('文件夹不存在：{path}', { path: resolved }));
		return undefined;
	}
	return uri;
}

async function openFolderCommand(deps: CommandDeps, arg?: unknown): Promise<void> {
	const node = selectedNode(deps, arg);
	if (!node) {
		return;
	}
	const uri = await folderTarget(node, deps.provider.folderLikes(), t('浏览'));
	if (!uri) {
		return;
	}
	await deps.provider.deps.openers.openSubtree(deps.provider.deps.context, uri);
}

async function openTerminalCommand(deps: CommandDeps, arg?: unknown): Promise<void> {
	const node = selectedNode(deps, arg);
	if (!node) {
		return;
	}
	const uri = await folderTarget(node, deps.provider.folderLikes(), t('打开终端'));
	if (!uri) {
		return;
	}
	const terminal = vscode.window.createTerminal({
		name: terminalNameFor(node),
		cwd: uri,
	});
	terminal.show();
}

async function copyPathCommand(deps: CommandDeps, arg?: unknown): Promise<void> {
	const node = selectedNode(deps, arg);
	if (!node) {
		return;
	}
	const path = folderPath(node, deps.provider.folderLikes(), t('复制路径'));
	if (!path) {
		return;
	}
	await vscode.env.clipboard.writeText(path);
	void vscode.window.showInformationMessage(t('已复制路径：{path}', { path }));
}

async function openInVSCodeCommand(deps: CommandDeps, arg?: unknown): Promise<void> {
	const node = selectedNode(deps, arg);
	if (!node) {
		return;
	}
	const uri = await folderTarget(node, deps.provider.folderLikes(), t('在 VS Code 中打开'));
	if (!uri) {
		return;
	}
	try {
		await vscode.commands.executeCommand('vscode.openFolder', uri, { forceNewWindow: true });
	} catch (error) {
		void vscode.window.showErrorMessage(t('在 VS Code 中打开失败：{detail}', { detail: deps.provider.deps.storage.errorText(error) }));
	}
}

async function openInSystemExplorerCommand(deps: CommandDeps, arg?: unknown): Promise<void> {
	const node = selectedNode(deps, arg);
	if (!node) {
		return;
	}
	const uri = await folderTarget(node, deps.provider.folderLikes(), t('在系统资源管理器中打开'));
	if (!uri) {
		return;
	}
	try {
		await deps.provider.deps.openers.openInSystemExplorer(uri.fsPath);
	} catch (error) {
		void vscode.window.showWarningMessage(t('无法打开系统资源管理器：{path}（{detail}）', {
			path: uri.fsPath,
			detail: deps.provider.deps.storage.errorText(error),
		}));
	}
}

async function systemTerminalCommand(
	deps: CommandDeps,
	kind: SystemTerminalKind,
	arg?: unknown,
): Promise<void> {
	const node = selectedNode(deps, arg);
	if (!node) {
		return;
	}
	const uri = await folderTarget(node, deps.provider.folderLikes(), t('用系统终端打开'));
	if (!uri) {
		return;
	}
	const outcome = await deps.provider.deps.launchSystemTerminal.launch(kind, uri.fsPath);
	if (!outcome.ok) {
		void vscode.window.showWarningMessage(t('打开系统终端失败：{message}', { message: outcome.message }));
	}
}

async function refreshCommand(deps: CommandDeps): Promise<void> {
	await deps.provider.reload(true);
}

async function compareBrowseCommand(deps: CommandDeps): Promise<void> {
	await deps.provider.deps.openers.openCompare(deps.provider.deps.context, deps.provider);
}

async function exportCommand(deps: CommandDeps): Promise<void> {
	const first = vscode.workspace.workspaceFolders?.[0];
	const target = await vscode.window.showSaveDialog({
		title: t('导出自定义资源管理'),
		filters: { JSON: ['json'] },
		defaultUri: first ? vscode.Uri.joinPath(first.uri, 'wispkit-resource-tree.json') : undefined,
		saveLabel: t('导出'),
	});
	if (!target) {
		return;
	}
	try {
		await deps.provider.deps.storage.writeTextAtomically(target, serializeStore(deps.provider.getStore()));
	} catch (error) {
		void vscode.window.showErrorMessage(t('导出失败：{detail}', { detail: deps.provider.deps.storage.errorText(error) }));
		return;
	}
	void vscode.window.showInformationMessage(t('资源树已导出到 {path}。', {
		path: vscode.workspace.asRelativePath(target, false),
	}));
}

async function importCommand(deps: CommandDeps): Promise<void> {
	const picked = await vscode.window.showOpenDialog({
		canSelectFiles: true,
		canSelectFolders: false,
		canSelectMany: false,
		title: t('导入自定义资源管理 JSON'),
		filters: { JSON: ['json'] },
		openLabel: t('导入'),
	});
	const source = picked?.[0];
	if (source === undefined) {
		return;
	}
	let text: string;
	try {
		text = decodeStoreText(await vscode.workspace.fs.readFile(source));
	} catch (error) {
		void vscode.window.showErrorMessage(t('读取导入文件失败：{detail}', { detail: deps.provider.deps.storage.errorText(error) }));
		return;
	}
	const plan = planImport(text, countStoreNodes(deps.provider.getStore()));
	if (!plan.ok || !plan.store) {
		void vscode.window.showErrorMessage(t('导入失败：{detail}', {
			detail: plan.error ?? t('文件内容无法解析。'),
		}));
		return;
	}
	if (plan.warningMessage) {
		await vscode.window.showWarningMessage(plan.warningMessage);
	}
	const confirmImport = t('导入并替换');
	const answer = await vscode.window.showWarningMessage(
		plan.confirmMessage ?? '',
		{ modal: true },
		confirmImport,
	);
	if (answer !== confirmImport) {
		return;
	}
	if (await deps.provider.replaceStore(plan.store)) {
		void vscode.window.showInformationMessage(t('资源树已导入：{count} 个节点。', {
			count: plan.nodeCount,
		}));
	}
}

async function openStorageCommand(deps: CommandDeps): Promise<void> {
	const resolution = deps.provider.deps.storage.currentStorageResolution();
	if (!resolution.uri) {
		void vscode.window.showWarningMessage(resolution.error ?? t('当前没有打开工作区文件夹。'));
		return;
	}
	const uri = resolution.uri;
	let stat: vscode.FileStat | undefined;
	try {
		stat = await vscode.workspace.fs.stat(uri);
	} catch (error) {
		if (!deps.provider.deps.storage.isFileNotFound(error)) {
			void vscode.window.showErrorMessage(t('无法访问资源树文件：{detail}', { detail: deps.provider.deps.storage.errorText(error) }));
			return;
		}
	}
	if (stat && (stat.type & vscode.FileType.Directory)) {
		void vscode.window.showErrorMessage(t('资源树路径是一个目录，无法打开：{path}', {
			path: uri.fsPath || uri.toString(),
		}));
		return;
	}
	if (!stat) {
		try {
			await deps.provider.deps.storage.writeStore(uri, deps.provider.getStore());
			deps.provider.markPersisted();
		} catch (error) {
			void vscode.window.showErrorMessage(t('无法创建资源树文件：{detail}', { detail: deps.provider.deps.storage.errorText(error) }));
			return;
		}
	}
	try {
		await vscode.window.showTextDocument(uri, { preview: false });
	} catch (error) {
		void vscode.window.showErrorMessage(t('无法打开资源树 JSON：{detail}', { detail: deps.provider.deps.storage.errorText(error) }));
	}
}

export function registerResourceTree(context: vscode.ExtensionContext, deps: ResourceTreeProviderDeps): vscode.Disposable {
	const provider = new ResourceTreeProvider(deps);
	const view = vscode.window.createTreeView(RESOURCE_TREE_VIEW_TYPE, {
		treeDataProvider: provider,
		dragAndDropController: provider,
		showCollapseAll: true,
	});
	provider.attachView(view);

	const commandDeps: CommandDeps = { provider, view };
	const disposables: vscode.Disposable[] = [
		view,
		provider,
		vscode.commands.registerCommand('wispkit.resourceTree.addGroup', run((arg?: unknown) => addGroupCommand(commandDeps, arg))),
		vscode.commands.registerCommand('wispkit.resourceTree.addFolder', run((arg?: unknown) => addFolderCommand(commandDeps, arg))),
		vscode.commands.registerCommand('wispkit.resourceTree.addFolderFromExplorer', run((...args: unknown[]) => addFolderFromExplorerCommand(commandDeps, ...args))),
		vscode.commands.registerCommand('wispkit.resourceTree.rename', run((arg?: unknown) => renameCommand(commandDeps, arg))),
		vscode.commands.registerCommand('wispkit.resourceTree.remove', run((arg?: unknown) => removeCommand(commandDeps, arg))),
		vscode.commands.registerCommand('wispkit.resourceTree.moveTo', run((arg?: unknown) => moveToCommand(commandDeps, arg))),
		vscode.commands.registerCommand('wispkit.resourceTree.moveUp', run((arg?: unknown) => moveUpCommand(commandDeps, arg))),
		vscode.commands.registerCommand('wispkit.resourceTree.moveDown', run((arg?: unknown) => moveDownCommand(commandDeps, arg))),
		vscode.commands.registerCommand('wispkit.resourceTree.openFolder', run((arg?: unknown) => openFolderCommand(commandDeps, arg))),
		vscode.commands.registerCommand('wispkit.resourceTree.convert', run(async (arg?: unknown) => {
			const node = selectedNode(commandDeps, arg);
			const uri = node && await folderTarget(node, provider.folderLikes(), t('浏览'));
			if (uri) {
				await vscode.commands.executeCommand('wispkit.convert', uri);
			}
		})),
		vscode.commands.registerCommand('wispkit.resourceTree.openTerminal', run((arg?: unknown) => openTerminalCommand(commandDeps, arg))),
		vscode.commands.registerCommand('wispkit.resourceTree.copyPath', run((arg?: unknown) => copyPathCommand(commandDeps, arg))),
		vscode.commands.registerCommand('wispkit.resourceTree.openInVSCode', run((arg?: unknown) => openInVSCodeCommand(commandDeps, arg))),
		vscode.commands.registerCommand('wispkit.resourceTree.openInSystemExplorer', run((arg?: unknown) => openInSystemExplorerCommand(commandDeps, arg))),
		vscode.commands.registerCommand('wispkit.resourceTree.systemTerminal.cmd', run((arg?: unknown) => systemTerminalCommand(commandDeps, 'windows-cmd', arg))),
		vscode.commands.registerCommand('wispkit.resourceTree.systemTerminal.powerShell', run((arg?: unknown) => systemTerminalCommand(commandDeps, 'windows-powershell', arg))),
		vscode.commands.registerCommand('wispkit.resourceTree.systemTerminal.cmdAdmin', run((arg?: unknown) => systemTerminalCommand(commandDeps, 'windows-cmd-admin', arg))),
		vscode.commands.registerCommand('wispkit.resourceTree.systemTerminal.powerShellAdmin', run((arg?: unknown) => systemTerminalCommand(commandDeps, 'windows-powershell-admin', arg))),
		vscode.commands.registerCommand('wispkit.resourceTree.systemTerminal.terminalApp', run((arg?: unknown) => systemTerminalCommand(commandDeps, 'macos-terminal', arg))),
		vscode.commands.registerCommand('wispkit.resourceTree.systemTerminal.linux', run((arg?: unknown) => systemTerminalCommand(commandDeps, 'linux-terminal', arg))),
		vscode.commands.registerCommand('wispkit.resourceTree.refresh', run(() => refreshCommand(commandDeps))),
		vscode.commands.registerCommand('wispkit.resourceTree.compareBrowse', run(() => compareBrowseCommand(commandDeps))),
		vscode.commands.registerCommand('wispkit.resourceTree.export', run(() => exportCommand(commandDeps))),
		vscode.commands.registerCommand('wispkit.resourceTree.import', run(() => importCommand(commandDeps))),
		vscode.commands.registerCommand('wispkit.resourceTree.openStorage', run(() => openStorageCommand(commandDeps))),
		vscode.workspace.onDidChangeConfiguration(event => {
			if (event.affectsConfiguration('wispkit.resourceTree.file')) {
				void provider.reload(true);
			}
		}),
		vscode.workspace.onDidChangeWorkspaceFolders(() => {
			void provider.reload(false);
		}),
	];

	void provider.initialize();
	return vscode.Disposable.from(...disposables);
}
