import * as vscode from 'vscode';
import { RenderMarkdown } from '../../application/markdown/index.js';
import { VsCodeMarkdownRenderer } from '../../adapters/outbound/vscode/markdown-renderer.js';
import { MarkdownEditorProvider } from '../../adapters/inbound/vscode/markdown/markdown-editor-provider.js';
import { readMarkdownPreviewTypography, readMarkdownViewConfig } from '../../adapters/inbound/vscode/config.js';
import { runMediaAction } from '../../adapters/inbound/vscode/markdown/media-actions.js';

/**
 * Markdown 域装配：把 `RenderMarkdown` 用例接上 VS Code 渲染端口，再把宿主配置读取与
 * 媒体动作一起注入入站 provider。旧 `src/markdownProvider.ts` 经此工厂委托新实现。
 */
export function createMarkdownDomain(context: vscode.ExtensionContext): MarkdownEditorProvider {
	return new MarkdownEditorProvider(context, {
		renderMarkdown: new RenderMarkdown(
			new VsCodeMarkdownRenderer((command, ...args) => vscode.commands.executeCommand(command, ...args)),
		),
		readViewConfig: readMarkdownViewConfig,
		readTypography: readMarkdownPreviewTypography,
		runMediaAction,
	});
}
