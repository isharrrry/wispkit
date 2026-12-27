import { describe, expect, it } from 'vitest';
import { describeExecutable, describeShellLink } from '../../../../src/ui/binary-view/describe.js';
import type { LnkDetails } from '../../../../src/application/shell-link/index.js';
import type { PeDetails } from '../../../../src/application/executable/index.js';

function baseLink(overrides: Partial<LnkDetails> = {}): LnkDetails {
	return {
		header: {
			headerSize: 76,
			flags: { hasLinkTargetIDList: false, hasLinkInfo: true, hasName: false, hasRelativePath: false, hasWorkingDir: true, hasArguments: false, hasIconLocation: false, isUnicode: true, runAsUser: false, forceNoLinkInfo: false, raw: 0x12 },
			fileAttributes: 0x20,
			fileSize: 0,
			iconIndex: 0,
			showCommand: 1,
			showCommandName: 'normal',
		},
		targetPath: 'D:\\work\\docs',
		workingDirectory: 'D:\\work',
		targetLooksLikeFolder: true,
		ignoredBlocks: [],
		...overrides,
	};
}

function basePe(overrides: Partial<PeDetails> = {}): PeDetails {
	return {
		format: 'PE32+', machine: 'x64', machineRaw: 0x8664, subsystem: 'GUI', subsystemRaw: 2,
		characteristics: ['可执行映像'], dllCharacteristics: ['ASLR'], isDll: false,
		entryPointRva: 0x1000, imageBase: '0x140000000', sizeOfImage: 0x20000,
		timestamp: 1700000000, checksum: 0, sections: [], isManaged: false, size: 1024, notes: [],
		...overrides,
	};
}

describe('ui/binary-view：describeShellLink', () => {
	it('目标存在时给出「存在（文件夹）」', () => {
		const described = describeShellLink(baseLink(), { exists: true, isDirectory: true }, { allowEdit: false, platform: 'win32' });
		expect(described.sections[0]!.rows.find(row => row.label === '目标状态')?.value).toBe('存在（文件夹）');
	});

	it('没有探测结果时不假装知道', () => {
		const described = describeShellLink(baseLink(), undefined, { allowEdit: false, platform: 'win32' });
		expect(described.sections[0]!.rows.find(row => row.label === '目标状态')?.value).toBe('未探测');
	});

	it('allowEdit 且 Windows 才给编辑表单', () => {
		expect(describeShellLink(baseLink(), undefined, { allowEdit: true, platform: 'win32' }).form).toBeTruthy();
		expect(describeShellLink(baseLink(), undefined, { allowEdit: false, platform: 'win32' }).form).toBeUndefined();
		expect(describeShellLink(baseLink(), undefined, { allowEdit: true, platform: 'linux' }).form).toBeUndefined();
	});

	it('只有环境变量目标 / 完全没有目标时给出提示', () => {
		const envOnly = describeShellLink(baseLink({ targetPath: undefined, environmentTarget: '%SystemRoot%\\notepad.exe', targetLooksLikeFolder: false }), undefined, { allowEdit: false, platform: 'win32' });
		expect(envOnly.notices.some(note => note.includes('环境变量'))).toBe(true);

		const none = describeShellLink(baseLink({ targetPath: undefined, environmentTarget: undefined }), undefined, { allowEdit: false, platform: 'win32' });
		expect(none.notices.some(note => note.includes('没有可读的目标路径'))).toBe(true);
	});
});

describe('ui/binary-view：describeExecutable', () => {
	it('基本信息与节表都成行', () => {
		const described = describeExecutable(basePe({
			sections: [{ name: '.text', virtualSize: 0x1000, virtualAddress: 0x1000, rawSize: 0x200, rawPointer: 0x200, characteristics: ['可执行', '可读'] }],
		}));
		const rows = described.sections.find(section => section.title === '节表')?.rows ?? [];
		expect(rows[0]!.label).toBe('.text');
		expect(rows[0]!.value).toMatch(/RVA 0x1000/);
		expect(rows[0]!.hint).toBe('可执行、可读');
	});

	it('没有节时给出空态行', () => {
		const rows = describeExecutable(basePe()).sections.find(section => section.title === '节表')?.rows ?? [];
		expect(rows).toHaveLength(1);
		expect(rows[0]!.label).toBe('（无）');
	});

	it('缺字段用破折号占位，notes 原样带到提示里', () => {
		const described = describeExecutable(basePe({ version: { fileVersion: '1.0' }, notes: ['版本资源解析失败'] }));
		const rows = described.sections.find(section => section.title === '版本资源')?.rows ?? [];
		expect(rows.find(row => row.label === '公司')?.value).toBe('—');
		expect(described.notices).toEqual(['版本资源解析失败']);
	});
});
