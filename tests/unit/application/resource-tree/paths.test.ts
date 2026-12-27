import { describe, expect, it } from 'vitest';
import { createPosixPathOps } from '../../../../src/application/shared/path-ops.js';
import {
	isInside,
	resolveStoredPath,
	setPathOps,
	toStoredPath,
} from '../../../../src/application/resource-tree/index.js';

describe('resourceTree/paths PathOps 注入', () => {
	it('注入纯 POSIX PathOps 后按 POSIX 语义解析与归一', () => {
		setPathOps(createPosixPathOps('/'));
		const folders = [{ name: 'root', fsPath: '/home/user' }];
		expect(toStoredPath('/home/user/src', folders)).toBe('${workspaceFolder}/src');
		expect(toStoredPath('/home/user/src/a/b.ts', folders)).toBe('${workspaceFolder}/src/a/b.ts');
		expect(resolveStoredPath('${workspaceFolder}/src', folders)).toBe('/home/user/src');
		expect(isInside('/home/user', '/home/user/a')).toBe(true);
		expect(isInside('/home/user', '/home/other')).toBe(false);
		expect(isInside('/home/user', '/home/user')).toBe(true);
	});
});
