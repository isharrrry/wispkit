import { describe, expect, it } from 'vitest';
import {
	decodeBase64,
	decodeLatin1,
	decodeUtf16Le,
	encodeBase64,
	encodeUtf16Le,
	encodeUtf16LeBase64,
	encodeUtf8,
} from '../../../../src/application/shared/bytes.js';

function bytesOf(values: readonly number[]): Uint8Array {
	return Uint8Array.from(values);
}

describe('application/shared/bytes：UTF-16LE 与 UTF-8', () => {
	it('encodeUtf16Le 按小端写出每个 UTF-16 码位（含中文与代理对）', () => {
		expect(Array.from(encodeUtf16Le('A中'))).toEqual([0x41, 0x00, 0x2d, 0x4e]);
		const samples = ['', 'hello', 'Set-Location -LiteralPath \'D:\\工作 目录\'', 'emoji 😀 end'];
		for (const sample of samples) {
			expect(Array.from(encodeUtf16Le(sample))).toEqual(Array.from(Buffer.from(sample, 'utf16le')));
		}
	});

	it('decodeUtf16Le 往返并可解出代理对', () => {
		const samples = ['', 'A中', '路径 D:\\项目\\a.txt', '😀 代理对'];
		for (const sample of samples) {
			expect(decodeUtf16Le(encodeUtf16Le(sample))).toBe(sample);
		}
		expect(decodeUtf16Le(bytesOf([0x41, 0x00, 0x2d, 0x4e]))).toBe('A中');
	});

	it('decodeUtf16Le 忽略末尾落单的奇数字节', () => {
		expect(decodeUtf16Le(bytesOf([0x41, 0x00, 0x42]))).toBe('A');
		expect(decodeUtf16Le(bytesOf([0x42]))).toBe('');
		expect(decodeUtf16Le(bytesOf([]))).toBe('');
	});

	it('encodeUtf16LeBase64 生成 PowerShell -EncodedCommand 需要的 UTF-16LE Base64', () => {
		expect(encodeUtf16LeBase64('hi')).toBe('aABpAA==');
		const script = "Set-Location -LiteralPath 'D:\\工作 目录'";
		expect(encodeUtf16LeBase64(script)).toBe(Buffer.from(script, 'utf16le').toString('base64'));
	});

	it('encodeUtf8 输出标准 UTF-8 字节', () => {
		expect(Array.from(encodeUtf8('A中'))).toEqual([0x41, 0xe4, 0xb8, 0xad]);
		expect(Array.from(encodeUtf8(''))).toEqual([]);
	});
});

describe('application/shared/bytes：Latin-1', () => {
	it('decodeLatin1 每字节映射一个码位，与 Buffer latin1 一致', () => {
		const bytes = bytesOf([0x00, 0x41, 0x7f, 0x80, 0xe9, 0xff]);
		expect(decodeLatin1(bytes)).toBe(Buffer.from(bytes).toString('latin1'));
		expect(decodeLatin1(bytesOf([]))).toBe('');
	});
});

describe('application/shared/bytes：Base64', () => {
	it('encodeBase64 与 RFC 4648 向量一致', () => {
		const vectors: ReadonlyArray<readonly [string, string]> = [
			['', ''],
			['f', 'Zg=='],
			['fo', 'Zm8='],
			['foo', 'Zm9v'],
			['foob', 'Zm9vYg=='],
			['fooba', 'Zm9vYmE='],
			['foobar', 'Zm9vYmFy'],
		];
		for (const [text, encoded] of vectors) {
			expect(encodeBase64(encodeUtf8(text))).toBe(encoded);
			expect(new TextDecoder().decode(decodeBase64(encoded))).toBe(text);
		}
	});

	it('0..255 全字节往返且与 Node Buffer 输出一致', () => {
		const all = Uint8Array.from({ length: 256 }, (_, index) => index);
		expect(encodeBase64(all)).toBe(Buffer.from(all).toString('base64'));
		expect(Array.from(decodeBase64(encodeBase64(all)))).toEqual(Array.from(all));
		expect(encodeBase64(bytesOf([0xfb, 0xff]))).toBe('+/8=');
	});

	it('decodeBase64 宽容空白、缺省补齐与 URL-safe 字符', () => {
		expect(new TextDecoder().decode(decodeBase64(' Zm9v\n'))).toBe('foo');
		expect(new TextDecoder().decode(decodeBase64('Zm9vYg'))).toBe('foob');
		expect(Array.from(decodeBase64('-_8='))).toEqual([0xfb, 0xff]);
		expect(Array.from(decodeBase64(''))).toEqual([]);
		expect(Array.from(decodeBase64('===='))).toEqual([]);
	});
});
