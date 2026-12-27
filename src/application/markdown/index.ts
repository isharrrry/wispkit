export { RenderMarkdown } from './use-cases.js';
export { MarkdownRenderError } from './errors.js';
export type { RenderResult } from './dto.js';
export type { MarkdownRenderer } from './markdown-renderer.js';

// 公开纯模型 API：扩展贡献点聚合（markdownProvider 与 mermaidProvider 复用）。
// 说明：按 §9.3 业务包出口只导出用例/DTO/错误/端口；contributions 是纯数据规则，
// 跨域复用需要经 index 公开，故作为「公开纯模型 API」导出（并非转卖它包）。
export {
	collectMarkdownContributions,
	emptyMarkdownContributions,
	hasMarkdownPreviewResources,
	readPreviewScript,
	type ContributingExtension,
	type MarkdownContributions,
	type ResolvedPreviewScript,
	type ResolvedPreviewStyle,
} from './contributions.js';
