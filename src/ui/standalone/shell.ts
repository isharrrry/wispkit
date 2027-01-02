import { escapeAttribute } from '../shared/html.js';

/**
 * 独立本地 Web（`out/wispkit.cjs web`）的工作台外壳。
 *
 * 它借鉴 Android v3 多标签壳的视觉与结构（顶栏 + 抽屉/侧栏标签 + 内置面板），
 * 但面向桌面浏览器：宽屏时侧栏常驻、支持明暗主题、能力视图、文件标签与设置。
 * 页面骨架只负责静态结构；标签、文件浏览、设置、iframe 与资源管理器由
 * `media/standalone.js` + `media/shared/resource-manager.js` 接管。
 */
export interface ShellOptions {
	readonly token: string;
	readonly nonce: string;
	readonly title: string;
	readonly root: string;
	readonly allowedRoots: readonly string[];
	readonly lang: string;
	readonly platform: string;
	readonly wispkitVersion: string;
	readonly nodeVersion: string;
	readonly theme: string;
}

export function renderShell(options: ShellOptions): string {
	const config = {
		host: 'desktop',
		root: options.root,
		allowedRoots: [...options.allowedRoots],
		lang: options.lang,
		platform: options.platform,
		version: options.wispkitVersion,
		wispkitVersion: options.wispkitVersion,
		nodeVersion: options.nodeVersion,
		theme: options.theme === 'light' || options.theme === 'dark' ? options.theme : 'auto',
	};
	const data = escapeAttribute(JSON.stringify(config).replace(/</g, '\\u003c'));
	return `<!DOCTYPE html>
<html lang="zh-cn" data-theme="auto" data-wk-host="desktop">
<head>
	<meta charset="UTF-8">
	<meta name="viewport" content="width=device-width, initial-scale=1.0, viewport-fit=cover">
	<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src 'self' data:; media-src 'self'; script-src 'self' 'nonce-${options.nonce}'; style-src 'self' 'unsafe-inline'; font-src 'self' data:; connect-src 'self'; frame-src 'self';">
	<link rel="icon" href="data:,">
	<title>${escapeAttribute(options.title)}</title>
	<link rel="stylesheet" type="text/css" href="/assets/android-shell.css">
	<link rel="stylesheet" type="text/css" href="/assets/resource-manager.css">
	<link rel="stylesheet" type="text/css" href="/assets/desktop-shell.css">
</head>
<body class="wk-host-desktop">
	<div class="wk-app wk-desktop" id="wk-app">
		<header class="wk-topbar" id="wk-topbar">
			<button type="button" class="wk-menu-toggle" id="wk-drawer-btn" aria-label="打开导航与标签" aria-controls="wk-drawer" aria-expanded="false" aria-haspopup="true">
				<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" aria-hidden="true"><path d="M4 7h16M4 12h16M4 17h16"/></svg>
			</button>
			<span class="wk-top-brand" aria-hidden="true">
				<span class="wk-logo"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="M3.5 6.5 7.8 17l4.2-8 4.2 8 4.3-10.5"/></svg></span>
				<span class="wk-brand-name">Wispkit</span>
				<span class="wk-brand-tag">Web</span>
			</span>
			<button type="button" class="wk-workspace-chip" id="wk-workspace-chip" aria-haspopup="dialog" title="工作区">
				<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 7.4A1.4 1.4 0 0 1 4.4 6h5l2 2.1h8.2A1.4 1.4 0 0 1 21 9.5v8.1A1.4 1.4 0 0 1 19.6 19H4.4A1.4 1.4 0 0 1 3 17.6Z"/></svg>
				<span class="wk-workspace-chip-name" id="wk-workspace-name">…</span>
				<span class="wk-workspace-chip-caret" aria-hidden="true">▾</span>
			</button>
			<div class="wk-current-title-wrap">
				<span class="wk-current-title" id="wk-current-title">…</span>
			</div>
			<div class="wk-top-actions">
				<button type="button" class="wk-icon-btn" id="wk-theme-btn" aria-label="切换主题" title="切换主题">
					<svg class="wk-theme-icon-sun" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2.5v2.2M12 19.3v2.2M2.5 12h2.2M19.3 12h2.2M5.3 5.3l1.6 1.6M17.1 17.1l1.6 1.6M18.7 5.3l-1.6 1.6M6.9 17.1l-1.6 1.6"/></svg>
					<svg class="wk-theme-icon-moon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 14.2A8.2 8.2 0 0 1 9.8 4a8.4 8.4 0 1 0 10.2 10.2Z"/></svg>
				</button>
				<button type="button" class="wk-icon-btn" id="wk-reload-btn" aria-label="重新加载当前标签" title="重新加载当前标签">
					<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 11a8 8 0 1 0-2.34 6.34"/><path d="M20 4v7h-7"/></svg>
				</button>
			</div>
		</header>
		<div class="wk-drawer-scrim" id="wk-drawer-scrim" hidden></div>
		<aside class="wk-drawer" id="wk-drawer" aria-label="导航与标签" aria-hidden="false">
			<div class="wk-drawer-head">
				<div class="wk-brand" aria-hidden="true">
					<span class="wk-logo"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="M3.5 6.5 7.8 17l4.2-8 4.2 8 4.3-10.5"/></svg></span>
					<span class="wk-brand-name">Wispkit</span>
				</div>
				<button type="button" class="wk-drawer-close" id="wk-drawer-close" aria-label="关闭导航">
					<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" aria-hidden="true"><path d="m6 6 12 12M18 6 6 18"/></svg>
				</button>
			</div>
			<button type="button" class="wk-drawer-ws" id="wk-drawer-ws" aria-haspopup="dialog">
				<span class="wk-drawer-ws-icon"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 7.4A1.4 1.4 0 0 1 4.4 6h5l2 2.1h8.2A1.4 1.4 0 0 1 21 9.5v8.1A1.4 1.4 0 0 1 19.6 19H4.4A1.4 1.4 0 0 1 3 17.6Z"/></svg></span>
				<span class="wk-drawer-ws-text"><span class="wk-drawer-ws-name" id="wk-drawer-ws-name">…</span><span class="wk-drawer-ws-sub" id="wk-drawer-ws-sub"></span></span>
				<span class="wk-drawer-ws-arrow" aria-hidden="true">›</span>
			</button>
			<div class="wk-drawer-scroll">
				<div class="wk-drawer-section-head"><span id="wk-drawer-sec-tabs">标签</span><span class="wk-drawer-count" id="wk-drawer-count"></span></div>
				<nav class="wk-drawer-tabs" id="wk-drawer-tabs" role="tablist" aria-label="标签列表"></nav>
				<button type="button" class="wk-drawer-new-tab" id="wk-drawer-new-tab">
					<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>
					<span id="wk-drawer-new-tab-label">打开文件</span>
				</button>
				<div class="wk-drawer-actions" id="wk-drawer-actions"></div>
				<div class="wk-drawer-views" id="wk-drawer-views"></div>
			</div>
			<div class="wk-drawer-foot" id="wk-drawer-foot"></div>
		</aside>
		<main class="wk-main" id="wk-main">
			<section class="wk-builtin" id="wk-panel-explorer" role="tabpanel" aria-label="Wispkit 资源管理器"></section>
			<section class="wk-builtin" id="wk-panel-files" role="tabpanel" aria-label="文件"></section>
			<section class="wk-builtin" id="wk-panel-settings" role="tabpanel" aria-label="设置"></section>
			<div class="wk-frames" id="wk-frames"></div>
		</main>
		<div class="wk-sheet-layer" id="wk-sheet-layer" hidden>
			<div class="wk-sheet-scrim" id="wk-sheet-scrim"></div>
			<section class="wk-sheet" role="dialog" aria-modal="true" aria-labelledby="wk-sheet-title">
				<div class="wk-sheet-head">
					<h2 class="wk-sheet-title" id="wk-sheet-title"></h2>
					<button type="button" class="wk-sheet-close" id="wk-sheet-close" aria-label="关闭">
						<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" aria-hidden="true"><path d="m6 6 12 12M18 6 6 18"/></svg>
					</button>
				</div>
				<div class="wk-sheet-body" id="wk-sheet-body"></div>
			</section>
		</div>
		<div class="wk-busy" id="wk-busy" hidden>
			<div class="wk-busy-card" role="status">
				<span class="wk-spinner" aria-hidden="true"></span>
				<span id="wk-busy-text"></span>
			</div>
		</div>
		<div class="wk-toast-layer" id="wk-toast-layer" aria-live="polite" aria-atomic="true"></div>
	</div>
	<script type="application/json" id="wk-config" data-wispkit="${data}"></script>
	<script src="/assets/resource-manager.js" nonce="${options.nonce}" charset="UTF-8"></script>
	<script src="/assets/standalone.js" nonce="${options.nonce}" charset="UTF-8"></script>
</body>
</html>`;
}
