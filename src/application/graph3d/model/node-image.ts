import type { PathOps } from '../../shared/path-ops.js';

/**
 * 3D 气泡里图片链接的纯解析 / 识别逻辑。
 *
 * 这里刻意不 import `node:path` / `node:url` / `Buffer`：路径解析所需的平台语义
 * 通过注入的 `PathOps` 决定，字节转 Base64 由 `application/shared/bytes` 完成，
 * 文件 stat / read 由 `NodeImageReader` 端口注入。浏览器与宿主共用。
 */

/** 单张图片最多读取的字节数；超过就退回文字，避免把整个 webview 撑爆。 */
export const MAX_NODE_IMAGE_BYTES = 16 * 1024 * 1024;

/** 扩展名 → 期望的 MIME。只接受 Wispkit 图片视图支持的同款格式。 */
const EXTENSION_MIME: Readonly<Record<string, string>> = {
	png: 'image/png',
	jpg: 'image/jpeg',
	jpeg: 'image/jpeg',
	jpe: 'image/jpeg',
	gif: 'image/gif',
	webp: 'image/webp',
	bmp: 'image/bmp',
	ico: 'image/x-icon',
	avif: 'image/avif',
};

export interface ImageLink {
	/** 方括号里的可见文字（alt）。 */
	readonly alt: string;
	/** 圆括号里的目标，保持原始写法（未解码 / 未反转义）。 */
	readonly target: string;
}

function isWhitespace(char: string | undefined): boolean {
	return char === ' ' || char === '\t' || char === '\n' || char === '\r';
}

function unescapeText(value: string): string {
	return value.replace(/\\([\[\]\\])/g, '$1');
}

/**
 * 解析「整条标签就是一个 Markdown 链接」的节点名称。
 *
 * 按 CommonMark 的目的地规则处理：
 *   - 目标里的圆括号必须配对（例如 `Atlantis(1).png`）；
 *   - 支持 `<带 空格 的路径>` 与链接标题 `[x](a.png "标题")`；
 *   - 方括号内允许嵌套方括号与反斜杠转义。
 * 标签前后可以有空白，但链接之外不能再有文字 —— 否则会丢掉用户写的内容。
 */
export function parseImageLink(label: string): ImageLink | undefined {
	let text = label.trim();
	if (!text) {
		return undefined;
	}
	// 同时接受 Markdown 图片语法 `![alt](src)`。
	if (text.startsWith('!')) {
		text = text.slice(1).trimStart();
	}
	if (!text.startsWith('[')) {
		return undefined;
	}

	// 找配对的 `]`（alt 里允许 `[` / `]` 嵌套与 `\]` 转义）。
	let depth = 0;
	let altEnd = -1;
	for (let index = 0; index < text.length; index += 1) {
		const char = text[index];
		if (char === '\\') {
			index += 1;
			continue;
		}
		if (char === '[') {
			depth += 1;
			continue;
		}
		if (char === ']') {
			depth -= 1;
			if (depth === 0) {
				altEnd = index;
				break;
			}
		}
	}
	if (altEnd <= 0 || text[altEnd + 1] !== '(') {
		return undefined;
	}
	const alt = unescapeText(text.slice(1, altEnd));

	let index = altEnd + 2;
	while (index < text.length && isWhitespace(text[index])) {
		index += 1;
	}

	let target: string;
	if (text[index] === '<') {
		const close = text.indexOf('>', index + 1);
		if (close < 0) {
			return undefined;
		}
		target = text.slice(index + 1, close);
		index = close + 1;
	} else {
		const start = index;
		let parens = 0;
		for (; index < text.length; index += 1) {
			const char = text[index];
			if (char === '\\' && index + 1 < text.length) {
				index += 1;
				continue;
			}
			if (char === '(') {
				parens += 1;
				continue;
			}
			if (char === ')') {
				if (parens === 0) {
					break;
				}
				parens -= 1;
				continue;
			}
			// 目的地里不允许未转义 / 未用尖括号包起来的空白。
			if (parens === 0 && isWhitespace(char)) {
				break;
			}
		}
		target = text.slice(start, index);
	}

	while (index < text.length && isWhitespace(text[index])) {
		index += 1;
	}

	if (text[index] === ')') {
		index += 1;
	} else if (text[index] === '"' || text[index] === '\'' || text[index] === '(') {
		// 链接标题：`"…"` / `'…'` / `(…)`。
		const opener = text[index];
		const closer = opener === '(' ? ')' : opener;
		index += 1;
		let closed = false;
		while (index < text.length) {
			const char = text[index];
			if (char === '\\') {
				index += 2;
				continue;
			}
			if (char === closer) {
				closed = true;
				index += 1;
				break;
			}
			index += 1;
		}
		if (!closed) {
			return undefined;
		}
		while (index < text.length && isWhitespace(text[index])) {
			index += 1;
		}
		if (text[index] !== ')') {
			return undefined;
		}
		index += 1;
	} else {
		return undefined;
	}

	// 链接结束后不允许再有内容（空白除外）。
	if (text.slice(index).trim().length > 0) {
		return undefined;
	}
	return target.length > 0 ? { alt, target } : undefined;
}

