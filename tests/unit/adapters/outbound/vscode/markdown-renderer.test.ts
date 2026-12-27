import { describe, expect, it } from 'vitest';
import { RENDER_COMMAND, VsCodeMarkdownRenderer } from '../../../../../src/adapters/outbound/vscode/markdown-renderer.js';

describe('VsCodeMarkdownRenderer', () => {
	it('默认把 markdown 源码当字符串传给内置引擎', async () => {
		const calls: unknown[][] = [];
		const renderer = new VsCodeMarkdownRenderer(async (command, ...args) => {
			calls.push([command, ...args]);
			return '<h1>hi</h1>';
		});
		const result = await renderer.render('# hi');
		expect(result).toEqual({ html: '<h1>hi</h1>' });
		expect(calls).toEqual([[RENDER_COMMAND, '# hi']]);
	});

	it('给了文档对象就原样传对象', async () => {
		const calls: unknown[][] = [];
		const input = { uri: { toString: () => 'file:///a.md' }, getText: () => '# hi' };
		const renderer = new VsCodeMarkdownRenderer(async (command, ...args) => {
			calls.push([command, ...args]);
			return '';
		});
		await renderer.render('# hi', input);
		expect(calls).toEqual([[RENDER_COMMAND, input]]);
	});

	it('内置引擎返回非字符串时报错', async () => {
		const renderer = new VsCodeMarkdownRenderer(async () => 42);
		const result = await renderer.render('# hi');
		expect(result.html).toBe('');
		expect(result.error).toContain('非字符串');
	});

	it('内置引擎抛错时把消息带出来', async () => {
		const renderer = new VsCodeMarkdownRenderer(async () => {
			throw new Error('engine boom');
		});
		await expect(renderer.render('# hi')).resolves.toEqual({ html: '', error: 'engine boom' });
	});
});
