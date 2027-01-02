import { describe, expect, it } from 'vitest';
import { decodeAnsiBytes, parseShellLink, type LnkDetails } from '../../../../src/application/shell-link/model/lnk.js';
import { ParseShellLink } from '../../../../src/application/shell-link/index.js';
import { decodeLatin1, decodeUtf16Le } from '../../../../src/application/shared/bytes.js';

const CLSID = [0x01, 0x14, 0x02, 0x00, 0x00, 0x00, 0x00, 0x00, 0xc0, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x46];
const HEADER_SIZE = 0x4c;
const FLAG_HAS_LINK_INFO = 0x2;
const FLAG_HAS_NAME = 0x4;

function cstr(text: string, unicode: boolean): Buffer {
	return Buffer.from(`${text}\0`, unicode ? 'utf16le' : 'latin1');
}

function buildHeader(flags: number): Buffer {
	const header = Buffer.alloc(HEADER_SIZE);
	header.writeUInt32LE(HEADER_SIZE, 0);
	Buffer.from(CLSID).copy(header, 4);
	header.writeUInt32LE(flags >>> 0, 20);
	header.writeUInt32LE(0x20, 24);
	header.writeUInt32LE(1, 60);
	return header;
}

function buildVolumeId(serial: number, label: string): Buffer {
	const labelBytes = cstr(label, false);
	const out = Buffer.alloc(0x10 + labelBytes.length);
	out.writeUInt32LE(out.length, 0);
	out.writeUInt32LE(3, 4);
	out.writeUInt32LE(serial >>> 0, 8);
	out.writeUInt32LE(0x10, 12);
	labelBytes.copy(out, 0x10);
	return out;
}

function buildAnsiLinkInfo(serial: number, label: string, basePath: string, suffix: string): Buffer {
	const volume = buildVolumeId(serial, label);
	const base = cstr(basePath, false);
	const suffixBytes = cstr(suffix, false);
	const headerSize = 0x1c;
	const volumeIdOffset = headerSize;
	const localBasePathOffset = volumeIdOffset + volume.length;
	const commonPathSuffixOffset = localBasePathOffset + base.length;
	const size = commonPathSuffixOffset + suffixBytes.length;
	const head = Buffer.alloc(headerSize);
	head.writeUInt32LE(size, 0);
	head.writeUInt32LE(headerSize, 4);
	head.writeUInt32LE(1, 8);
	head.writeUInt32LE(volumeIdOffset, 12);
	head.writeUInt32LE(localBasePathOffset, 16);
	head.writeUInt32LE(0, 20);
	head.writeUInt32LE(commonPathSuffixOffset, 24);
	return Buffer.concat([head, volume, base, suffixBytes]);
}

function stringData(text: string, unicode: boolean): Buffer {
	const body = Buffer.from(text, unicode ? 'utf16le' : 'latin1');
	const head = Buffer.alloc(2);
	head.writeUInt16LE(text.length, 0);
	return Buffer.concat([head, body]);
}

function expectOk(buffer: Buffer): LnkDetails {
	const result = parseShellLink(buffer);
	if (!result.ok) {
		throw new Error(`期望解析成功，实际失败：${result.error}`);
	}
	return result.value;
}

