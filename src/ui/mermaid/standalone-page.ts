import { escapeAttribute, escapeHtml } from '../shared/html.js';
import { currentLocale, t } from '../../application/shared/i18n/index.js';
import { i18nMetaTag } from '../webview/i18n.js';
import { renderThemeCss } from '../standalone/theme.js';

export interface StandaloneMermaidPageOptions {
	readonly title: string;
	readonly fileName: string;
	readonly filePath: string;
	readonly source: string;
	readonly csp: string;
	readonly nonce: string;
	readonly theme: 'light' | 'dark' | 'auto';
	readonly runtimeScript: string;
	readonly runtimeStyle: string;
	readonly mermaidScript: string;
	readonly view3dHref: string;
}

/**
 * Standalone `.mmd` / `.mermaid` view. The graph is rendered by the shared
 * Mermaid browser bundle and the same polished theme config as Markdown
 * fences; the page only supplies a responsive card, source toggle and 3D entry.
 */
export function renderStandaloneMermaidPage(options: StandaloneMermaidPageOptions): string {
	const title = escapeHtml(options.title);
	return `<!DOCTYPE html>
<html lang="${escapeAttribute(currentLocale())}" data-theme="${escapeAttribute(options.theme)}">
<head>
	<meta charset="UTF-8">
	<meta name="viewport" content="width=device-width, initial-scale=1.0">
	<meta http-equiv="Content-Security-Policy" content="${escapeAttribute(options.csp)}">
	<title>${title}</title>
	<link rel="icon" href="data:,">
	${i18nMetaTag()}
	<meta id="wispkit-mmd-data" data-wispkit="${escapeAttribute(JSON.stringify({
		fileName: options.fileName,
		filePath: options.filePath,
		title: options.title,
	}))}">
	<style>${renderThemeCss()}</style>
	<link rel="stylesheet" type="text/css" href="${escapeAttribute(options.runtimeStyle)}">
</head>
<body>
	<div class="wispkit-mmd-app">
		<header class="wispkit-mmd-toolbar">
			<div class="wispkit-mmd-heading">
				<span class="wispkit-mmd-mark" aria-hidden="true">◇</span>
				<span class="wispkit-mmd-file" id="wispkit-mmd-file" title="${escapeAttribute(options.filePath)}">${title}</span>
				<span class="wispkit-mmd-badge">Mermaid</span>
			</div>
			<div class="wispkit-mmd-actions">
				<a class="wispkit-mmd-btn wispkit-mmd-btn-primary" id="wispkit-mmd-3d" href="${escapeAttribute(options.view3dHref)}">${escapeHtml(t('3D 可视化浏览'))}</a>
				<button type="button" class="wispkit-mmd-btn" id="wispkit-mmd-source-toggle" aria-pressed="false">${escapeHtml(t('源码'))}</button>
				<button type="button" class="wispkit-mmd-btn" id="wispkit-mmd-refresh" title="${escapeAttribute(t('重新读取文件并渲染'))}">${escapeHtml(t('刷新'))}</button>
			</div>
		</header>
		<main class="wispkit-mmd-stage" id="wispkit-mmd-stage">
			<div class="wispkit-mmd-card" id="wispkit-mmd-card">
				<div class="wispkit-mmd-diagram mermaid" id="wispkit-mmd-diagram" role="img" aria-label="${title}"></div>
				<div class="wispkit-mmd-error" id="wispkit-mmd-error" role="alert" hidden></div>
			</div>
			<pre class="wispkit-mmd-source" id="wispkit-mmd-source" hidden tabindex="0">${escapeHtml(options.source)}</pre>
		</main>
	</div>
	<script src="${escapeAttribute(options.mermaidScript)}" nonce="${escapeAttribute(options.nonce)}" charset="UTF-8"></script>
	<script src="${escapeAttribute(options.runtimeScript)}" nonce="${escapeAttribute(options.nonce)}" charset="UTF-8"></script>
</body>
</html>`;
}
