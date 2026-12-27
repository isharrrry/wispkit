/**
 * webview 侧的文案查表。
 *
 * 词表由宿主注入到 `<meta id="wispkit-i18n">`（见 `src/ui/webview/i18n.ts`）——
 * 前端不打包词表，也不读文件，页面一加载就拿到当前语言的那一份。
 *
 * 查不到就回退 key 本身：key 是简体中文原文，所以最差情况是"该语言的用户看到中文"，
 * 绝不会出现空白或 `undefined`。
 */

const META_ID = 'wispkit-i18n';

let locale = 'en';
let table = {};

function load() {
	const meta = typeof document === 'undefined' ? null : document.getElementById(META_ID);
	if (!meta) {
		return;
	}
	try {
		const payload = JSON.parse(meta.dataset.wispkit || 'null');
		locale = typeof payload?.locale === 'string' ? payload.locale : 'en';
		table = payload?.messages && typeof payload.messages === 'object' ? payload.messages : {};
	} catch {
		// 注入内容坏掉时按英文空表处理：界面显示中文原文，但不会崩
	}
}

load();

export function currentLocale() {
	return locale;
}

/**
 * 翻译一条文案。`{name}` 占位符用 `params` 替换，缺失的占位符原样保留
 * （留着 `{count}` 比变成 `undefined` 更容易被发现）。
 */
export function t(key, params) {
	const text = table[key] ?? key;
	if (!params) {
		return text;
	}
	return String(text).replace(/\{(\w+)\}/g, (whole, name) => (
		params[name] === undefined ? whole : String(params[name])
	));
}
