import * as vscode from 'vscode';
import { t } from '../../../../application/shared/i18n/index.js';
import {
	ListStorage,
	type StorageDeviceKind,
	type StorageDeviceNode,
	type StorageInfoNode,
	type StorageMountNode,
	type StorageNode,
} from '../../../../application/storage/index.js';

/**
 * 活动栏「自定义资源管理」下方的「存储器」区域（入站适配器）。
 *
 * 枚举走注入的 `ListStorage` 用例（组合根用 `buildContainer().listStorage` 装配），
 * 本文件只做 TreeDataProvider 接线，不 import 旧 `src/storage/**` 兼容出口。
 */

export const STORAGE_VIEW_TYPE = 'wispkit.storage';

const CACHE_TTL_MS = 30_000;
const STORAGE_ERROR_ID = 'storage:error';

const KIND_ICON: Record<StorageDeviceKind, string> = {
	disk: 'database',
	removable: 'plug',
	network: 'remote',
	optical: 'disc',
	other: 'circle-slash',
};

function isDevice(node: StorageNode): node is StorageDeviceNode {
	return node.type === 'storageDevice';
}

function isMount(node: StorageNode): node is StorageMountNode {
	return node.type === 'folder';
}

function isInfo(node: StorageNode): node is StorageInfoNode {
	return node.type === 'storageInfo';
}

function makeInfo(id: string, name: string, description: string, tooltip: string): StorageInfoNode {
	return { type: 'storageInfo', id, name, description, tooltip, children: [] };
}

export class StorageTreeProvider implements vscode.TreeDataProvider<StorageNode>, vscode.Disposable {
	public static readonly viewType = STORAGE_VIEW_TYPE;

	private roots: StorageNode[] | undefined;
	private loadedAt = 0;
	private loading: Promise<StorageNode[]> | undefined;
	private loadToken = 0;
	private view: vscode.TreeView<StorageNode> | undefined;
	private disposed = false;
	private readonly emitter = new vscode.EventEmitter<StorageNode | undefined | void>();

	readonly onDidChangeTreeData = this.emitter.event;

	public constructor(private readonly listStorage: ListStorage) {}

	public attachView(view: vscode.TreeView<StorageNode>): void {
		this.view = view;
	}

	public getTreeItem(element: StorageNode): vscode.TreeItem {
		if (isDevice(element)) {
			const item = new vscode.TreeItem(
				element.name,
				element.children.length > 0
					? vscode.TreeItemCollapsibleState.Collapsed
					: vscode.TreeItemCollapsibleState.None,
			);
			item.id = element.id;
			item.contextValue = 'wispkitStorageDevice';
			item.iconPath = new vscode.ThemeIcon(KIND_ICON[element.kind]);
			item.description = element.description;
			item.tooltip = element.tooltip;
			return item;
		}

		if (isMount(element)) {
			const item = new vscode.TreeItem(element.name, vscode.TreeItemCollapsibleState.None);
			item.id = element.id;
			item.contextValue = 'wispkitStorageMount';
			item.iconPath = new vscode.ThemeIcon('folder');
			item.description = element.sizeText;
			item.tooltip = element.tooltipText;
			item.command = {
				command: 'wispkit.resourceTree.openFolder',
				title: t('浏览文件夹'),
				arguments: [element],
			};
			return item;
		}

		const failed = element.id === STORAGE_ERROR_ID;
		const item = new vscode.TreeItem(element.name, vscode.TreeItemCollapsibleState.None);
		item.id = element.id;
		item.contextValue = 'wispkitStorageInfo';
		item.iconPath = failed
			? new vscode.ThemeIcon('warning', new vscode.ThemeColor('problemsWarningIcon.foreground'))
			: new vscode.ThemeIcon('info');
		item.description = element.description;
		item.tooltip = element.tooltip;
		return item;
	}

	public getChildren(element?: StorageNode): StorageNode[] | Promise<StorageNode[]> {
		if (element) {
			return isDevice(element) ? [...element.children] : [];
		}
		return this.load(false);
	}

