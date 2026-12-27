import { describe, expect, it } from 'vitest';
import { RenderXamlPreview, XamlRenderError } from '../../../../src/application/xaml/index.js';
import type { XamlRenderer, XamlRenderRequest, XamlRenderResult } from '../../../../src/application/xaml/index.js';

function fakeRenderer(result: XamlRenderResult): {
	readonly renderer: XamlRenderer;
	readonly requests: () => XamlRenderRequest[];
} {
	const requests: XamlRenderRequest[] = [];
	return {
		renderer: {
			render: request => {
				requests.push(request);
				return Promise.resolve(result);
			},
		},
		requests: () => requests,
	};
}

const success: XamlRenderResult = { ok: true, pngPath: 'C:\\out\\a.png', width: 1280, height: 800, root: 'MainWindow' };

describe('RenderXamlPreview 用例', () => {
	it('把渲染请求原样传给端口，并返回端口结果', async () => {
		const spy = fakeRenderer(success);
		const result = await new RenderXamlPreview(spy.renderer).execute({
			xamlPath: 'a.xaml',
			pngPath: 'a.png',
			extraAssemblies: ['App.dll'],
		});
		expect(result).toEqual(success);
		expect(spy.requests()).toEqual([
			{ xamlPath: 'a.xaml', pngPath: 'a.png', extraAssemblies: ['App.dll'] },
		]);
	});

	it('端口返回失败时把失败结果原样交给调用方，不抛异常', async () => {
		const failure: XamlRenderResult = { ok: false, errorType: 'XamlParseException', error: 'boom' };
		const result = await new RenderXamlPreview(fakeRenderer(failure).renderer).execute({
			xamlPath: 'a.xaml',
			pngPath: 'a.png',
			extraAssemblies: [],
		});
		expect(result).toEqual(failure);
	});

	it('XAML 源文件路径为空时抛业务错误，且不调用端口', async () => {
		const spy = fakeRenderer(success);
		const pending = new RenderXamlPreview(spy.renderer).execute({
			xamlPath: '   ',
			pngPath: 'a.png',
			extraAssemblies: [],
		});
		await expect(pending).rejects.toBeInstanceOf(XamlRenderError);
		expect(spy.requests()).toHaveLength(0);
	});

	it('输出 PNG 路径为空时抛业务错误', async () => {
		const spy = fakeRenderer(success);
		await expect(new RenderXamlPreview(spy.renderer).execute({
			xamlPath: 'a.xaml',
			pngPath: '',
			extraAssemblies: [],
		})).rejects.toBeInstanceOf(XamlRenderError);
		expect(spy.requests()).toHaveLength(0);
	});

	it('端口抛出的错误向调用方传播，不吞掉可诊断信息', async () => {
		const failure = new Error('子进程启动失败');
		const renderer: XamlRenderer = { render: () => Promise.reject(failure) };
		await expect(new RenderXamlPreview(renderer).execute({
			xamlPath: 'a.xaml',
			pngPath: 'a.png',
			extraAssemblies: [],
		})).rejects.toBe(failure);
	});
});
