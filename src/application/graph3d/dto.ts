import type { GraphSourceKind } from './model/sources.js';

/** `LoadGraphElements` 用例的输入。 */
export interface LoadGraphElementsRequest {
	/** 源文件类型（markdown / mermaid）。 */
	readonly kind: GraphSourceKind;
	/** 源文件完整文本。 */
	readonly text: string;
	/** 文档没有标题、图里也没有可用文字时的兜底名（通常是文件名）。 */
	readonly fallbackName?: string;
}
