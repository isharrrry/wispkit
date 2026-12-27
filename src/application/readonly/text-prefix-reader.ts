/** 一次前缀读取的原始字节与文件总大小。 */
export interface TextPrefixRead {
	readonly totalBytes: number;
	readonly bytes: Uint8Array;
}

/** 出站端口：按字节上限读取文本文件前缀。 */
export interface TextPrefixReader {
	read(fsPath: string, maxBytes: number): Promise<TextPrefixRead>;
}