/** 扩展名对应的图片 MIME；不是受支持的图片扩展名时返回 undefined。 */
export function imageMimeFromPath(filePath: string): string | undefined {
	const clean = filePath.split(/[?#]/, 1)[0] ?? filePath;
	const base = clean.split(/[\\/]/).pop() ?? clean;
	const dot = base.lastIndexOf('.');
	if (dot <= 0) {
		return undefined;
	}
	return EXTENSION_MIME[base.slice(dot + 1).toLowerCase()];
}

/**
 * `file:` URI → 绝对路径（不含 `node:url`）。
 *
 * 平台语义由注入的 `PathOps.sep` 决定：`\` 按 Windows（盘符 / UNC）转换，
 * `/` 按 POSIX 处理。
 */
function fileUrlToPath(url: string, pathOps: PathOps): string | undefined {
	const rest = url.slice('file:'.length);
	if (!rest.startsWith('//')) {
		return undefined;
	}
	const authorityEnd = rest.indexOf('/', 2);
	const host = authorityEnd < 0 ? rest.slice(2) : rest.slice(2, authorityEnd);
	const pathname = authorityEnd < 0 ? '' : rest.slice(authorityEnd);
	let decoded: string;
	try {
		decoded = decodeURIComponent(pathname);
	} catch {
		return undefined;
	}
	if (pathOps.sep === '\\') {
		const withoutLeading = decoded.startsWith('/') ? decoded.slice(1) : decoded;
		const withBackslashes = withoutLeading.replace(/\//g, '\\');
		return pathOps.normalize(host ? `\\\\${host}${withBackslashes}` : withBackslashes);
	}
	return pathOps.normalize(decoded);
}

/**
 * 把链接目标解析成绝对文件路径。
 * 支持 Windows 盘符 / UNC、`file:` URI、相对路径、`%20` 编码与 `<…>`。
 */
export function resolveImageTarget(target: string, baseDir: string, pathOps: PathOps): string | undefined {
	let value = target.trim();
	if (value.startsWith('<') && value.endsWith('>')) {
		value = value.slice(1, -1).trim();
	}
	// 只反转义会干扰目的地语法的括号；Windows 路径里的单反斜杠（含 UNC）
	// 必须原样保留，因此不处理 `\\`。
	value = value.replace(/\\([()])/g, '$1');
	if (value.includes('%')) {
		try {
			value = decodeURIComponent(value);
		} catch {
			// 不是合法的百分号编码就按原样使用。
		}
	}
	if (!value) {
		return undefined;
	}
	if (/^file:/i.test(value)) {
		try {
			return fileUrlToPath(value, pathOps);
		} catch {
			return undefined;
		}
	}
	if (/^[A-Za-z]:[\\/]/.test(value) || /^\\\\/.test(value)) {
		return pathOps.normalize(value);
	}
	return pathOps.resolve(baseDir, value);
}

/** 根据文件头判断真实图片类型；内容不是可识别图片时返回 undefined。 */
export function sniffImageMime(bytes: Uint8Array): string | undefined {
	const matches = (signature: readonly number[], offset = 0): boolean => {
		if (bytes.length < offset + signature.length) {
			return false;
		}
		return signature.every((byte, index) => bytes[offset + index] === byte);
	};
	const ascii = (offset: number, length: number): string => {
		if (bytes.length < offset + length) {
			return '';
		}
		let text = '';
		for (let index = 0; index < length; index += 1) {
			text += String.fromCharCode(bytes[offset + index] ?? 0);
		}
		return text;
	};

	if (matches([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) {
		return 'image/png';
	}
	if (matches([0xff, 0xd8, 0xff])) {
		return 'image/jpeg';
	}
	const gif = ascii(0, 6);
	if (gif === 'GIF87a' || gif === 'GIF89a') {
		return 'image/gif';
	}
	if (matches([0x42, 0x4d])) {
		return 'image/bmp';
	}
	if (matches([0x00, 0x00, 0x01, 0x00])) {
		return 'image/x-icon';
	}
	if (ascii(0, 4) === 'RIFF' && ascii(8, 4) === 'WEBP') {
		return 'image/webp';
	}
	if (ascii(4, 4) === 'ftyp') {
		const brand = ascii(8, 4);
		if (brand === 'avif' || brand === 'avis' || brand === 'mif1') {
			return 'image/avif';
		}
	}
	return undefined;
}
