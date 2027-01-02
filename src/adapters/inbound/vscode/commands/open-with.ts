import * as vscode from 'vscode';
import { t } from '../../../../application/shared/i18n/index.js';
import { isImagePath, isVideoPath } from '../../../../application/shared/media/formats.js';
import { MARKDOWN_VIEW_TYPE } from '../markdown/markdown-editor-provider.js';
import { MERMAID_VIEW_TYPE } from '../mermaid/mermaid-editor-provider.js';
import { HTML_VIEW_TYPE } from '../html/html-editor-provider.js';
import { VIDEO_VIEW_TYPE } from '../video/video-editor-provider.js';
import { IMAGE_VIEW_TYPE } from '../image/image-editor-provider.js';
import { XAML_VIEW_TYPE } from '../xaml/xaml-editor-provider.js';
import { activeResource, integrationViewFor } from '../integrations.js';

/** 按扩展名把文件映射到 Wispkit 自定义编辑器视图类型；不适用时返回 undefined。 */
export function viewTypeFor(uri: vscode.Uri): string | undefined {
	const path = uri.path.toLowerCase();
	const integration = integrationViewFor(path);
	if (integration) {
		return `wispkit.${integration}`;
	}
	if (path.endsWith('.md') || path.endsWith('.markdown')) {
		return MARKDOWN_VIEW_TYPE;
	}
	if (path.endsWith('.mmd') || path.endsWith('.mermaid')) {
		return MERMAID_VIEW_TYPE;
	}
	if (path.endsWith('.html') || path.endsWith('.htm')) {
		return HTML_VIEW_TYPE;
	}
	if (isVideoPath(path)) {
		return VIDEO_VIEW_TYPE;
	}
	if (isImagePath(path)) {
		return IMAGE_VIEW_TYPE;
	}
	if (path.endsWith('.xaml')) {
		return XAML_VIEW_TYPE;
	}
	return undefined;
}

/** 「用 Wispkit 打开」命令：对活动编辑器按 `viewTypeFor` 走 `vscode.openWith`。 */
export function registerOpenWithCommand(): vscode.Disposable {
	return vscode.commands.registerCommand('wispkit.openWith', async (resource?: vscode.Uri) => {
		const uri = resource ?? activeResource();
		if (!uri) {
			return;
		}
		const viewType = viewTypeFor(uri);
		if (!viewType) {
			void vscode.window.showInformationMessage(t('Wispkit 没有适用于该文件类型的视图。'));
			return;
		}
		await vscode.commands.executeCommand('vscode.openWith', uri, viewType);
	});
}
