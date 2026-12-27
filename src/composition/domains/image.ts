import type * as vscode from 'vscode';
import { ImageEditorProvider } from '../../adapters/inbound/vscode/image/image-editor-provider.js';
import { readImageViewConfig } from '../../adapters/inbound/vscode/config.js';

/**
 * 图片域装配：注入宿主配置读取后注册只读图片编辑器。
 * 旧 `src/imageProvider.ts` 经此工厂委托新实现。
 */
export function createImageDomain(context: vscode.ExtensionContext): vscode.Disposable {
	return ImageEditorProvider.register(context, { readViewConfig: readImageViewConfig });
}
