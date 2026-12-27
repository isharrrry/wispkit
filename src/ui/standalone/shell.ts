import { escapeAttribute } from '../shared/html.js';
import { renderThemeCss } from './theme.js';

/** shell 页面的固定骨架样式。 */
const SHELL_CSS = `
:root { color-scheme: light dark; }
* { box-sizing: border-box; }
html, body { margin: 0; height: 100%; overflow: hidden; }
body {
	font-family: var(--vscode-font-family);
	font-size: var(--vscode-font-size);
	color: var(--vscode-foreground);
	background: var(--vscode-editor-background);
}
.shell { display: flex; height: 100vh; }
.sidebar {
	width: 260px; flex: 0 0 260px; overflow: auto;
	background: var(--vscode-sideBar-background);
	border-right: 1px solid var(--vscode-panel-border);
	display: flex; flex-direction: column;
}
.sidebar-header { padding: 10px 12px; font-weight: 600; border-bottom: 1px solid var(--vscode-panel-border); }
.sidebar-section { padding: 6px 0; border-bottom: 1px solid var(--vscode-panel-border); }
.sidebar-title { padding: 4px 12px; font-size: 11px; text-transform: uppercase; color: var(--vscode-descriptionForeground); }
.sidebar-item {
	display: block; width: 100%; text-align: left; padding: 4px 12px;
	background: none; border: 0; color: var(--vscode-foreground); cursor: pointer;
	font-family: inherit; font-size: inherit; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
}
.sidebar-item:hover { background: var(--vscode-list-hoverBackground); }
.sidebar-item.active { background: var(--vscode-list-activeSelectionBackground); color: var(--vscode-list-activeSelectionForeground); }
.content { flex: 1; display: flex; flex-direction: column; min-width: 0; }
.content iframe { flex: 1; border: 0; width: 100%; height: 100%; }
.banner { padding: 6px 12px; background: var(--vscode-inputValidation-errorBackground); color: var(--vscode-errorForeground); display: none; }
.banner.visible { display: block; }
.tree { font-size: 13px; }
.tree-node { padding: 2px 12px; cursor: pointer; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.tree-node:hover { background: var(--vscode-list-hoverBackground); }
.tree-node.dir::before { content: '\\1F4C1 '; }
.tree-node.file::before { content: '\\1F4C4 '; }
`;

export interface ShellOptions {
	readonly token: string;
	readonly nonce: string;
	readonly title: string;
	readonly root: string;
}

/** 生成独立 Web 的 shell 页面骨架；导航与文件树由 `media/standalone.js` 动态渲染。 */
export function renderShell(options: ShellOptions): string {
	const themeCss = renderThemeCss();
	return `<!DOCTYPE html>
<html lang="zh-cn" data-theme="auto">
<head>
	<meta charset="UTF-8">
	<meta name="viewport" content="width=device-width, initial-scale=1.0">
	<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src 'self' data:; media-src 'self'; script-src 'self' 'nonce-${options.nonce}'; style-src 'unsafe-inline'; font-src 'self' data:; connect-src 'self'; frame-src 'self';">
	<link rel="icon" href="data:,">
	<title>${escapeAttribute(options.title)}</title>
	<style>${themeCss}\n${SHELL_CSS}</style>
</head>
<body data-root="${escapeAttribute(options.root)}">
	<div class="shell">
		<nav class="sidebar" aria-label="Wispkit">
			<div class="sidebar-header">Wispkit</div>
			<div class="sidebar-section" id="sidebar-capabilities">
				<div class="sidebar-title">能力切换</div>
			</div>
			<div class="sidebar-section" id="sidebar-recent">
				<div class="sidebar-title">最近打开</div>
			</div>
			<div class="sidebar-section" id="sidebar-tree">
				<div class="sidebar-title">文件树</div>
				<div class="tree" id="tree"></div>
			</div>
		</nav>
		<main class="content">
			<div class="banner" id="banner" role="alert"></div>
			<iframe id="view" title="内容视图"></iframe>
		</main>
	</div>
	<script src="/assets/standalone.js" nonce="${options.nonce}" charset="UTF-8"></script>
</body>
</html>`;
}
