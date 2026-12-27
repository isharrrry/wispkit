/** 只读前缀预览结果。 */
export interface ReadonlyPreview {
	readonly text: string;
	/** 文件总字节数（来自 stat，不需要读全文）。 */
	readonly totalBytes: number;
	/** 实际读进内存的字节数。 */
	readonly shownBytes: number;
	readonly shownLines: number;
	readonly truncated: boolean;
}
