import { describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
	stat: vi.fn(),
	readFile: vi.fn(),
}));

vi.mock('vscode', () => ({
	workspace: {
		fs: {
			stat: mocks.stat,
			readFile: mocks.readFile,
		},
	},
	Uri: {
		file: (p: string) => ({ fsPath: p, scheme: 'file', path: p.replace(/\\/g, '/') }),
	},
	FileType: { File: 1, Directory: 2, Unknown: 0 },
}));

import { createGraph3dNodeImageReader } from '../../../../../src/adapters/outbound/vscode/graph3d-node-image-reader.js';

type Uri = import('vscode').Uri;

function fakeUri(fsPath: string): Uri {
	return { fsPath, scheme: 'file', path: fsPath.replace(/\\/g, '/') } as unknown as Uri;
}

describe('createGraph3dNodeImageReader（VS Code 实现）', () => {
	it('baseDir 基于源文件目录，pathOps 为平台实现', () => {
		const reader = createGraph3dNodeImageReader(fakeUri('D:\\docs\\example.md'));
		expect(reader.baseDir.toLowerCase()).toBe('d:\\docs');
		expect(reader.pathOps.sep).toBe('\\');
	});

	it('stat 普通文件返回大小、目录返回 undefined', async () => {
		mocks.stat.mockResolvedValue({ size: 42, type: 1 });
		const reader = createGraph3dNodeImageReader(fakeUri('D:\\docs\\example.md'));
		expect(await reader.stat('D:\\img\\a.png')).toEqual({ size: 42 });

		mocks.stat.mockResolvedValue({ size: 0, type: 2 });
		expect(await reader.stat('D:\\img\\dir')).toBeUndefined();
	});

	it('read 失败返回 undefined', async () => {
		mocks.readFile.mockRejectedValue(new Error('no such file'));
		const reader = createGraph3dNodeImageReader(fakeUri('D:\\docs\\example.md'));
		expect(await reader.read('D:\\img\\a.png')).toBeUndefined();
	});
});
