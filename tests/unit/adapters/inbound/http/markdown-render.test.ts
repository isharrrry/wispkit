import { describe, expect, it } from 'vitest';
import { createPosixPathOps } from '../../../../../src/application/shared/path-ops.js';
import { renderMarkdownText, resolveMarkdownAsset } from '../../../../../src/adapters/inbound/http/handlers/markdown-render.js';

describe('renderMarkdownText', () => {
	it('渲染标题与段落', () => {
		const html = renderMarkdownText('# 标题\n\n正文', src => src);
		expect(html).toContain('<h1 data-line="0">');
		expect(html).toContain('标题');
		expect(html).toContain('<p data-line="2">正文</p>');
	});

	it('块元素带 data-line 源映射（段落就地编辑依赖）', () => {
		const html = renderMarkdownText('# 标题\n\n正文', src => src);
		expect(html).toContain('<h1 data-line="0">');
		expect(html).toContain('<p data-line="2">');
	});

	it('原始 HTML 被转义（html:false）', () => {
		const html = renderMarkdownText('<script>alert(1)</script>', src => src);
		expect(html).not.toContain('<script>');
	});

	it('图片 src 经回调改写', () => {
		const html = renderMarkdownText('![a](foo.png)', src => `RESOLVED:${src}`);
		expect(html).toContain('RESOLVED:foo.png');
	});

	it('mermaid 围栏渲染为 .mermaid 容器（保留 data-line、源码转义），普通围栏保持代码块', () => {
		const html = renderMarkdownText('# 标题\n\n```mermaid\ngraph TD\n  A --> B\n```\n\n```js\nconst x = 1\n```\n', src => src);
		expect(html).toContain('<div class="mermaid" data-line="2">');
		expect(html).toContain('graph TD');
		expect(html).toContain('A --&gt; B');
		expect(html).toContain('class="language-js"');
	});
});

describe('resolveMarkdownAsset', () => {
	const pathOps = createPosixPathOps('/');
	const dir = '/ws/docs';

	it('data: 与 http: 保持原样', () => {
		expect(resolveMarkdownAsset('data:image/png;base64,AAA', dir, pathOps)).toBe('data:image/png;base64,AAA');
		expect(resolveMarkdownAsset('https://x/y.png', dir, pathOps)).toBe('https://x/y.png');
	});

	it('相对路径解析到 /file', () => {
		expect(resolveMarkdownAsset('foo.png', dir, pathOps)).toBe('/file?path=%2Fws%2Fdocs%2Ffoo.png');
	});

	it('绝对路径直接 /file', () => {
		expect(resolveMarkdownAsset('/a/b.png', dir, pathOps)).toBe('/file?path=%2Fa%2Fb.png');
	});

	it('挂载在前缀（DSH）时资源 URL 带 basePath', () => {
		expect(resolveMarkdownAsset('foo.png', dir, pathOps, '/wispkit')).toBe('/wispkit/file?path=%2Fws%2Fdocs%2Ffoo.png');
		expect(resolveMarkdownAsset('/a/b.png', dir, pathOps, '/wispkit/')).toBe('/wispkit/file?path=%2Fa%2Fb.png');
	});
});
