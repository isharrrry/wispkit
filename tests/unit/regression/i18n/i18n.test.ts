import * as assert from 'assert';
import { I18N_META_ID, i18nMetaTag, webviewI18nPayload } from '../../../../src/ui/webview/i18n.js';
import {
	DEFAULT_LOCALE,
	MESSAGES,
	SUPPORTED_LOCALES,
	currentLocale,
	interpolate,
	resolveLocale,
	setLocale,
	t,
	translate,
} from '../../../../src/application/shared/i18n/index.js';

describe('i18n', () => {
	describe('resolveLocale', () => {
		it('简体中文的几种写法都归一成 zh-cn', () => {
			for (const language of ['zh-cn', 'zh-CN', 'zh-hans', 'zh-hans-cn', 'zh', 'ZH_CN']) {
				assert.strictEqual(resolveLocale(language), 'zh-cn', `${language} 应识别为简体中文`);
			}
		});

		it('西语的地区变体都归到 es', () => {
			for (const language of ['es', 'es-ES', 'es-419', 'es-MX']) {
				assert.strictEqual(resolveLocale(language), 'es', `${language} 应识别为西语`);
			}
		});

		it('英文与空值', () => {
			assert.strictEqual(resolveLocale('en'), 'en');
			assert.strictEqual(resolveLocale('en-US'), 'en');
			assert.strictEqual(resolveLocale(''), DEFAULT_LOCALE);
			assert.strictEqual(resolveLocale(undefined), DEFAULT_LOCALE);
			assert.strictEqual(resolveLocale(null), DEFAULT_LOCALE);
		});

		it('没有词表的语言回退英文（繁体不在支持范围内）', () => {
			for (const language of ['zh-tw', 'zh-hant', 'ja', 'de', 'fr-FR', 'pt-BR']) {
				assert.strictEqual(resolveLocale(language), 'en', `${language} 应回退英文`);
			}
		});

		it('回退语言必须是受支持的', () => {
			assert.ok(SUPPORTED_LOCALES.includes(DEFAULT_LOCALE));
		});
	});

	describe('translate', () => {
		it('中文环境的词条 key 就是原文，直接回显', () => {
			assert.strictEqual(translate('zh-cn', '剪切'), '剪切');
			assert.strictEqual(translate('zh-cn', '扩展提供'), '扩展提供');
		});

		it('英文与西语给出对应译文', () => {
			assert.strictEqual(translate('en', '剪切'), 'Cut');
			assert.strictEqual(translate('es', '剪切'), 'Cortar');
		});

		it('缺译时返回原文，不给空串也不给 undefined', () => {
			assert.strictEqual(translate('en', '这条词条还没有翻译'), '这条词条还没有翻译');
			assert.strictEqual(translate('es', ''), '');
		});

		it('插值替换命名占位符，未提供的占位符原样保留', () => {
			assert.strictEqual(interpolate('已选中 {count} 个条目', { count: 3 }), '已选中 3 个条目');
			assert.strictEqual(interpolate('{a}/{b}', { a: 'x' }), 'x/{b}');
			assert.strictEqual(interpolate('没有占位符', { a: 'x' }), '没有占位符');
		});
	});

	describe('当前语言', () => {
		const original = currentLocale();

		afterEach(() => {
			setLocale(original);
		});

		it('setLocale 接受任意语言标记并归一', () => {
			assert.strictEqual(setLocale('ZH-CN'), 'zh-cn');
			assert.strictEqual(currentLocale(), 'zh-cn');
			assert.strictEqual(t('剪切'), '剪切');

			assert.strictEqual(setLocale('es-419'), 'es');
			assert.strictEqual(t('剪切'), 'Cortar');

			assert.strictEqual(setLocale('ja'), 'en');
			assert.strictEqual(t('剪切'), 'Cut');
		});

		it('默认语言是英文', () => {
			assert.strictEqual(DEFAULT_LOCALE, 'en');
		});
	});

	describe('词表完整性', () => {
		it('英文与西语的 key 集合完全一致（少一条就会有界面落到原文）', () => {
			const enKeys = Object.keys(MESSAGES.en).sort();
			const esKeys = Object.keys(MESSAGES.es).sort();
			assert.deepStrictEqual(esKeys, enKeys, '西语词表与英文词表的 key 必须一一对应');
		});

		it('每个词条的译文都非空，占位符与原文完全一致', () => {
			for (const locale of ['en', 'es'] as const) {
				for (const [key, value] of Object.entries(MESSAGES[locale])) {
					assert.ok(value.trim().length > 0, `${locale}: 「${key}」译文为空`);
					// 原文与译文里的 `{名字}` 必须一一对应：漏一个参数会让界面上少一段信息，
					// 多一个则永远替换不成、直接露出一串花括号
					const keySlots = [...key.matchAll(/\{(\w+)\}/g)].map(match => match[1]).sort();
					const valueSlots = [...value.matchAll(/\{(\w+)\}/g)].map(match => match[1]).sort();
					assert.deepStrictEqual(valueSlots, keySlots, `${locale}: 「${key}」的占位符与原文不一致：${value}`);
				}
			}
		});

		it('中文表为空是刻意的 —— key 即简体中文原文', () => {
			assert.deepStrictEqual(Object.keys(MESSAGES['zh-cn']), []);
		});
	});
});

describe('webview 注入', () => {
	const original = currentLocale();

	afterEach(() => {
		setLocale(original);
	});

	it('注入标签带当前语言与该语言的词表，且能被 JSON 解析回来', () => {
		setLocale('es');
		const tag = i18nMetaTag();
		assert.ok(tag.includes(`id="${I18N_META_ID}"`), 'meta 的 id 必须与前端读取的一致');

		const raw = /data-wispkit="([^"]*)"/.exec(tag)?.[1] ?? '';
		const payload = JSON.parse(
			raw.replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&'),
		);
		assert.strictEqual(payload.locale, 'es');
		assert.strictEqual(payload.messages['剪切'], 'Cortar');
	});

	it('中文环境的词表是空的（前端查不到就回显 key，也就是原文）', () => {
		setLocale('zh-cn');
		assert.deepStrictEqual(webviewI18nPayload().messages, {});
		assert.strictEqual(webviewI18nPayload().locale, 'zh-cn');
	});
});
