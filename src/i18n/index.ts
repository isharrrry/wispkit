/**
 * 界面文案的多语言支持。
 *
 * 词条的 key 就是**简体中文原文**：迁移时不必给每条起名，中文环境直接返回 key，
 * 英文 / 西语查表。缺译时返回 key（仍然是中文原文）而不是空串 —— 宁可少一种语言，
 * 也不能让界面上出现空白或 `undefined`。
 *
 * 本模块**不 import vscode**：`explorerCommands`、`columns`、`drop` 这些纯逻辑模块
 * 要在测试里直接跑。语言由宿主在 activate 时 `setLocale()` 注入。
 */

import { EN, ES } from './messages';

export type Locale = 'en' | 'zh-cn' | 'es';

export const SUPPORTED_LOCALES: readonly Locale[] = ['en', 'zh-cn', 'es'];

/** 无匹配时的回退语言 —— 按产品约定固定为英文。 */
export const DEFAULT_LOCALE: Locale = 'en';

export interface TranslateParams {
	readonly [name: string]: string | number | null | undefined;
}

/**
 * `vscode.env.language` → 受支持的语言。
 *
 * 规则（与 `package.nls.<locale>.json` 的文件名一一对应）：
 * - `zh-cn` / `zh-hans` / `zh` → `zh-cn`（简体）
 * - `es` / `es-*` → `es`
 * - `en` / `en-*` → `en`
 * - 其它一律回退英文（含 `zh-tw` / `zh-hant`：繁体没有对应词表，
 *   给简体文案不如给英文，后者至少是准确的）
 */
export function resolveLocale(language: string | undefined | null): Locale {
	const raw = (language ?? '').trim().toLowerCase().replace(/_/g, '-');
	if (!raw) {
		return DEFAULT_LOCALE;
	}
	if (raw === 'zh' || raw === 'zh-cn' || raw === 'zh-hans' || raw.startsWith('zh-hans-') || raw.startsWith('zh-cn-')) {
		return 'zh-cn';
	}
	if (raw === 'es' || raw.startsWith('es-')) {
		return 'es';
	}
	if (raw === 'en' || raw.startsWith('en-')) {
		return 'en';
	}
	return DEFAULT_LOCALE;
}

/** 逐语言的词条表；中文表为空 —— key 本身就是中文原文。 */
export type MessageTable = Readonly<Record<string, string>>;

let activeLocale: Locale = DEFAULT_LOCALE;

/** 由宿主在 activate 时调用；测试里也用它切语言。 */
export function setLocale(locale: Locale | string | undefined): Locale {
	activeLocale = typeof locale === 'string' ? resolveLocale(locale) : DEFAULT_LOCALE;
	return activeLocale;
}

export function currentLocale(): Locale {
	return activeLocale;
}

/**
 * 用 `{name}` 占位符做插值。找不到的占位符**原样保留**（`{count}` 留在文案里
 * 比变成 `undefined` 更容易被发现）。
 */
export function interpolate(text: string, params?: TranslateParams): string {
	if (!params) {
		return text;
	}
	return text.replace(/\{(\w+)\}/g, (whole, name: string) => {
		const value = params[name];
		// null 与 undefined 都原样保留占位符：`{count}` 留在界面上比显示 "null" 更容易被发现
		return value === undefined || value === null ? whole : String(value);
	});
}

/** 中文表故意为空：key 即简体中文原文，`translate` 查不到就返回 key。 */
const ZH_CN: MessageTable = {};

export const MESSAGES: Readonly<Record<Locale, MessageTable>> = {
	en: EN,
	'es': ES,
	'zh-cn': ZH_CN,
};

export function translate(locale: Locale, key: string, params?: TranslateParams): string {
	if (!key) {
		return '';
	}
	const text = MESSAGES[locale]?.[key] ?? key;
	return interpolate(text, params);
}

/** 用当前激活语言翻译。 */
export function t(key: string, params?: TranslateParams): string {
	return translate(activeLocale, key, params);
}
