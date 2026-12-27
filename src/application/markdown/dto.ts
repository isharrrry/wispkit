/**
 * Markdown 渲染用例的输出 DTO。
 *
 * 成功返回非空 `html`；失败返回空 `html` + 可诊断的 `error`。
 * 两者至少出现其一（由 `RenderMarkdown` 用例兜底）。
 */
export interface RenderResult {
	readonly html: string;
	readonly error?: string;
}
