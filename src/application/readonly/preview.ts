import { IMAGE_EXTENSIONS, VIDEO_EXTENSIONS } from '../shared/media/formats.js';

/**
 * 已由 Wispkit 其他视图承载的类型：只读模式**不再拦截**它们 ——
 * 那些本来就是浏览视图（不写文件），而截断 Markdown 会让渲染结果不完整。
 * 扩展名清单与 `media/formats.ts` 共用，避免图片 / 视频新增格式后只读模式又把它们抢走。
 */
export const HANDLED_ELSEWHERE = new RegExp(
	`\\.(?:md|markdown|html|htm|xaml|${[...IMAGE_EXTENSIONS, ...VIDEO_EXTENSIONS].join('|')})$`,
	'i',
);

function decodeUtf8(bytes: Uint8Array): string {
	return new TextDecoder('utf-8').decode(bytes);
}

function decodeUtf16LeBytes(bytes: Uint8Array): string {
	const usableLength = bytes.length - (bytes.length % 2);
	if (usableLength === 0) {
		return '';
	}
	const view = new DataView(bytes.buffer, bytes.byteOffset, usableLength);
	let text = '';
	for (let offset = 0; offset < usableLength; offset += 2) {
		text += String.fromCharCode(view.getUint16(offset, true));
	}
	return text;
}

function decodeUtf16BeBytes(bytes: Uint8Array): string {
	const usableLength = bytes.length - (bytes.length % 2);
	if (usableLength === 0) {
		return '';
	}
	const view = new DataView(bytes.buffer, bytes.byteOffset, usableLength);
	let text = '';
	for (let offset = 0; offset < usableLength; offset += 2) {
		text += String.fromCharCode(view.getUint16(offset, false));
	}
	return text;
}

/** 带 BOM 的 UTF-8 / UTF-16 都要能正常显示，否则中文文件会整片乱码。 */
export function decodeText(bytes: Uint8Array): string {
	if (bytes.length >= 3 && bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) {
		return decodeUtf8(bytes.subarray(3));
	}
	if (bytes.length >= 2 && bytes[0] === 0xff && bytes[1] === 0xfe) {
		return decodeUtf16LeBytes(bytes.subarray(2));
	}
	if (bytes.length >= 2 && bytes[0] === 0xfe && bytes[1] === 0xff) {
		return decodeUtf16BeBytes(bytes.subarray(2));
	}
	return decodeUtf8(bytes);
}

export interface TruncatedText {
	readonly text: string;
	readonly lines: number;
	readonly truncated: boolean;
}

export function truncateLines(text: string, maxLines: number): TruncatedText {
	const lines = text.split('\n');
	if (lines.length <= maxLines) {
		return { text, lines: lines.length, truncated: false };
	}
	return { text: lines.slice(0, maxLines).join('\n'), lines: maxLines, truncated: true };
}
