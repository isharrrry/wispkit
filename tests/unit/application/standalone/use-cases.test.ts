import { describe, expect, it } from 'vitest';
import { createPosixPathOps } from '../../../../src/application/shared/path-ops.js';
import { GuardPath, PathNotAllowedError, ResolveView } from '../../../../src/application/standalone/index.js';

describe('ResolveView 用例', () => {
	const resolve = new ResolveView();

	it('目录默认 subtree', () => {
		expect(resolve.execute(undefined, '/a/b', true)).toBe('subtree');
	});

	it('--view 显式覆盖优先', () => {
		expect(resolve.execute('storage', '/a/b.md', false)).toBe('storage');
		expect(resolve.execute('graph3d', '/a/b.md', false)).toBe('graph3d');
	});

	it('非法 --view 回退扩展名路由', () => {
		expect(resolve.execute('bogus', '/a/b.md', false)).toBe('markdown');
	});

	it('文件按扩展名路由', () => {
		expect(resolve.execute(undefined, '/a/b.png', false)).toBe('image');
		expect(resolve.execute(undefined, '/a/b.mp4', false)).toBe('video');
	});
});

describe('GuardPath 用例', () => {
	const guard = new GuardPath(createPosixPathOps('/'));

	it('命中返回原路径', () => {
		expect(guard.execute('/root', '/root/a/b')).toBe('/root/a/b');
	});

	it('越界抛 PathNotAllowedError', () => {
		expect(() => guard.execute('/root', '/etc/passwd')).toThrow(PathNotAllowedError);
		expect(() => guard.execute('/root', '/root2/a')).toThrow(PathNotAllowedError);
	});

	it('.. 逃逸被拦截', () => {
		expect(() => guard.execute('/root/a', '/root/a/../../etc')).toThrow(PathNotAllowedError);
	});
});
