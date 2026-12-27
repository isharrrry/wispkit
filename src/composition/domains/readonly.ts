import * as vscode from 'vscode';
import { READONLY_VIEW_TYPE, ReadTextPreview } from '../../application/readonly/index.js';
import { FsTextPrefixReader } from '../../adapters/outbound/fs/text-prefix-reader.js';
import { ReadonlyEditorProvider } from '../../adapters/inbound/vscode/readonly/readonly-editor-provider.js';

/** 装配只读编辑器：把文件系统前缀读取端口注入入站适配器并注册。 */
export function registerReadonlyEditor(context: vscode.ExtensionContext): vscode.Disposable {
	const provider = new ReadonlyEditorProvider(context, {
		readPreview: new ReadTextPreview(new FsTextPrefixReader()),
	});
	return vscode.window.registerCustomEditorProvider(
		READONLY_VIEW_TYPE,
		provider,
		{
			webviewOptions: { retainContextWhenHidden: false },
			supportsMultipleEditorsPerDocument: true,
		},
	);
}
