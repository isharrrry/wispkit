import { describe, expect, it, vi } from 'vitest';

const state = vi.hoisted(() => ({
	memory: new Map<string, Uint8Array>(),
	files: new Map<string, number>(),
}));

vi.mock('vscode', () => {
	const makeUri = (fsPath: string) => ({
		fsPath,
		path: fsPath.replace(/\\/g, '/'),
		scheme: 'file',
		with(change: { path?: string }) {
			return makeUri(change.path ?? fsPath);
		},
		toString() {
			return fsPath;
		},
	});
	class FileSystemError extends Error {
		public readonly code: string;
		public constructor(code: string) {
			super(code);
			this.code = code;
		}
	}
	return {
		FileType: { File: 1, Directory: 2, SymbolicLink: 64 },
		FileSystemError,
		Uri: { file: makeUri, joinPath: (base: { fsPath: string }, ...parts: string[]) => makeUri([base.fsPath, ...parts].join('/')) },
		workspace: {
			workspaceFolders: [],
			asRelativePath: (uri: { fsPath: string }) => uri.fsPath,
			getConfiguration: () => ({ get: () => '' }),
			fs: {
				stat: async (uri: { fsPath: string }) => {
					const type = state.files.get(uri.fsPath);
					if (type === undefined) {
						throw new FileSystemError('FileNotFound');
					}
					return { type, size: 0 };
				},
				readFile: async (uri: { fsPath: string }) => {
					const bytes = state.memory.get(uri.fsPath);
					if (bytes === undefined) {
						throw new FileSystemError('FileNotFound');
					}
					return bytes;
				},
				writeFile: async (uri: { fsPath: string }, data: Uint8Array) => {
					state.memory.set(uri.fsPath, data);
					state.files.set(uri.fsPath, 1);
				},
				rename: async (source: { fsPath: string }, target: { fsPath: string }) => {
					const bytes = state.memory.get(source.fsPath);
					if (bytes !== undefined) {
						state.memory.set(target.fsPath, bytes);
						state.memory.delete(source.fsPath);
						state.files.delete(source.fsPath);
						state.files.set(target.fsPath, 1);
					}
				},
				delete: async (uri: { fsPath: string }) => {
					state.memory.delete(uri.fsPath);
					state.files.delete(uri.fsPath);
				},
				createDirectory: async () => { /* noop */ },
			},
		},
	};
});

import { readStore, writeTextAtomically, isFileNotFound } from '../../../../../src/adapters/outbound/vscode/resource-tree-storage.js';

const uri = (fsPath: string) => ({ fsPath, path: fsPath.replace(/\\/g, '/'), scheme: 'file', with: (c: { path?: string }) => uri(c.path ?? fsPath), toString: () => fsPath }) as unknown as Parameters<typeof readStore>[0];

describe('resource-tree-storage 出站适配器', () => {
	it('文件不存在时 readStore 返回空树 exists=false', async () => {
		const result = await readStore(uri('/tmp/nope.json'));
		expect(result.exists).toBe(false);
		expect(result.store.roots).toHaveLength(0);
		expect(result.error).toBeUndefined();
	});

	it('路径是目录时 readStore 返回可诊断错误', async () => {
		state.files.set('/tmp/dir.json', 2);
		const result = await readStore(uri('/tmp/dir.json'));
		expect(result.exists).toBe(true);
		expect(result.error).toContain('目录');
	});

	it('合法 JSON 被解析；非法 JSON 返回 error 且保留空树', async () => {
		state.memory.set('/tmp/tree.json', new TextEncoder().encode('{"version":1,"roots":[]}'));
		state.files.set('/tmp/tree.json', 1);
		const ok = await readStore(uri('/tmp/tree.json'));
		expect(ok.error).toBeUndefined();
		expect(ok.store.roots).toHaveLength(0);

		state.memory.set('/tmp/bad.json', new TextEncoder().encode('{'));
		state.files.set('/tmp/bad.json', 1);
		const bad = await readStore(uri('/tmp/bad.json'));
		expect(bad.error).toContain('不是合法 JSON');
		expect(bad.store.roots).toHaveLength(0);
	});

	it('writeTextAtomically 写临时文件后 rename 覆盖目标', async () => {
		await writeTextAtomically(uri('/tmp/out.json'), '{"version":1,"roots":[]}\n');
		const bytes = state.memory.get('/tmp/out.json');
		expect(bytes).toBeDefined();
		expect(new TextDecoder().decode(bytes)).toBe('{"version":1,"roots":[]}\n');
	});

	it('isFileNotFound 只认 FileSystemError 的 FileNotFound', () => {
		expect(isFileNotFound(new Error('x'))).toBe(false);
	});
});
