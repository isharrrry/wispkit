import { escapeAttribute } from '../shared/html.js';
import { MESSAGES, currentLocale, type Locale, type MessageTable } from '../../application/shared/i18n/index.js';

/** webview 页面里承载词表的 `<meta>` id，前端 `media/shared/i18n.js` 按它取表。 */
export const I18N_META_ID = 'wispkit-i18n';

export interface WebviewI18nPayload {
	readonly locale: Locale;
	readonly messages: MessageTable;
}

/** 注入给 webview 的内容：当前语言 + 该语言的词表（中文表为空，前端查不到就用 key 本身）。 */
export function webviewI18nPayload(locale: Locale = currentLocale()): WebviewI18nPayload {
	return { locale, messages: MESSAGES[locale] };
}

/**
 * 生成注入标签。所有 webview 页面共用 —— 少一个页面漏了它，那个页面的文案就会
 * 一直是中文（`t()` 查不到表时回退 key）。
 */
export function i18nMetaTag(locale: Locale = currentLocale()): string {
	const payload = webviewI18nPayload(locale);
	return `<meta id="${I18N_META_ID}" data-wispkit="${escapeAttribute(JSON.stringify(payload))}">`;
}
