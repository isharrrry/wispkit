import * as vscode from 'vscode';
import {
	registerResourceTree as registerResourceTreeInbound,
	type ResourceTreeProviderDeps,
	type ResourceTreeStorage,
} from '../../adapters/inbound/vscode/resource-tree/provider.js';
import * as storageAdapter from '../../adapters/outbound/vscode/resource-tree-storage.js';
import { configureNodeResourceTreeRuntime } from '../../adapters/outbound/system/resource-tree-node-runtime.js';
import { launchSystemTerminal } from '../../adapters/outbound/system/system-terminal-launcher.js';
import { openPathWithSystem } from '../../adapters/outbound/system/system-open.js';
import { buildSubtreeDomain } from './subtree.js';
import { buildCompareDomain } from './compare.js';

export { RESOURCE_TREE_VIEW_TYPE } from '../../adapters/inbound/vscode/resource-tree/provider.js';

/**
 * resourceTree 域的组合根：绑定 Node 运行时（PathOps / id / 临时名），把出站适配器
 * 装配成入站 provider 的依赖对象。`openSubtree` / `openCompare` 复用子树 / 对比两个
 * 域组合根装配的新入站面板。
 */
export function registerResourceTree(context: vscode.ExtensionContext): vscode.Disposable {
	configureNodeResourceTreeRuntime(process.platform);

	const subtreeDomain = buildSubtreeDomain();
	const compareDomain = buildCompareDomain();

	const storage: ResourceTreeStorage = {
		workspaceFolderLikes: () => storageAdapter.workspaceFolderLikes(),
		currentStorageResolution: () => storageAdapter.currentStorageResolution(),
		currentStorageUri: () => storageAdapter.currentStorageUri(),
		storageDescription: uri => storageAdapter.storageDescription(uri),
		readStore: uri => storageAdapter.readStore(uri),
		writeStore: (uri, store) => storageAdapter.writeStore(uri, store),
		writeTextAtomically: (uri, text) => storageAdapter.writeTextAtomically(uri, text),
		isFileNotFound: error => storageAdapter.isFileNotFound(error),
		errorText: error => storageAdapter.errorText(error),
	};

	const deps: ResourceTreeProviderDeps = {
		context,
		storage,
		launchSystemTerminal: { launch: (kind, folderPath) => launchSystemTerminal(kind, folderPath) },
		openers: {
			openSubtree: async (ctx, uri) => {
				await subtreeDomain.openSubtreePanel(ctx, uri);
			},
			openCompare: async (ctx, provider) => {
				await compareDomain.openComparePanel(ctx, provider);
			},
			openInSystemExplorer: fsPath => openPathWithSystem(fsPath),
		},
	};

	return registerResourceTreeInbound(context, deps);
}
