import { describe, expect, it } from 'vitest';
import {
	computeDefaultRoots,
	desktopCandidates,
	envValue,
	recentCandidates,
	resolveCompareInput,
} from '../../../../src/application/compare/index.js';
import {
	createPosixPathOps,
	createWin32PathOps,
} from '../../../../src/adapters/outbound/system/node-path-ops.js';

const win = createWin32PathOps();
const posix = createPosixPathOps();

describe('application/compare/defaults（PathOps 注入）', () => {
	it('win32 下桌面与 Recent 按 Windows 语义拼接，且 OneDrive 重定向优先', () => {
		const oneDrive = 'C:\\Users\\tester\\OneDrive';
		const roots = computeDefaultRoots({
			platform: 'win32',
			env: { APPDATA: 'C:\\Users\\tester\\AppData\\Roaming', OneDrive: oneDrive },
			home: 'C:\\Users\\tester',
			isDirectory: candidate => candidate === `${oneDrive}\\Desktop`,
			pathOps: win,
		});
		expect(roots.left.path).toBe(`${oneDrive}\\Desktop`);
		expect(roots.left.kind).toBe('desktop');
		expect(roots.right.kind).toBe('home');
		expect(roots.right.note).toContain('最近使用');
	});

	it('posix 下没有 Recent，右侧回退主目录', () => {
		const roots = computeDefaultRoots({
			platform: 'linux',
			env: {},
			home: '/home/tester',
			isDirectory: candidate => candidate === '/home/tester/Desktop',
			pathOps: posix,
		});
		expect(roots.left.path).toBe('/home/tester/Desktop');
		expect(roots.right.path).toBe('/home/tester');
		expect(roots.right.kind).toBe('home');
	});

	it('envValue 对 Windows 环境变量名大小写不敏感', () => {
		expect(envValue({ appdata: 'C:\\AppData' }, 'APPDATA')).toBe('C:\\AppData');
		expect(envValue({ APPDATA: '  ' }, 'APPDATA')).toBeUndefined();
	});

	it('desktopCandidates / recentCandidates 依赖注入的 PathOps', () => {
		expect(desktopCandidates('win32', {}, 'C:\\Users\\u', win)).toContain('C:\\Users\\u\\Desktop');
		expect(recentCandidates('linux', {}, '/home/u', posix)).toEqual([]);
		expect(recentCandidates('win32', { APPDATA: 'C:\\Users\\u\\AppData\\Roaming' }, 'C:\\Users\\u', win))
			.toContain('C:\\Users\\u\\AppData\\Roaming\\Microsoft\\Windows\\Recent');
	});

	it('resolveCompareInput：相对路径按 base 解析（posix）', () => {
		const result = resolveCompareInput({
			input: '../docs',
			base: '/home/tester/Desktop',
			home: '/home/tester',
			env: {},
			platform: 'linux',
			pathOps: posix,
		});
		expect(result).toEqual({ path: '/home/tester/docs' });
	});

	it('resolveCompareInput：win32 下 file:// URI 转成反斜杠路径', () => {
		const result = resolveCompareInput({
			input: 'file:///C:/Users/tester/Desktop',
			base: 'C:\\',
			home: 'C:\\Users\\tester',
			env: {},
			platform: 'win32',
			pathOps: win,
		});
		expect(result).toEqual({ path: 'C:\\Users\\tester\\Desktop' });
	});

	it('resolveCompareInput：未定义环境变量返回可读错误', () => {
		const result = resolveCompareInput({
			input: '%NOPE%\\x',
			base: 'C:\\',
			home: 'C:\\Users\\tester',
			env: {},
			platform: 'win32',
			pathOps: win,
		});
		expect('error' in result).toBe(true);
		if ('error' in result) {
			expect(result.error).toContain('NOPE');
		}
	});
});
