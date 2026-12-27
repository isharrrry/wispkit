import { describe, expect, it } from 'vitest';
import { MarkdownRenderError, RenderMarkdown } from '../../../../src/application/markdown/index.js';
import type { MarkdownRenderer, RenderResult } from '../../../../src/application/markdown/index.js';

interface FakeRenderer extends MarkdownRenderer {
	readonly calls: { readonly text: string; readonly input?: unknown }[];
}

function fakeRenderer(result: RenderResult): FakeRenderer {
	const calls: { text: string; input?: unknown }[] = [];
	return {
		calls,
		render: (text, input) => {
			calls.push({ text, input });
			return Promise.resolve(result);
		},
	};
}

describe('RenderMarkdown 用例', () => {
	it('成功：把端口的 html 原样透传', async () => {
		const renderer = fakeRenderer({ html: '<h1>hi</h1>' });
		const result = await new RenderMarkdown(renderer).execute('# hi');
		expect(result).toEqual({ html: '<h1>hi</h1>' });
		expect(renderer.calls).toHaveLength(1);
	});

	it('错误：把端口的 error 原样透传', async () => {
		const renderer = fakeRenderer({ html: '', error: 'boom' });
		const result = await new RenderMarkdown(renderer).execute('# hi');
		expect(result).toEqual({ html: '', error: 'boom' });
	});

	it('参数透传：text 与 renderInput 原样传给端口（含文档对象）', async () => {
		const renderer = fakeRenderer({ html: '<h1>x</h1>' });
		const input = { uri: { toString: () => 'file:///x.md' }, getText: () => '# x' };
		await new RenderMarkdown(renderer).execute('# x', input);
		expect(renderer.calls).toEqual([{ text: '# x', input }]);
	});

	it('每次 execute 都重新调用端口，不在用例内缓存结果', async () => {
		const renderer = fakeRenderer({ html: '<p>x</p>' });
		const useCase = new RenderMarkdown(renderer);
		await useCase.execute('# x');
		await useCase.execute('# x');
		expect(renderer.calls).toHaveLength(2);
	});

	it('端口既没返回 html 也没返回 error 时兜底为 MarkdownRenderError 消息', async () => {
		const renderer = fakeRenderer({ html: '' });
		const result = await new RenderMarkdown(renderer).execute('# hi');
		expect(result.html).toBe('');
		expect(result.error).toBe(new MarkdownRenderError('markdown 渲染器未返回 html 或错误信息').message);
	});
});
