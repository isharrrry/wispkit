import * as vscode from 'vscode';
import { RenderXamlPreview } from '../../application/xaml/index.js';
import { DotnetXamlRenderer } from '../../adapters/outbound/xaml/dotnet-xaml-renderer.js';
import { XamlEditorProvider, rendererExecutable } from '../../adapters/inbound/vscode/xaml/xaml-editor-provider.js';
import { readXamlViewConfig } from '../../adapters/inbound/vscode/config.js';

/** 装配 XAML 自定义编辑器：把 .NET 渲染器出站端口与旧根配置读取注入入站适配器。 */
export function createXamlEditorProvider(context: vscode.ExtensionContext): XamlEditorProvider {
	const renderer = new DotnetXamlRenderer(rendererExecutable(context.extensionUri));
	return new XamlEditorProvider(context, {
		renderPreview: new RenderXamlPreview(renderer),
		readConfig: readXamlViewConfig,
	});
}
