import { describe, expect, it } from 'vitest';
import { collectMarkdownContributions, hasMarkdownPreviewResources, readPreviewScript } from '../../../../src/application/markdown/index.js';

describe('markdown contributions 公开纯模型 API', () => {
	it('经业务包 index 导出，跨域可复用', () => {
		const result = collectMarkdownContributions([
			{ extensionUri: 'file:///ext/a/', packageJson: { contributes: { 'markdown.previewScripts': ['./out/a.js'] } } },
		]);
		expect(result.scripts).toEqual([{ extensionUri: 'file:///ext/a/', path: './out/a.js', type: undefined, extensionId: undefined }]);
	});

	it('readPreviewScript 只认字符串或 {path,type:module}', () => {
		expect(readPreviewScript('./a.js')).toEqual({ path: './a.js', type: undefined });
		expect(readPreviewScript({ path: './a.js', type: 'module' })).toEqual({ path: './a.js', type: 'module' });
		expect(readPreviewScript({ path: './a.js', type: 'script' })).toEqual({ path: './a.js', type: undefined });
		expect(readPreviewScript(null)).toBeUndefined();
	});

	it('hasMarkdownPreviewResources 只认脚本/样式资源', () => {
		expect(hasMarkdownPreviewResources({ contributes: { 'markdown.previewScripts': ['./a.js'] } })).toBe(true);
		expect(hasMarkdownPreviewResources({ contributes: { 'markdown.previewStyles': ['./a.css'] } })).toBe(true);
		expect(hasMarkdownPreviewResources({ contributes: { 'markdown.markdownItPlugins': true } })).toBe(false);
	});
});
