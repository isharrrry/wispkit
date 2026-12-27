import type * as vscode from 'vscode';
import { VideoEditorProvider } from '../../adapters/inbound/vscode/video/video-editor-provider.js';

/**
 * 视频域装配：注册只读视频编辑器（无宿主配置）。
 * 旧 `src/videoProvider.ts` 经此工厂委托新实现。
 */
export function createVideoDomain(context: vscode.ExtensionContext): vscode.Disposable {
	return VideoEditorProvider.register(context);
}
