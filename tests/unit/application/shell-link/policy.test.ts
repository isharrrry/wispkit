import { describe, expect, it } from 'vitest';
import {
	isExecutablePath,
	isShellLinkPath,
	planExecutableOpen,
	planShellLinkOpen,
} from '../../../../src/application/shell-link/index.js';

describe('application/shell-link：policy', () => {
	it('.lnk / .exe 扩展名判断大小写不敏感', () => {
		expect(isShellLinkPath('C:\\a\\b.lnk')).toBe(true);
		expect(isShellLinkPath('C:\\a\\b.LNK')).toBe(true);
		expect(isShellLinkPath('C:\\a\\b.exe')).toBe(false);
		expect(isExecutablePath('C:\\a\\b.exe')).toBe(true);
		expect(isExecutablePath('C:\\a\\b.EXE')).toBe(true);
		expect(isExecutablePath('C:\\a\\b.lnk')).toBe(false);
	});

	it('planShellLinkOpen：system 一律交给系统', () => {
		expect(planShellLinkOpen('system', 'subtree', { targetPath: undefined, targetIsFolder: false })).toEqual({ kind: 'system' });
	});

	it('planShellLinkOpen：ask 交给调用方询问', () => {
		expect(planShellLinkOpen('ask', 'subtree', { targetPath: 'D:\\x', targetIsFolder: true })).toEqual({ kind: 'ask' });
	});

	it('planShellLinkOpen：internal + 文件夹目标 + folderTarget=subtree → 进子树', () => {
		expect(planShellLinkOpen('internal', 'subtree', { targetPath: 'D:\\work\\docs', targetIsFolder: true })).toEqual({ kind: 'subtree', path: 'D:\\work\\docs' });
	});

	it('planShellLinkOpen：internal + 文件夹目标 + folderTarget=system → 交给系统', () => {
		expect(planShellLinkOpen('internal', 'system', { targetPath: 'D:\\work\\docs', targetIsFolder: true })).toEqual({ kind: 'system' });
	});

	it('planShellLinkOpen：internal + 文件目标 → 编辑器打开', () => {
		expect(planShellLinkOpen('internal', 'subtree', { targetPath: 'D:\\work\\a.txt', targetIsFolder: false })).toEqual({ kind: 'file', path: 'D:\\work\\a.txt' });
	});

	it('planShellLinkOpen：internal 但无目标路径 → unresolved，两侧空白会被去掉', () => {
		expect(planShellLinkOpen('internal', 'subtree', { targetPath: undefined, targetIsFolder: false })).toEqual({ kind: 'unresolved' });
		expect(planShellLinkOpen('internal', 'subtree', { targetPath: '   ', targetIsFolder: false })).toEqual({ kind: 'unresolved' });
		expect(planShellLinkOpen('internal', 'subtree', { targetPath: '  D:\\x  ', targetIsFolder: false })).toEqual({ kind: 'file', path: 'D:\\x' });
	});

	it('planExecutableOpen：system / viewer / ask 三分支', () => {
		expect(planExecutableOpen('system')).toEqual({ kind: 'system' });
		expect(planExecutableOpen('viewer')).toEqual({ kind: 'viewer' });
		expect(planExecutableOpen('ask')).toEqual({ kind: 'ask' });
	});
});
