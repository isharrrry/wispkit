import { describe, expect, it } from 'vitest';
import { ReadTextPreview, decodeText, truncateLines } from '../../../../src/application/readonly/index.js';
import type { TextPrefixReader } from '../../../../src/application/readonly/index.js';

function utf16Be(text: string): Uint8Array {
	const le = Buffer.from(text, 'utf16le');
	return new Uint8Array(le.swap16());
}

describe('readonly/decodeText：BOM 与编码', () => {
	it('UTF-8 BOM', () => {
		const bytes = Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), Buffer.from('中文', 'utf8')]);
		expect(decodeText(bytes)).toBe('中文');
	});

	it('UTF-16LE BOM', () => {
		const bytes = Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from('中文', 'utf16le')]);
		expect(decodeText(bytes)).toBe('中文');
	});

	it('UTF-16BE BOM', () => {
		const bytes = Buffer.concat([Buffer.from([0xfe, 0xff]), Buffer.from(utf16Be('中文'))]);
		expect(decodeText(bytes)).toBe('中文');
	});

	it('无 BOM 按 UTF-8', () => {
		expect(decodeText(Buffer.from('plain 中文', 'utf8'))).toBe('plain 中文');
	});
});

describe('readonly/truncateLines', () => {
	it('未超上限时不截断', () => {
		expect(truncateLines('a\nb\nc', 5)).toEqual({ text: 'a\nb\nc', lines: 3, truncated: false });
	});

	it('超过行上限时只留前 N 行', () => {
		expect(truncateLines('a\nb\nc\nd', 2)).toEqual({ text: 'a\nb', lines: 2, truncated: true });
	});
});

function readerReturning(totalBytes: number, bytes: Uint8Array): TextPrefixReader {
	return { read: () => Promise.resolve({ totalBytes, bytes }) };
}

describe('ReadTextPreview 用例', () => {
	it('组合端口读取与解码，产出完整预览', async () => {
		const reader = readerReturning(5, new TextEncoder().encode('hello'));
		const preview = await new ReadTextPreview(reader).execute('/a/b.txt', 10, 100);
		expect(preview).toEqual({
			text: 'hello',
			totalBytes: 5,
			shownBytes: 5,
			shownLines: 1,
			truncated: false,
		});
	});

	it('端口只读进部分字节时标记按字节截断', async () => {
		const reader = readerReturning(1024 * 10, new TextEncoder().encode('0123456789\n'.repeat(10)));
		const preview = await new ReadTextPreview(reader).execute('/big.log', 110, 100000);
		expect(preview.totalBytes).toBe(10240);
		expect(preview.shownBytes).toBe(110);
		expect(preview.truncated).toBe(true);
	});

	it('超过行上限时按行截断且标记截断', async () => {
		const text = Array.from({ length: 500 }, (_, i) => `line ${i}`).join('\n');
		const reader = readerReturning(text.length, new TextEncoder().encode(text));
		const preview = await new ReadTextPreview(reader).execute('/lines.txt', 10 * 1024 * 1024, 50);
		expect(preview.shownLines).toBe(50);
		expect(preview.truncated).toBe(true);
		expect(preview.text.includes('line 100')).toBe(false);
	});

	it('空文件读出空文本且不截断', async () => {
		const preview = await new ReadTextPreview(readerReturning(0, new Uint8Array())).execute('/empty.txt', 65536, 800);
		expect(preview).toMatchObject({ text: '', totalBytes: 0, shownBytes: 0, shownLines: 1, truncated: false });
	});
});