describe('application/shell-link：.lnk 解析', () => {
	it('解析最小 ANSI LinkInfo 并还原目标路径与卷信息', () => {
		const buffer = Buffer.concat([
			buildHeader(FLAG_HAS_LINK_INFO),
			buildAnsiLinkInfo(0x1a2b3c4d, 'SYSTEM', 'C:\\temp\\', 'a.txt'),
		]);
		const details = expectOk(buffer);
		expect(details.targetPath).toBe('C:\\temp\\a.txt');
		expect(details.volumeSerialNumber).toBe('1A2B3C4D');
		expect(details.volumeLabel).toBe('SYSTEM');
		expect(details.header.headerSize).toBe(HEADER_SIZE);
		expect(details.header.showCommandName).toBe('SW_SHOWNORMAL');
	});

	it('StringData 按 Unicode 标志位读取名称', () => {
		const unicode = expectOk(Buffer.concat([
			buildHeader(FLAG_HAS_NAME | 0x80),
			stringData('快捷方式', true),
		]));
		expect(unicode.name).toBe('快捷方式');

		const ansi = expectOk(Buffer.concat([
			buildHeader(FLAG_HAS_NAME),
			stringData('plain-name', false),
		]));
		expect(ansi.name).toBe('plain-name');
	});

	it('非 Unicode 名称按系统代码页（GBK）解出中文', () => {
		const gbk = Buffer.from([0xc8, 0xed, 0xbc, 0xfe]);
		const head = Buffer.alloc(2);
		head.writeUInt16LE(gbk.length, 0);
		const details = expectOk(Buffer.concat([buildHeader(FLAG_HAS_NAME), head, gbk]));
		expect(details.name).toBe('软件');
	});

	it('结构损坏（CLSID 不符 / 空 buffer）返回 ok:false 且不抛异常', () => {
		const header = buildHeader(0);
		header[4] = 0x09;
		expect(() => parseShellLink(header)).not.toThrow();
		expect(parseShellLink(header).ok).toBe(false);
		expect(parseShellLink(new Uint8Array(0)).ok).toBe(false);
	});

	it('targetLooksLikeFolder：末尾分隔符或末段无扩展名视为文件夹', () => {
		const folder = expectOk(Buffer.concat([
			buildHeader(FLAG_HAS_LINK_INFO),
			buildAnsiLinkInfo(0, 'L', 'C:\\dir\\', ''),
		]));
		expect(folder.targetLooksLikeFolder).toBe(true);

		const file = expectOk(Buffer.concat([
			buildHeader(FLAG_HAS_LINK_INFO),
			buildAnsiLinkInfo(0, 'L', 'C:\\', 'a.txt'),
		]));
		expect(file.targetLooksLikeFolder).toBe(false);
	});
});

describe('application/shell-link：decodeAnsiBytes（Buffer → 纯字节替换等价）', () => {
	it('GBK 字节解成中文', () => {
		expect(decodeAnsiBytes(Buffer.from([0xc8, 0xed, 0xbc, 0xfe]))).toBe('软件');
	});

	it('合法 UTF-8 优先按 UTF-8 解', () => {
		expect(decodeAnsiBytes(Buffer.from('软件', 'utf8'))).toBe('软件');
	});

	it('单字节 latin1 文本回退 latin1 而不是替换符', () => {
		expect(decodeAnsiBytes(Buffer.from([0xe9]))).toBe('é');
		expect(decodeAnsiBytes(Buffer.from('café', 'latin1'))).toBe('café');
	});

	it('decodeLatin1 / decodeUtf16Le 与 Buffer 对应编码字节级一致', () => {
		const latin1 = Buffer.from('café', 'latin1');
		expect(decodeLatin1(latin1)).toBe(latin1.toString('latin1'));

		const wide = Buffer.from('A中😀', 'utf16le');
		expect(decodeUtf16Le(wide)).toBe(wide.toString('utf16le'));
	});
});

describe('application/shell-link：ParseShellLink 用例类', () => {
	it('经公开 index 暴露，且与解析函数等价', () => {
		const useCase = new ParseShellLink();
		const ok = useCase.execute(Buffer.concat([
			buildHeader(FLAG_HAS_LINK_INFO),
			buildAnsiLinkInfo(0x11223344, 'VOL', 'D:\\data\\', 'x.bin'),
		]));
		expect(ok.ok).toBe(true);
		if (ok.ok) {expect(ok.value.targetPath).toBe('D:\\data\\x.bin');}
		expect(useCase.execute(new Uint8Array(0)).ok).toBe(false);
	});
});
