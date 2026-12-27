import * as fs from 'node:fs/promises';
import type { TextPrefixReader, TextPrefixRead } from '../../../application/readonly/index.js';

/**
 * `TextPrefixReader` 的 Node 实现：按字节上限读取文件头。
 *
 * 行为与旧 `readTextPrefix` 的前缀读取部分完全一致：`stat` 拿总大小，
 * `read` 只读 `min(size, maxBytes)` 字节，返回的 `bytes` 是真实读到的字节数。
 */
export class FsTextPrefixReader implements TextPrefixReader {
	public async read(fsPath: string, maxBytes: number): Promise<TextPrefixRead> {
		const handle = await fs.open(fsPath, 'r');
		try {
			const stats = await handle.stat();
			const length = Math.max(0, Math.min(stats.size, maxBytes));
			const buffer = new Uint8Array(length);
			const { bytesRead } = length > 0 ? await handle.read(buffer, 0, length, 0) : { bytesRead: 0 };
			return { totalBytes: stats.size, bytes: buffer.slice(0, bytesRead) };
		} finally {
			await handle.close();
		}
	}
}
