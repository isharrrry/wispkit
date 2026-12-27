import * as assert from 'assert';
import * as fs from 'fs';
import * as path from 'path';
import { MESSAGES } from '../../../../src/application/shared/i18n/index.js';
import { projectRoot, readJson } from '../../../helpers/manifest.js';

/** 递归收集源码文件（排除编译产物与测试自身）。 */
function sourceFiles(dir: string, extensions: readonly string[], out: string[] = []): string[] {
	for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
		if (entry.name === 'node_modules' || entry.name === 'dist' || entry.name === 'test' || entry.name === 'out') {
			continue;
		}
		const full = path.join(dir, entry.name);
		if (entry.isDirectory()) {
			sourceFiles(full, extensions, out);
		} else if (extensions.includes(path.extname(entry.name))) {
			out.push(full);
		}
	}
	return out;
}

/**
 * 把源码里的字符串字面量还原成运行时值。
 *
 * 必须**单次从左到右**扫：先还原 `\\` 再还原 `\t` 会把路径 `Wispkit\\tools` 里的
 * `\t` 当成制表符，key 就对不上了。
 */
function unescapeLiteral(raw: string): string {
	const table: Record<string, string> = { '\\': '\\', "'": "'", '"': '"', n: '\n', t: '\t', r: '\r' };
	return raw.replace(/\\(.)/g, (_match, ch: string) => table[ch] ?? ch);
}

/**
 * 防回归：`t('…')` 用到的每条 key 都必须在词表里。
 *
 * 这一条比「代码能编译」更重要 —— 漏一条不会报错，只会在界面上**原样显示中文**，
 * 而非中文用户看到的还是中文。新增功能时最容易漏的就是这里。
 */
describe('多语言覆盖', () => {
	it('源码里用到的每条 t() key 都在词表里', () => {
		const root = projectRoot();
		const files = [
			...sourceFiles(path.join(root, 'src'), ['.ts']),
			...sourceFiles(path.join(root, 'media'), ['.js']),
		];

		const used = new Map<string, string>();
		for (const file of files) {
			const text = fs.readFileSync(file, 'utf8');
			for (const match of text.matchAll(/\bt\(\s*'((?:[^'\\\r\n]|\\.)*)'/g)) {
				const key = unescapeLiteral(match[1]!);
				if (!used.has(key)) {
					used.set(key, path.relative(root, file));
				}
			}
		}

		assert.ok(used.size > 100, `扫描到的 t() 词条太少（${used.size}），扫描逻辑可能坏了`);

		const missing: string[] = [];
		for (const [key, file] of used) {
			const hasEn = typeof MESSAGES.en[key] === 'string' && MESSAGES.en[key].trim().length > 0;
			const hasEs = typeof MESSAGES.es[key] === 'string' && MESSAGES.es[key].trim().length > 0;
			if (!hasEn || !hasEs) {
				missing.push(`${key}（${file}）`);
			}
		}

		assert.deepStrictEqual(missing, [], `以下词条缺英文或西语译文：\n${missing.join('\n')}`);
	});

	it('package.nls 各语言的 key 与英文主版完全一致', () => {
		const base = Object.keys(readJson('package.nls.json')).sort();
		for (const locale of ['zh-cn', 'es']) {
			const keys = Object.keys(readJson(`package.nls.${locale}.json`)).sort();
			assert.deepStrictEqual(keys, base, `package.nls.${locale}.json 的 key 与 package.nls.json 不一致`);
		}
	});

	it('package.nls 各语言的文案都非空', () => {
		for (const locale of ['package.nls.json', 'package.nls.zh-cn.json', 'package.nls.es.json']) {
			for (const [key, value] of Object.entries(readJson(locale) as Record<string, unknown>)) {
				assert.strictEqual(typeof value, 'string', `${locale} 的 ${key} 不是字符串`);
				assert.ok(String(value).trim().length > 0, `${locale} 的 ${key} 是空文案`);
			}
		}
	});
});
