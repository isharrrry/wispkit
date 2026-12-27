import type { ReadonlyPreview } from './dto.js';
import { decodeText, truncateLines } from './preview.js';
import type { TextPrefixReader } from './text-prefix-reader.js';

/** 组合前缀读取端口与纯解码/截断，产出只读预览。 */
export class ReadTextPreview {
	public constructor(private readonly reader: TextPrefixReader) {}

	public async execute(fsPath: string, maxBytes: number, maxLines: number): Promise<ReadonlyPreview> {
		const read = await this.reader.read(fsPath, maxBytes);
		const decoded = decodeText(read.bytes);
		const clipped = truncateLines(decoded, maxLines);
		return {
			text: clipped.text,
			totalBytes: read.totalBytes,
			shownBytes: read.bytes.length,
			shownLines: clipped.lines,
			truncated: read.totalBytes > read.bytes.length || clipped.truncated,
		};
	}
}