	private load(force: boolean): Promise<StorageNode[]> {
		if (!force && this.roots && Date.now() - this.loadedAt < CACHE_TTL_MS) {
			return Promise.resolve(this.roots);
		}
		if (!force && this.loading) {
			return this.loading;
		}
		const token = ++this.loadToken;
		const promise = this.listStorage.execute()
			.then(({ devices }): StorageNode[] => {
				if (token !== this.loadToken) {
					return this.roots ?? [...devices];
				}
				const nodes: StorageNode[] = devices.length > 0
					? [...devices]
					: [makeInfo(
						'storage:empty',
						t('未检测到存储器'),
						t('系统没有返回可用的磁盘或挂载点'),
						t('可能是权限不足、运行在容器中，或系统没有任何已挂载的卷。'),
					)];
				this.roots = nodes;
				this.loadedAt = Date.now();
				this.updateViewState(devices.length);
				return nodes;
			})
			.catch((error: unknown): StorageNode[] => {
				const message = error instanceof Error ? error.message : String(error);
				console.error('[wispkit-storage] 枚举存储器失败：', error);
				if (token === this.loadToken) {
					this.roots = [makeInfo(
						STORAGE_ERROR_ID,
						t('无法读取系统存储器'),
						t('点击标题栏的刷新按钮重试'),
						message,
					)];
					this.loadedAt = Date.now();
					this.updateViewState(0, message);
				}
				return this.roots ?? [];
			});
		this.loading = promise;
		void promise.finally(() => {
			if (this.loading === promise) {
				this.loading = undefined;
			}
		});
		return promise;
	}

	public async refresh(notify: boolean): Promise<void> {
		this.loadToken += 1;
		this.roots = undefined;
		this.loading = undefined;
		this.loadedAt = 0;
		if (this.view?.visible) {
			this.fire();
		}
		const nodes = await this.load(true);
		this.fire();
		if (notify) {
			const devices = nodes.filter(isDevice).length;
			if (nodes.some(node => isInfo(node) && node.id === STORAGE_ERROR_ID)) {
				void vscode.window.showWarningMessage(t('刷新存储器失败，详情见「存储器」视图正文。'));
				return;
			}
			void vscode.window.showInformationMessage(t('存储器已刷新：{count} 个设备。', { count: devices }));
		}
	}

	public refreshIfStale(): void {
		if (!this.roots || Date.now() - this.loadedAt >= CACHE_TTL_MS) {
			void this.refresh(false);
		}
	}

	private updateViewState(deviceCount: number, error?: string): void {
		if (!this.view) {
			return;
		}
		this.view.message = error ? t('无法读取系统存储器：{error}', { error }) : undefined;
		this.view.description = error
			? undefined
			: deviceCount > 0 ? t('{count} 个设备', { count: deviceCount }) : undefined;
	}

	private fire(): void {
		if (!this.disposed) {
			this.emitter.fire();
		}
	}

	public dispose(): void {
		this.disposed = true;
		this.loadToken += 1;
		this.emitter.dispose();
	}
}

export function registerStorageView(listStorage: ListStorage): vscode.Disposable {
	const provider = new StorageTreeProvider(listStorage);
	const view = vscode.window.createTreeView(STORAGE_VIEW_TYPE, {
		treeDataProvider: provider,
		showCollapseAll: true,
	});
	provider.attachView(view);

	return vscode.Disposable.from(
		view,
		provider,
		view.onDidChangeVisibility(event => {
			if (event.visible) {
				provider.refreshIfStale();
			}
		}),
		vscode.commands.registerCommand('wispkit.storage.refresh', () => {
			void provider.refresh(true).catch(error => {
				console.error('[wispkit-storage] 刷新失败：', error);
				void vscode.window.showErrorMessage(t('刷新存储器失败：{error}', {
					error: error instanceof Error ? error.message : String(error),
				}));
			});
		}),
	);
}
