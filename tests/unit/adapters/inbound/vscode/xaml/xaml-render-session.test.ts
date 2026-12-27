import { describe, expect, it } from 'vitest';
import { RenderXamlPreview } from '../../../../../../src/application/xaml/index.js';
import type { XamlRenderer, XamlRenderResult } from '../../../../../../src/application/xaml/index.js';
import { LINKED_XAML_MISSING, XamlRenderSession } from '../../../../../../src/adapters/inbound/vscode/xaml/render-session.js';

function buildSession(overrides: {
	readonly rendered: XamlRenderResult;
	readonly executableExists?: boolean;
	readonly linkedExists?: boolean;
	readonly rendersLinked?: boolean;
}) {
	const requests: { xamlPath: string; pngPath: string; extraAssemblies: readonly string[] }[] = [];
	const renderer: XamlRenderer = {
		render: request => {
			requests.push(request);
			return Promise.resolve(overrides.rendered);
		},
	};
	const written: { path: string; bytes: Uint8Array }[] = [];
	const session = new XamlRenderSession(
		{
			preview: new RenderXamlPreview(renderer),
			fileExists: path => Promise.resolve(
				path === '/ext/XamlRender.exe' ? (overrides.executableExists ?? true) : (overrides.linkedExists ?? true),
			),
			discoverAssemblies: () => Promise.resolve(['App.dll']),
			writeFile: (path, bytes) => {
				written.push({ path, bytes });
				return Promise.resolve();
			},
		},
		{
			executable: '/ext/XamlRender.exe',
			documentPath: '/proj/MainWindow.xaml',
			linkedPath: '/proj/MainWindow.xaml',
			rendersLinked: overrides.rendersLinked ?? false,
			documentPngPath: '/storage/doc123.png',
			previewXamlPath: '/storage/preview-doc123.xaml',
			previewPngPath: '/storage/preview-doc123.png',
		},
	);
	return { session, requests, written };
}

describe('XamlRenderSession（入站渲染消息经用例）', () => {
	it('renderText 先把编辑区文本落盘，再经用例渲染到预览 PNG', async () => {
		const { session, requests, written } = buildSession({ rendered: { ok: true, pngPath: '/storage/preview-doc123.png' } });
		const result = await session.renderText('<Grid/>');
		expect(result.ok).toBe(true);
		expect(written).toHaveLength(1);
		expect(written[0]?.path).toBe('/storage/preview-doc123.xaml');
		expect(new TextDecoder().decode(written[0]?.bytes)).toBe('<Grid/>');
		expect(requests).toEqual([
			{ xamlPath: '/storage/preview-doc123.xaml', pngPath: '/storage/preview-doc123.png', extraAssemblies: ['App.dll'] },
		]);
	});

	it('renderDocument 直接经用例渲染磁盘文档', async () => {
		const { session, requests } = buildSession({ rendered: { ok: true, pngPath: '/storage/doc123.png' } });
		await session.renderDocument();
		expect(requests).toEqual([
			{ xamlPath: '/proj/MainWindow.xaml', pngPath: '/storage/doc123.png', extraAssemblies: ['App.dll'] },
		]);
	});

	it('渲染器可执行文件缺失时不调用用例，返回 RendererMissing', async () => {
		const { session, requests } = buildSession({ rendered: { ok: true }, executableExists: false });
		const result = await session.renderDocument();
		expect(result).toMatchObject({ ok: false, errorType: 'RendererMissing' });
		expect(requests).toHaveLength(0);
	});

	it('`.xaml.cs` 渲染同名 `.xaml` 缺失时不调用用例', async () => {
		const { session, requests } = buildSession({
			rendered: { ok: true },
			rendersLinked: true,
			linkedExists: false,
		});
		const result = await session.renderDocument();
		expect(result).toMatchObject({ ok: false, errorType: LINKED_XAML_MISSING });
		expect(requests).toHaveLength(0);
	});

	it('`.xaml.cs` 视图的 renderText 回退到 renderDocument，不写临时文件', async () => {
		const { session, requests, written } = buildSession({ rendered: { ok: true }, rendersLinked: true, linkedExists: true });
		await session.renderText('class App {}');
		expect(written).toHaveLength(0);
		expect(requests).toEqual([
			{ xamlPath: '/proj/MainWindow.xaml', pngPath: '/storage/doc123.png', extraAssemblies: ['App.dll'] },
		]);
	});
});
