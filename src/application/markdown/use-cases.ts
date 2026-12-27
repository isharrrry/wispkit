import type { RenderResult } from './dto.js';
import { MarkdownRenderError } from './errors.js';
import type { MarkdownRenderer } from './markdown-renderer.js';

/**
 * 渲染 Markdown 源码为 HTML。
 *
 * 只依赖 `MarkdownRenderer` 端口；`renderInput`（宿主文档对象）原样透传，
 * 避免把 vscode / 宿主类型带进核心。
 */
export class RenderMarkdown {
	public constructor(private readonly renderer: MarkdownRenderer) {}

	public async execute(text: string, renderInput?: unknown): Promise<RenderResult> {
		const result = await this.renderer.render(text, renderInput);
		// 端口契约：至少给出 html 或 error 之一；两者皆缺视为实现违约。
		if (result.html || result.error !== undefined) {
			return result;
		}
		return { html: '', error: new MarkdownRenderError('markdown 渲染器未返回 html 或错误信息').message };
	}
}
