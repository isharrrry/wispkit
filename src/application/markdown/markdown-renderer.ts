import type { RenderResult } from './dto.js';

/**
 * Markdown 渲染出站端口。
 *
 * `renderInput` 是宿主侧的「文档对象」（VS Code 里是 `{ uri, getText }`），核心只当
 * 不透明值原样透传 —— 内置 markdown 引擎靠它填 `env.currentDocument`（第三方
 * markdown-it 插件，例如 drawio 的「编辑」按钮，依赖它）。实现方失败时返回
 * `{ html: '', error }`，或抛出异常由用例兜底。
 */
export interface MarkdownRenderer {
	render(text: string, renderInput?: unknown): Promise<RenderResult>;
}
