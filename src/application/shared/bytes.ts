/**
 * 共享字节原语：只用 `Uint8Array` / `DataView` / `TextEncoder`，不依赖 Node `Buffer`。
 *
 * 放在 application/shared 是为了让纯业务代码与浏览器安全的 ui 都能复用；
 * Node 运行时（`TextEncoder`、`DataView` 等）与现代浏览器都原生支持这些 API。
 * 编码结果与 Node `Buffer` 的对应编码保持字节级一致（Base64 无换行、UTF-16LE 忽略末尾落单字节）。
 */

/** 按 Latin-1 解码：每个字节映射为一个码位（与 `Buffer.toString('latin1')` 一致）。 */
export function decodeLatin1(bytes: Uint8Array): string {
	let text = '';
	for (let index = 0; index < bytes.length; index += 1) {
		text += String.fromCharCode(bytes[index] ?? 0);
	}
	return text;
}

/** 按 UTF-16LE 解码；末尾落单的奇数字节按 `Buffer.toString('utf16le')` 语义忽略。 */
export function decodeUtf16Le(bytes: Uint8Array): string {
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

/** 把 JS 字符串按 UTF-16LE 编码为字节（代理对自然拆成两个码位，与 Node 行为一致）。 */
export function encodeUtf16Le(text: string): Uint8Array {
	const bytes = new Uint8Array(text.length * 2);
	for (let index = 0; index < text.length; index += 1) {
		const code = text.charCodeAt(index);
		bytes[index * 2] = code & 0xff;
		bytes[index * 2 + 1] = code >>> 8;
	}
	return bytes;
}

/** UTF-8 编码（浏览器 / Node 共用的 `TextEncoder`）。 */
export function encodeUtf8(text: string): Uint8Array {
	return new TextEncoder().encode(text);
}

const BASE64_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

/** 标准 Base64 编码：带 `=` 补齐、不带换行（与 `Buffer.toString('base64')` 一致）。 */
export function encodeBase64(bytes: Uint8Array): string {
	const parts: string[] = [];
	for (let index = 0; index < bytes.length; index += 3) {
		const first = bytes[index] ?? 0;
		const second = bytes[index + 1];
		const third = bytes[index + 2];
		parts.push(BASE64_ALPHABET.charAt(first >> 2));
		if (second === undefined) {
			parts.push(BASE64_ALPHABET.charAt((first & 0x03) << 4), '==');
			break;
		}
		parts.push(BASE64_ALPHABET.charAt(((first & 0x03) << 4) | (second >> 4)));
		if (third === undefined) {
			parts.push(BASE64_ALPHABET.charAt((second & 0x0f) << 2), '=');
			break;
		}
		parts.push(BASE64_ALPHABET.charAt(((second & 0x0f) << 2) | (third >> 6)));
		parts.push(BASE64_ALPHABET.charAt(third & 0x3f));
	}
	return parts.join('');
}

function base64Value(code: number): number {
	if (code >= 65 && code <= 90) {
		return code - 65;
	}
	if (code >= 97 && code <= 122) {
		return code - 71;
	}
	if (code >= 48 && code <= 57) {
		return code + 4;
	}
	if (code === 43 || code === 45) {
		return 62;
	}
	if (code === 47 || code === 95) {
		return 63;
	}
	return -1;
}

/**
 * 解码 Base64 / Base64URL：忽略空白与非法字符（与 `Buffer.from(text, 'base64')` 的宽容行为一致），
 * `=` 补齐可省略，遇到补齐符即结束。
 */
export function decodeBase64(text: string): Uint8Array {
	const bytes: number[] = [];
	let buffer = 0;
	let bits = 0;
	for (let index = 0; index < text.length; index += 1) {
		const code = text.charCodeAt(index);
		if (code === 61) {
			break;
		}
		const value = base64Value(code);
		if (value < 0) {
			continue;
		}
		buffer = (buffer << 6) | value;
		bits += 6;
		if (bits >= 8) {
			bits -= 8;
			bytes.push((buffer >> bits) & 0xff);
		}
	}
	return Uint8Array.from(bytes);
}

/** PowerShell `-EncodedCommand` 需要的 UTF-16LE Base64。 */
export function encodeUtf16LeBase64(text: string): string {
	return encodeBase64(encodeUtf16Le(text));
}
