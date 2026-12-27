import { describe, expect, it } from 'vitest';
import { createPosixPathOps } from '../../../../src/application/shared/path-ops.js';
import {
	PlanToolInvocations,
	ReadSubtreeLevel,
	SubtreeError,
	buildSubtreeRows,
	isInsideSubtree,
	parseToolConfig,
} from '../../../../src/application/subtree/index.js';
import type { SubtreeFileSystem, SubtreeFileStat } from '../../../../src/application/subtree/index.js';

const pathOps = createPosixPathOps();

function fakeFs(overrides: Partial<SubtreeFileSystem> = {}): SubtreeFileSystem {
	const stat = (path: string): Promise<SubtreeFileStat | undefined> => Promise.resolve(
		path.includes('missing') ? undefined : { size: path.endsWith('sub') ? 0 : 10, mtime: 1, ctime: 1, isDirectory: path.endsWith('sub') },
	);
	return {
		readDirectory: async () => [
			{ name: 'a.txt', isDirectory: false },
			{ name: 'sub', isDirectory: true },
		],
		stat,
		isDirectory: async path => (path.endsWith('sub')),
		workspaceFolderFor: async () => '/ws',
		copy: async () => undefined,
		delete: async () => undefined,
		rename: async () => undefined,
		createDirectory: async () => undefined,
		writeFile: async () => undefined,
		...overrides,
	};
}

describe('subtree 用例：路径守卫与行构建', () => {
	it('isInsideSubtree 挡下 ../ 逃逸与绝对路径', () => {
		expect(isInsideSubtree('/demo', '/demo', pathOps)).toBe(true);
		expect(isInsideSubtree('/demo', '/demo/a.txt', pathOps)).toBe(true);
		expect(isInsideSubtree('/demo', '/other/a.txt', pathOps)).toBe(false);
	});

	it('buildSubtreeRows 排序并格式化单元格', () => {
		const rows = buildSubtreeRows(
			[
				{ name: 'a.txt', path: '/demo/a.txt', isDirectory: false, size: 1536, mtime: 0, ctime: 0, atime: 0, mode: 0 },
				{ name: 'sub', path: '/demo/sub', isDirectory: true, size: 0, mtime: 0, ctime: 0, atime: 0, mode: 0 },
			],
			['name', 'size'],
			'tester',
			{ key: 'name', direction: 'asc' },
			pathOps,
		);
		expect(rows[0]!.name).toBe('sub');
		expect(rows[1]!.cells.size).toBe('1.5 KB');
	});
});

describe('subtree 用例：ReadSubtreeLevel', () => {
	it('读一层目录并逐条 stat、排序、格式化', async () => {
		const read = new ReadSubtreeLevel(fakeFs(), pathOps);
		const result = await read.execute('/demo', ['name', 'size'], 'tester');
		expect(result.error).toBeUndefined();
		expect(result.entries.map(e => e.name)).toEqual(['a.txt', 'sub']);
		expect(result.rows[0]!.name).toBe('sub');
	});

	it('读盘失败时返回可见错误而不是抛异常', async () => {
		const read = new ReadSubtreeLevel(fakeFs({ readDirectory: async () => { throw new Error('EACCES'); } }), pathOps);
		const result = await read.execute('/demo', ['name'], 'tester');
		expect(result.error).toMatch(/EACCES/);
		expect(result.rows).toEqual([]);
	});
});

describe('subtree 用例：PlanToolInvocations', () => {
	it('按目标展开工具变量与工作目录', async () => {
		const plan = new PlanToolInvocations(fakeFs(), pathOps);
		const tool = parseToolConfig({ label: 'copy', command: 'cp', args: ['${file}'] })!;
		const resolved = await plan.execute(tool, ['/demo/a.txt']);
		expect(resolved[0]!.invocation.args).toEqual(['/demo/a.txt']);
		expect(resolved[0]!.cwd).toBe('/demo');
	});

	it('目标条目不存在时抛 SubtreeError', async () => {
		const plan = new PlanToolInvocations(fakeFs(), pathOps);
		const tool = parseToolConfig({ label: 'x', command: 'y' })!;
		await expect(plan.execute(tool, ['/demo/missing.txt'])).rejects.toBeInstanceOf(SubtreeError);
	});
});
