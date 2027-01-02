import { describe, expect, it } from 'vitest';
import { parseExecutable } from '../../../../src/application/executable/model/pe.js';
import { ParseExecutable } from '../../../../src/application/executable/index.js';

const PE_OFFSET = 0x40;
const OPTIONAL_OFFSET = PE_OFFSET + 24;

interface SectionSpec {
	readonly name: string;
	readonly virtualSize: number;
	readonly virtualAddress: number;
	readonly rawSize: number;
	readonly rawPointer: number;
	readonly characteristics?: number;
}

function buildPe(spec: {
	readonly plus?: boolean;
	readonly machine?: number;
	readonly sections?: readonly SectionSpec[];
	readonly subsystem?: number;
	readonly characteristics?: number;
	readonly dllCharacteristics?: number;
	readonly dataDirectories?: Readonly<Record<number, { readonly rva: number; readonly size: number }>>;
}): Buffer {
	const plus = spec.plus === true;
	const optionalLength = plus ? 0xf0 : 0xe0;
	const sections = spec.sections ?? [];
	const sectionTable = OPTIONAL_OFFSET + optionalLength;
	const buffer = Buffer.alloc(sectionTable + sections.length * 40);

	buffer.write('MZ', 0, 'ascii');
	buffer.writeUInt32LE(PE_OFFSET, 0x3c);
	buffer.writeUInt32LE(0x00004550, PE_OFFSET);
	buffer.writeUInt16LE(spec.machine ?? (plus ? 0x8664 : 0x014c), PE_OFFSET + 4);
	buffer.writeUInt16LE(sections.length, PE_OFFSET + 6);
	buffer.writeUInt32LE(0x5f000000, PE_OFFSET + 8);
	buffer.writeUInt16LE(optionalLength, PE_OFFSET + 20);
	buffer.writeUInt16LE(spec.characteristics ?? 0x0102, PE_OFFSET + 22);

	buffer.writeUInt16LE(plus ? 0x20b : 0x10b, OPTIONAL_OFFSET);
	buffer.writeUInt32LE(0x1000, OPTIONAL_OFFSET + 0x10);
	if (plus) {
		buffer.writeBigUInt64LE(0x140000000n, OPTIONAL_OFFSET + 0x18);
	} else {
		buffer.writeUInt32LE(0x400000, OPTIONAL_OFFSET + 0x1c);
	}
	buffer.writeUInt32LE(0x3000, OPTIONAL_OFFSET + 0x38);
	buffer.writeUInt32LE(0x1234, OPTIONAL_OFFSET + 0x40);
	buffer.writeUInt16LE(spec.subsystem ?? 2, OPTIONAL_OFFSET + 0x44);
	buffer.writeUInt16LE(spec.dllCharacteristics ?? 0, OPTIONAL_OFFSET + 0x46);
	buffer.writeUInt32LE(16, OPTIONAL_OFFSET + (plus ? 0x6c : 0x5c));

	const directoryOffset = OPTIONAL_OFFSET + (plus ? 0x70 : 0x60);
	for (const [index, entry] of Object.entries(spec.dataDirectories ?? {})) {
		const at = directoryOffset + Number(index) * 8;
		buffer.writeUInt32LE(entry.rva, at);
		buffer.writeUInt32LE(entry.size, at + 4);
	}

	sections.forEach((section, index) => {
		const entry = sectionTable + index * 40;
		buffer.write(section.name, entry, 'ascii');
		buffer.writeUInt32LE(section.virtualSize, entry + 8);
		buffer.writeUInt32LE(section.virtualAddress, entry + 12);
		buffer.writeUInt32LE(section.rawSize, entry + 16);
		buffer.writeUInt32LE(section.rawPointer, entry + 20);
		buffer.writeUInt32LE(section.characteristics ?? 0x60000020, entry + 36);
	});
	return buffer;
}

const TEXT_SECTION: SectionSpec = { name: '.text', virtualSize: 0x200, virtualAddress: 0x1000, rawSize: 0x200, rawPointer: 0x160 };

describe('application/executable：PE 解析', () => {
	it('最小 PE32 解析出格式、机器、子系统与节表', () => {
		const result = parseExecutable(buildPe({ sections: [TEXT_SECTION] }));
		expect(result.ok).toBe(true);
		if (!result.ok) {return;}
		expect(result.value.format).toBe('PE32');
		expect(result.value.machine).toBe('x86');
		expect(result.value.subsystem).toBe('Windows GUI');
		expect(result.value.imageBase).toBe('0x400000');
		expect(result.value.sections).toHaveLength(1);
		expect(result.value.sections[0]!.name).toBe('.text');
		expect(result.value.sections[0]!.characteristics).toEqual(['代码', '可执行', '可读']);
		expect(result.value.notes).toEqual([]);
	});

	it('PE32+ 的镜像基址按 64 位输出', () => {
		const result = parseExecutable(buildPe({ plus: true, subsystem: 3, sections: [TEXT_SECTION] }));
		expect(result.ok).toBe(true);
		if (!result.ok) {return;}
		expect(result.value.format).toBe('PE32+');
		expect(result.value.machine).toBe('x64');
		expect(result.value.imageBase).toBe('0x140000000');
		expect(result.value.subsystem).toBe('Windows CUI');
	});

	it('DLL 标记与 DllCharacteristics 被翻译', () => {
		const result = parseExecutable(buildPe({ sections: [TEXT_SECTION], characteristics: 0x2102, dllCharacteristics: 0x40 | 0x100 | 0x4000 }));
		expect(result.ok).toBe(true);
		if (!result.ok) {return;}
		expect(result.value.isDll).toBe(true);
		expect(result.value.characteristics).toContain('DLL');
		expect(result.value.dllCharacteristics).toEqual(['ASLR', 'DEP', 'CFG']);
	});

	it('COR20 数据目录非零时判定为托管程序集', () => {
		const result = parseExecutable(buildPe({ sections: [TEXT_SECTION], dataDirectories: { 14: { rva: 0x2000, size: 0x48 } } }));
		expect(result.ok).toBe(true);
		if (!result.ok) {return;}
		expect(result.value.isManaged).toBe(true);
	});

	it('结构损坏时返回 ok:false 且从不抛异常', () => {
		const notMz = Buffer.from('hello world', 'ascii');
		expect(() => parseExecutable(notMz)).not.toThrow();
		const notMzResult = parseExecutable(notMz);
		expect(notMzResult.ok).toBe(false);
		if (!notMzResult.ok) {expect(notMzResult.error).toMatch(/MZ/);}

		const empty = new Uint8Array(0);
		expect(parseExecutable(empty).ok).toBe(false);
	});

	it('ParseExecutable 用例类经公开 index 暴露且与解析函数等价', () => {
		const useCase = new ParseExecutable();
		const ok = useCase.execute(buildPe({ sections: [TEXT_SECTION] }));
		const bad = useCase.execute(new Uint8Array(0));
		expect(ok.ok).toBe(true);
		expect(bad.ok).toBe(false);
	});
});
