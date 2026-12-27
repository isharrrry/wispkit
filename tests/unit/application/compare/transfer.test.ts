import { describe, expect, it } from 'vitest';
import {
	COMPARE_DRAG_MIME,
	SUBTREE_DRAG_MIME,
	isMoveDropRequested,
	isSameOrInside,
	readDropPaths,
	refreshDirectories,
	samePath,
} from '../../../../src/application/compare/index.js';
import {
	createPosixPathOps,
	createWin32PathOps,
} from '../../../../src/adapters/outbound/system/node-path-ops.js';

const posix = createPosixPathOps();
const win = createWin32PathOps();

describe('application/compare/transfer（PathOps 注入）', () => {
	it('isMoveDropRequested 只有「内部拖拽 + 明确移动」才为真', () => {
		expect(isMoveDropRequested({ internalDrag: true, moveRequested: true })).toBe(true);
		expect(isMoveDropRequested({ internalDrag: true, moveRequested: false })).toBe(false);
		expect(isMoveDropRequested({ ctrlKey: true })).toBe(false);
	});

	it('readDropPaths 过滤非字符串 / 空串并去重', () => {
		expect(readDropPaths(['/a', '/a', '', '  /b  ', 42, null])).toEqual(['/a', '/b']);
		expect(readDropPaths(undefined)).toEqual([]);
	});

	it('isSameOrInside 在 posix 下正确判断相等 / 子孙 / 兄弟 / 父级', () => {
		expect(isSameOrInside(posix, '/a/b', '/a/b')).toBe(true);
		expect(isSameOrInside(posix, '/a/b', '/a/b/c')).toBe(true);
		expect(isSameOrInside(posix, '/a/b', '/a/other')).toBe(false);
		expect(isSameOrInside(posix, '/a/b', '/a')).toBe(false);
	});

	it('refreshDirectories 复制只刷新目标，移动还刷新源父目录', () => {
		expect(refreshDirectories(posix, '/dst', ['/src/a.txt', '/src/b.txt'], 'copy')).toEqual(['/dst']);
		expect(refreshDirectories(posix, '/dst', ['/src/a.txt', '/src/b.txt'], 'move')).toEqual(['/dst', '/src']);
	});

	it('samePath 按大小写敏感标志比较', () => {
		expect(samePath(win, true, 'C:\\A', 'c:\\a')).toBe(true);
		expect(samePath(posix, false, '/a', '/A')).toBe(false);
	});

	it('拖拽 MIME 常量保持不变（media/compare.js 依赖）', () => {
		expect(COMPARE_DRAG_MIME).toBe('application/x-wispkit-compare');
		expect(SUBTREE_DRAG_MIME).toBe('application/x-wispkit-subtree');
	});
});
