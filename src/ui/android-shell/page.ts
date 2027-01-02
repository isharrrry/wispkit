import { escapeAttribute } from '../shared/html.js';

/**
 * Android 专属的 Wispkit 多标签 Web 壳（v2）。
 *
 * 这个页面由 Wispkit 的本地 HTTP 服务渲染，Android 宿主只加载 `/app`。
 * 它与桌面 standalone shell 分开：桌面入口保持原样，Android 获得
 * 「对比 / 资源管理器 / 设置 / 文件标签 / 控制台」的统一工作区和 SAF
 * 文件夹工作区能力。根目录、语言来自服务端注入；标签、工作区清单等
 * 交互状态由 `media/android-shell.js` 管理并保存在 localStorage。
 */
export interface AndroidShellOptions {
	readonly title: string;
	readonly nonce: string;
	readonly lang: string;
	readonly root: string;
	readonly allowedRoots: readonly string[];
	readonly version: string;
	readonly wispkitVersion: string;
	readonly nodeVersion: string;
	readonly platform?: string;
}

export function renderAndroidShell(options: AndroidShellOptions): string {
	const config = {
		host: 'android',
		root: options.root,
		allowedRoots: options.allowedRoots,
		lang: options.lang,
		version: options.version,
		wispkitVersion: options.wispkitVersion,
		nodeVersion: options.nodeVersion,
		platform: options.platform ?? 'linux',
	};
	const csp = [
		"default-src 'none'",
		"img-src 'self' data:",
		"style-src 'self' 'unsafe-inline'",
		`script-src 'self' 'nonce-${options.nonce}'`,
		"connect-src 'self'",
		"frame-src 'self'",
		"font-src 'self' data:",
		"base-uri 'none'",
		"form-action 'none'",
	].join('; ');

	return `<!DOCTYPE html>
<html lang="${escapeAttribute(options.lang)}">
<head>
	<meta charset="UTF-8">
	<meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, minimum-scale=1.0, user-scalable=no, viewport-fit=cover">
	<meta http-equiv="Content-Security-Policy" content="${escapeAttribute(csp)}">
	<meta name="color-scheme" content="light">
	<link rel="icon" href="data:,">
	<title>Wispkit</title>
	<link rel="stylesheet" type="text/css" href="/assets/android-shell.css">
	<link rel="stylesheet" type="text/css" href="/assets/resource-manager.css">
</head>
<body>
	<div class="wk-app" id="wk-app">
		<header class="wk-topbar" id="wk-topbar">
			<button type="button" class="wk-menu-toggle" id="wk-drawer-btn" aria-label="打开导航与标签" aria-controls="wk-drawer" aria-expanded="false" aria-haspopup="true">
				<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" aria-hidden="true"><path d="M4 7h16M4 12h16M4 17h16"/></svg>
			</button>
			<button type="button" class="wk-workspace-chip" id="wk-workspace-chip" aria-haspopup="dialog">
				<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 7.4A1.4 1.4 0 0 1 4.4 6h5l2 2.1h8.2A1.4 1.4 0 0 1 21 9.5v8.1A1.4 1.4 0 0 1 19.6 19H4.4A1.4 1.4 0 0 1 3 17.6Z"/></svg>
				<span class="wk-workspace-chip-name" id="wk-workspace-name">…</span>
				<span class="wk-workspace-chip-caret" aria-hidden="true">▾</span>
			</button>
			<div class="wk-current-title-wrap">
				<span class="wk-current-title" id="wk-current-title">…</span>
			</div>
		</header>
		<div class="wk-drawer-scrim" id="wk-drawer-scrim" hidden></div>
		<aside class="wk-drawer" id="wk-drawer" aria-label="导航与标签" aria-hidden="true">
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
				<div class="wk-drawer-section-head"><span>标签</span><span class="wk-drawer-count" id="wk-drawer-count"></span></div>
				<nav class="wk-drawer-tabs" id="wk-drawer-tabs" role="tablist" aria-label="标签列表"></nav>
				<button type="button" class="wk-drawer-new-tab" id="wk-drawer-new-tab">
					<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>
					<span>新建 / 打开</span>
				</button>
				<div class="wk-drawer-actions" id="wk-drawer-actions"></div>
			</div>
			<div class="wk-drawer-foot" id="wk-drawer-foot">Wispkit Android</div>
		</aside>
		<main class="wk-main" id="wk-main">
			<section class="wk-builtin" id="wk-panel-explorer" role="tabpanel" aria-label="Wispkit 资源管理器"></section>
			<section class="wk-builtin" id="wk-panel-files" role="tabpanel" aria-label="文件"></section>
			<section class="wk-builtin" id="wk-panel-terminal" role="tabpanel" aria-label="终端"></section>
			<section class="wk-builtin" id="wk-panel-settings" role="tabpanel" aria-label="设置"></section>
			<section class="wk-builtin" id="wk-panel-console" role="tabpanel" aria-label="日志"></section>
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
	<script type="application/json" id="wk-config" data-wispkit="${escapeAttribute(JSON.stringify(config))}"></script>
	<script src="/assets/resource-manager.js" nonce="${options.nonce}" charset="UTF-8"></script>
	<script src="/assets/android-shell.js" nonce="${options.nonce}" charset="UTF-8"></script>
</body>
</html>`;
}
