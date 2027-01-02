import { installLinkRouter } from './shared/links.js';

/**
 * HTML 视图的链接路由入口。
 *
 * HTML 页面的内容与脚本都是原样的，所以这里只做一件事：在 document 上装一个
 * 冒泡阶段的点击监听，把链接的原始 href 交给扩展。页面自己的脚本先跑，调用过
 * `preventDefault()` 的链接不会被抢。
 *
 * 独立端（含 Android WebView）的宿主会为文件 / 外链返回 `{ navigate }`；
 * postMessage 是 Promise 时跟随它导航，同时把当前页的 `lang` / `theme` 补进
 * 同源的 `/view?...` URL，避免跳一次链接就丢语言或明暗。VS Code / DSH 的
 * postMessage 不返回这样的 Promise，行为不变。
 */

let hostApi = null;
try {
	hostApi = typeof acquireVsCodeApi === 'function' ? acquireVsCodeApi() : null;
} catch {
	hostApi = null;
}

function followLinkNavigation(raw) {
	if (typeof raw !== 'string' || !raw) {
		return;
	}
	let target = raw;
	try {
		const next = new URL(raw, window.location.href);
		if (next.origin === window.location.origin) {
			const current = new URLSearchParams(window.location.search);
			const lang = current.get('lang');
			if (lang && !next.searchParams.get('lang')) {
				next.searchParams.set('lang', lang);
			}
			// Android 壳可能给页面带 android=1；跳转后保留它。
			const android = current.get('android');
			if (android && !next.searchParams.get('android')) {
				next.searchParams.set('android', android);
			}
			const root = document.documentElement;
			const markdownMode = root?.dataset?.wispkitTheme;
			const pageTheme = root?.dataset?.theme;
			if (markdownMode === 'light' || markdownMode === 'dark') {
				next.searchParams.set('theme', markdownMode);
			} else if (pageTheme === 'light' || pageTheme === 'dark') {
				next.searchParams.set('theme', pageTheme);
			} else if (markdownMode === 'auto' || pageTheme === 'auto') {
				next.searchParams.delete('theme');
			} else if (!next.searchParams.get('theme')) {
				const theme = current.get('theme');
				if (theme) next.searchParams.set('theme', theme);
			}
			target = next.pathname + next.search + next.hash;
		}
	} catch {
		// 非法 URL：保持原值交给浏览器
	}
	window.location.href = target;
}

// 没有宿主 API（例如单测 / 直接在浏览器里打开）时不要拦截：否则点了什么都不会发生。
if (hostApi) {
	installLinkRouter({
		routeAll: Boolean(typeof window !== 'undefined' && window.__wispkitRouteAllLinks),
		onOpenLink: href => {
			const maybe = hostApi.postMessage({ type: 'wispkit.openLink', href });
			if (maybe && typeof maybe.then === 'function') {
				maybe.then(reply => {
					if (reply && typeof reply.navigate === 'string' && reply.navigate) {
						followLinkNavigation(reply.navigate);
					}
				}).catch(() => {});
			}
		},
	});
}
