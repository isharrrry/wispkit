import { describe, expect, it, vi } from 'vitest';

const registered = vi.hoisted(() => ({ commands: [] as string[] }));

vi.mock('vscode', () => {
	class TreeItem {
		public id: string | undefined;
		public contextValue: string | undefined;
		public description: string | undefined;
		public tooltip: string | undefined;
		public iconPath: unknown;
		public command: unknown;
		public constructor(public name: string, public collapsibleState: number) { }
	}
	class ThemeIcon {
		public constructor(public id: string, public color?: unknown) { }
	}
	class ThemeColor {
		public constructor(public id: string) { }
	}
	class EventEmitter {
		public readonly event = () => ({ dispose: () => { } });
		public fire(): void { /* noop */ }
		public dispose(): void { /* noop */ }
	}
	return {
		TreeItem,
		ThemeIcon,
		ThemeColor,
		EventEmitter,
		TreeItemCollapsibleState: { None: 0, Collapsed: 1 },
		FileType: { File: 1, Directory: 2, SymbolicLink: 64 },
		Uri: { file: (fsPath: string) => ({ fsPath, path: fsPath, scheme: 'file' }) },
		window: {
			createTreeView: () => ({ description: undefined, message: undefined, selection: [], reveal: async () => { }, dispose: () => { } }),
		},
		commands: {
			registerCommand: (name: string) => {
				registered.commands.push(name);
				return { dispose: () => { } };
			},
		},
		Disposable: { from: () => ({ dispose: () => { } }) },
		workspace: {
			workspaceFolders: [],
			asRelativePath: (uri: { fsPath: string }) => uri.fsPath,
			onDidChangeConfiguration: () => ({ dispose: () => { } }),
			onDidChangeWorkspaceFolders: () => ({ dispose: () => { } }),
			fs: { stat: async () => ({ type: 2, size: 0 }) },
		},
	};
});

import {
	registerResourceTree,
	ResourceTreeProvider,
	RESOURCE_TREE_VIEW_TYPE,
	type ResourceTreeProviderDeps,
} from '../../../../../../src/adapters/inbound/vscode/resource-tree/provider.js';
import { createStore, type ResourceFolderNode, type ResourceGroupNode } from '../../../../../../src/application/resource-tree/index.js';

function fakeDeps(): ResourceTreeProviderDeps {
	return {
		context: {} as never,
		storage: {
			workspaceFolderLikes: () => [],
			currentStorageResolution: () => ({ error: '无工作区' }),
			currentStorageUri: () => undefined,
			storageDescription: () => '',
			readStore: async () => ({ exists: false, store: createStore(), warnings: [] }),
			writeStore: async () => { /* noop */ },
			writeTextAtomically: async () => { /* noop */ },
			isFileNotFound: () => false,
			errorText: error => (error instanceof Error ? error.message : String(error)),
		},
		launchSystemTerminal: { launch: async () => ({ ok: true as const }) },
		openers: {
			openSubtree: async () => { /* noop */ },
			openCompare: async () => { /* noop */ },
			openInSystemExplorer: async () => { /* noop */ },
		},
	};
}

const group: ResourceGroupNode = { type: 'group', id: 'g1', name: '前端', children: [] };
const folder: ResourceFolderNode = { type: 'folder', id: 'f1', name: 'docs', path: '${workspaceFolder}/docs', children: [] };

describe('resource-tree 入站 provider', () => {
	it('registerResourceTree 注册全部命令并返回 disposable', async () => {
		registered.commands = [];
		const disposable = registerResourceTree({} as never, fakeDeps());
		expect(disposable).toBeDefined();
		expect(registered.commands).toHaveLength(25);
		expect(registered.commands).toContain('wispkit.resourceTree.convert');
		expect(registered.commands).toContain('wispkit.resourceTree.openTerminal');
		expect(registered.commands).toContain('wispkit.resourceTree.copyPath');
		expect(registered.commands).toContain('wispkit.resourceTree.compareBrowse');
	});

	it('viewType 与旧根保持一致', () => {
		expect(RESOURCE_TREE_VIEW_TYPE).toBe('wispkit.resourceTree');
		expect(ResourceTreeProvider.viewType).toBe('wispkit.resourceTree');
	});

	it('getChildren 返回根节点，getTreeItem 区分分组与文件夹', () => {
		const provider = new ResourceTreeProvider(fakeDeps());
		expect(provider.getChildren(undefined)).toEqual([]);

		const groupItem = provider.getTreeItem(group);
		expect(groupItem.contextValue).toBe('wispkitResourceGroup');
		expect(groupItem.collapsibleState).toBe(0);

		const folderItem = provider.getTreeItem(folder);
		expect(folderItem.contextValue).toBe('wispkitResourceFolder');
	});
});
