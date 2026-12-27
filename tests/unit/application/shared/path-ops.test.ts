import * as nodePath from 'node:path';
import { describe, expect, it } from 'vitest';
import { createPosixPathOps } from '../../../../src/application/shared/path-ops.js';
import {
	createPosixPathOps as createNodePosixPathOps,
	createWin32PathOps,
	defaultPathOps,
	pathOpsForPlatform,
	posixPathOps,
	win32PathOps,
} from '../../../../src/adapters/outbound/system/node-path-ops.js';

describe('application/shared/path-ops：纯 POSIX 实现', () => {
	const ops = createPosixPathOps('/workspace');

	it('sep / isAbsolute', () => {
		expect(ops.sep).toBe('/');
		expect(ops.isAbsolute('/a/b')).toBe(true);
		expect(ops.isAbsolute('a/b')).toBe(false);
		expect(ops.isAbsolute('')).toBe(false);
	});

	it('normalize 与 node:path.posix 一致', () => {
		const cases = ['', '.', './', 'a/./b', 'a//b/', '/a/../../b', 'a/../b', '/..', '../a', './a/', 'a/b/..', '/', '//'];
		for (const value of cases) {
			expect(ops.normalize(value), value).toBe(nodePath.posix.normalize(value));
		}
	});

	it('dirname / basename / extname 与 node:path.posix 一致', () => {
		const paths = ['', '/', 'foo', '/foo', 'foo/bar', 'foo/bar/', '/foo/bar/baz', 'a.b.c', '.bashrc', 'dir.d/file', 'foo.'];
		for (const value of paths) {
			expect(ops.dirname(value), `dirname ${value}`).toBe(nodePath.posix.dirname(value));
			expect(ops.basename(value), `basename ${value}`).toBe(nodePath.posix.basename(value));
			expect(ops.extname(value), `extname ${value}`).toBe(nodePath.posix.extname(value));
		}
		expect(ops.basename('foo.js', '.js')).toBe('foo');
		expect(ops.basename('.js', '.js')).toBe('.js');
	});

	it('join 与 node:path.posix 一致', () => {
		const cases: ReadonlyArray<readonly string[]> = [
			[],
			['a', 'b'],
			['a', ''],
			['/a', 'b', '..', 'c'],
			['', ''],
			['a', '../b', './c'],
		];
		for (const parts of cases) {
			expect(ops.join(...parts), JSON.stringify(parts)).toBe(nodePath.posix.join(...parts));
		}
	});

	it('resolve / relative 以注入的 cwd 为锚点，和 node:path.posix 一致', () => {
		const resolved = createPosixPathOps(nodePath.posix.resolve('/workspace'));
		const resolveCases: ReadonlyArray<readonly string[]> = [['a', 'b'], ['..', 'a'], ['/x', 'y'], ['a', '/b'], [''], ['.']];
		for (const parts of resolveCases) {
			expect(resolved.resolve(...parts), JSON.stringify(parts)).toBe(nodePath.posix.resolve('/workspace', ...parts));
		}
		expect(ops.resolve('a')).toBe('/workspace/a');
		expect(createPosixPathOps().resolve('a')).toBe('/a');
		expect(ops.relative('/a/b', '/a/c')).toBe('../c');
		expect(ops.relative('src/a', 'src/b')).toBe('../b');
		expect(ops.relative('/a', '/a')).toBe('');
		expect(ops.relative('/', '/a/b')).toBe('a/b');
	});
});

describe('adapters/outbound/system/node-path-ops：Node 注入实现', () => {
	it('win32 工厂委托 node:path.win32 的关键语义', () => {
		const ops = createWin32PathOps();
		expect(ops.sep).toBe('\\');
		expect(ops.dirname('C:\\tools\\app.exe')).toBe(nodePath.win32.dirname('C:\\tools\\app.exe'));
		expect(ops.basename('C:\\tools\\app.exe', '.exe')).toBe('app');
		expect(ops.extname('C:\\a\\b.tar.gz')).toBe('.gz');
		expect(ops.join('C:\\a', 'b', '..', 'c')).toBe(nodePath.win32.join('C:\\a', 'b', '..', 'c'));
		expect(ops.resolve('C:\\a', '..', 'b')).toBe(nodePath.win32.resolve('C:\\a', '..', 'b'));
		expect(ops.relative('C:\\a\\b', 'C:\\a\\c')).toBe(nodePath.win32.relative('C:\\a\\b', 'C:\\a\\c'));
		expect(ops.normalize('C:/a/../b')).toBe(nodePath.win32.normalize('C:/a/../b'));
		expect(ops.isAbsolute('C:\\a')).toBe(true);
		expect(ops.isAbsolute('\\a')).toBe(true);
		expect(ops.isAbsolute('a')).toBe(false);
	});

	it('posix 工厂委托 node:path.posix 的关键语义', () => {
		const ops = createNodePosixPathOps();
		expect(ops.sep).toBe('/');
		expect(ops.dirname('/a/b/c')).toBe('/a/b');
		expect(ops.basename('/a/b/c.txt', '.txt')).toBe('c');
		expect(ops.extname('/a/b/c.tar.gz')).toBe('.gz');
		expect(ops.join('/a', 'b', '..', 'c')).toBe('/a/c');
		expect(ops.resolve('/a/b', '../c')).toBe('/a/c');
		expect(ops.relative('/a/b', '/a/c')).toBe('../c');
		expect(ops.normalize('/a//b/../c')).toBe('/a/c');
		expect(ops.isAbsolute('/a')).toBe(true);
	});

	it('按平台选择默认实例', () => {
		expect(defaultPathOps).toBe(pathOpsForPlatform(process.platform));
		expect(pathOpsForPlatform('win32')).toBe(win32PathOps);
		expect(pathOpsForPlatform('linux')).toBe(posixPathOps);
		expect(pathOpsForPlatform('darwin')).toBe(posixPathOps);
	});
});
