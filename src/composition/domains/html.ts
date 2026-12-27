import type * as vscode from 'vscode';
import { HtmlEditorProvider } from '../../adapters/inbound/vscode/html/html-editor-provider.js';

/**
 * HTML 域装配：注册 HTML 浏览编辑器（无宿主配置）。
 * 旧 `src/htmlProvider.ts` 经此工厂委托新实现。
 */
export function createHtmlDomain(context: vscode.ExtensionContext): vscode.Disposable {
	return HtmlEditorProvider.register(context);
}
