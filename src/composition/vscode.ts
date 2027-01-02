import * as vscode from 'vscode';
import { setLocale } from '../application/shared/i18n/index.js';
import { createMarkdownDomain } from './domains/markdown.js';
import { MermaidEditorProvider } from '../adapters/inbound/vscode/mermaid/mermaid-editor-provider.js';
import { createXamlEditorProvider } from './domains/xaml.js';
import { createImageDomain } from './domains/image.js';
import { createVideoDomain } from './domains/video.js';
import { createHtmlDomain } from './domains/html.js';
import { registerReadonlyEditor } from './domains/readonly.js';
import { createReadonlyInterceptor } from '../adapters/inbound/vscode/readonly/intercept.js';
import { createReadOnlyMode } from '../adapters/inbound/vscode/readonly/state.js';
import { registerGraph3d } from './domains/graph3d.js';
import { registerResourceTree } from './domains/resource-tree.js';
import { buildSubtreeDomain } from './domains/subtree.js';
import { buildBinaryDomain } from './domains/binary.js';
import { readShellLinkViewConfig } from '../adapters/inbound/vscode/config.js';
import { registerStorageView } from '../adapters/inbound/vscode/storage/storage-tree-provider.js';
import { registerOpenWithCommand } from '../adapters/inbound/vscode/commands/open-with.js';
import { SHELL_LINK_VIEW_TYPE, EXECUTABLE_VIEW_TYPE } from '../adapters/inbound/vscode/binary-view/view-types.js';
import { buildContainer } from './container.js';
import { readRuntimeConfig } from './config.js';
import { registerIntegrations } from '../adapters/inbound/vscode/integrations.js';
import { openIntegration } from './integrations.js';

/**
 * VS Code 宿主的唯一组合根：按原 `src/extension.ts` 的顺序装配并注册全部能力。
 *
 * 所有具体实现来自各域工厂（`composition/domains/*`）与新入站适配器；本文件只做装配，
 * 不 import 旧根 `*Provider.ts` / `config.ts`，也不承载任何业务逻辑。
 */
export function activateVscode(context: vscode.ExtensionContext): void {
	// 界面语言必须在这里定下来：所有 `t()` 都读模块级当前语言。
	setLocale(vscode.env.language);

	const subtreeDomain = buildSubtreeDomain();
	const binaryDomain = buildBinaryDomain({
		platform: process.platform,
		settings: readShellLinkViewConfig(),
		openSubtreeFolder: async targetPath => {
			await subtreeDomain.openSubtreePanel(context, vscode.Uri.file(targetPath));
		},
	});

	const readOnlyMode = createReadOnlyMode(context);

	context.subscriptions.push(
		registerIntegrations(context, readOnlyMode, openIntegration),
		createMarkdownDomain(context).register(),
		new MermaidEditorProvider(context).register(),
		createXamlEditorProvider(context).register(),
		createImageDomain(context),
		createVideoDomain(context),
		createHtmlDomain(context),
		registerReadonlyEditor(context),
		createReadonlyInterceptor(readOnlyMode),
		subtreeDomain.registerSubtreePanel(context),
		subtreeDomain.registerWispkitView(context),
		registerGraph3d(context),
		registerResourceTree(context),
		registerStorageView(buildContainer(readRuntimeConfig(process.platform)).listStorage),
		binaryDomain.registerEditor(context, SHELL_LINK_VIEW_TYPE, 'lnk'),
		binaryDomain.registerEditor(context, EXECUTABLE_VIEW_TYPE, 'pe'),
		binaryDomain.registerCommands(context),
		registerOpenWithCommand(),
	);
}

export function deactivateVscode(): void {
	// 无需清理：所有 disposables 都挂在 context.subscriptions 上
}
