/**
 * Markdown 渲染领域错误。
 *
 * 渲染端口实现违反契约（既没给出 `html` 也没给出 `error`）时由用例兜底抛出，
 * 不作为 HTTP 状态码 / 退出码的来源。
 */
export class MarkdownRenderError extends Error {
	public constructor(message: string) {
		super(message);
		this.name = 'MarkdownRenderError';
	}
}
