import { describe, expect, it } from 'vitest';
import type { ReadTextPreview } from '../../../../../../src/application/readonly/index.js';
import { readReadonlyPreview } from '../../../../../../src/adapters/inbound/vscode/readonly/read-preview.js';

describe('readonly 入站读取路径', () => {
	it('readReadonlyPreview 经 ReadTextPreview 用例读取，不绕过端口', async () => {
		const calls: [string, number, number][] = [];
		const deps = {
			readPreview: {
				execute: (fsPath: string, maxBytes: number, maxLines: number) => {
					calls.push([fsPath, maxBytes, maxLines]);
					return Promise.resolve({
						text: 'hello',
						totalBytes: 5,
						shownBytes: 5,
						shownLines: 1,
						truncated: false,
					});
				},
			} as ReadTextPreview,
		};
		const preview = await readReadonlyPreview(deps, '/a/b.txt', 65536, 800);
		expect(preview.text).toBe('hello');
		expect(calls).toEqual([['/a/b.txt', 65536, 800]]);
	});
});
