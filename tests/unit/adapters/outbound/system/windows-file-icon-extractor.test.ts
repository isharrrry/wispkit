import { describe, expect, it } from 'vitest';
import { execFile } from 'node:child_process';
import {
	buildFileIconScript,
	clearFileIconCache,
	extractFileIcons,
	iconCacheKey,
	isIconBearingFile,
	parseFileIconOutput,
	supportsFileIcons,
} from '../../../../../src/adapters/outbound/system/windows-file-icon-extractor.js';

function fakeExec(stdout: string) {
	return ((_cmd: string, _args: readonly string[], _opts: unknown, cb: (err: Error | null, out: string) => void) => {
		cb(null, stdout);
	}) as unknown as typeof execFile;
}

describe('windows-file-icon-extractor：纯脚本与解析', () => {
	it('只对 .lnk / .exe 取图标，仅 Windows 支持', () => {
		expect(isIconBearingFile('C:\\a\\b.exe')).toBe(true);
		expect(isIconBearingFile('C:\\a\\b.LNK')).toBe(true);
		expect(isIconBearingFile('C:\\a\\b.dll')).toBe(false);
		expect(supportsFileIcons('win32')).toBe(true);
		expect(supportsFileIcons('linux')).toBe(false);
	});

	it('缓存键含 mtime 与大小，路径大小写归一', () => {
		const a = iconCacheKey({ path: 'C:\\A\\b.exe', mtime: 1, size: 2 });
		expect(a).toBe(iconCacheKey({ path: 'c:\\a\\b.exe', mtime: 1, size: 2 }));
		expect(a).not.toBe(iconCacheKey({ path: 'C:\\A\\b.exe', mtime: 2, size: 2 }));
	});

	it('脚本生成：路径进单引号数组，用 ExtractAssociatedIcon 并 JSON 输出', () => {
		const script = buildFileIconScript(["C:\\it's\\a.exe"]);
		expect(script).toContain("'C:\\it''s\\a.exe'");
		expect(script).toContain('[System.Drawing.Icon]::ExtractAssociatedIcon($p)');
		expect(script).toContain('ConvertTo-Json');
	});

	it('解析：数组与单对象都接，缺字段丢弃，坏 JSON 返回空表', () => {
		const map = parseFileIconOutput(JSON.stringify({ p: 'C:\\b.exe', d: 'BBB' }));
		expect(map.get('C:\\b.exe')).toBe('data:image/png;base64,BBB');
		expect(parseFileIconOutput('not json').size).toBe(0);
		expect(parseFileIconOutput(JSON.stringify([{ p: 'C:\\a.exe' }, { d: 'BBB' }])).size).toBe(0);
	});
});

describe('windows-file-icon-extractor：extractFileIcons', () => {
	it('非 Windows 直接返回空，且不起进程', async () => {
		clearFileIconCache();
		let called = false;
		const exec = ((_c: string, _a: readonly string[], _o: unknown, cb: (e: Error | null, out: string) => void) => {
			called = true;
			cb(null, '');
		}) as unknown as typeof execFile;
		const map = await extractFileIcons([{ path: 'C:\\a.exe', mtime: 1, size: 2 }], 'linux', exec);
		expect(map.size).toBe(0);
		expect(called).toBe(false);
	});

	it('Windows 下经注入的 exec 取图标并缓存', async () => {
		clearFileIconCache();
		const exec = fakeExec(JSON.stringify([{ p: 'C:\\a.exe', d: 'AAA' }]));
		const map = await extractFileIcons([{ path: 'C:\\a.exe', mtime: 1, size: 2 }], 'win32', exec);
		expect(map.get('C:\\a.exe')).toBe('data:image/png;base64,AAA');
	});

	it('非图标类文件与空列表不触发调用', async () => {
		clearFileIconCache();
		expect((await extractFileIcons([{ path: 'C:\\a.txt', mtime: 1, size: 2 }], 'win32', fakeExec(''))).size).toBe(0);
		expect((await extractFileIcons([], 'win32', fakeExec(''))).size).toBe(0);
	});
});
