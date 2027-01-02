import MarkdownIt from 'markdown-it';
import type { PathOps } from '../../../../application/shared/path-ops.js';

/** 判断一个 Markdown 资源 src 是否需要本地改写（data: / http(s): 保持原样）。 */
function isRemoteOrData(src: string): boolean {
	return /^(?:data:|https?:|file:)/i.test(src);
}

/** 判断是否已是绝对文件路径（Windows 盘符 / POSIX 根）。 */
function isAbsolutePath(src: string): boolean {
	return /^[a-zA-Z]:[\\/]/.test(src) || src.startsWith('/') || src.startsWith('\\');
}

/**
 * 独立 Markdown 渲染：markdown-it 只负责把源码转成正文 HTML，图片 `src` 由
 * `resolveAsset` 回调改写成本地 `/file` 资源地址。原始内联 HTML 被转义（html:false），
 * 外部脚本 / 危险 scheme 不进入正文。
 */
export function renderMarkdownText(text: string, resolveAsset: (src: string) => string): string {
	const md = new MarkdownIt({ html: false, linkify: true, breaks: false });

	// 段落就地编辑依赖块元素上的 data-line（对应源码起始行）。VS Code 的
	// markdown.api.render 会写这个属性；独立 Web/DSH 用 markdown-it 时在此补上同样的源映射。
	md.core.ruler.push('wispkit_source_map', (state) => {
		for (const token of state.tokens) {
			if (token.map && token.type !== 'inline') {
				token.attrSet('data-line', String(token.map[0]));
			}
		}
	});

	// mermaid 围栏 → .mermaid 容器：DSH/独立端页面由内置 mermaid-lib 渲染成 SVG（不再只剩代码块）。
	const originalFence = md.renderer.rules.fence;
	md.renderer.rules.fence = (tokens, index, options, env, self) => {
		const token = tokens[index];
		const info = String(token?.info ?? '').trim().split(/\s+/)[0]?.toLowerCase() ?? '';
		if (token && info === 'mermaid') {
			const line = token.map && token.map.length > 0 ? ` data-line="${token.map[0]}"` : '';
			return `<div class="mermaid"${line}>${md.utils.escapeHtml(token.content ?? '')}</div>\n`;
		}
		return originalFence ? originalFence(tokens, index, options, env, self) : self.renderToken(tokens, index, options);
	};

	const originalImage = md.renderer.rules.image;
	md.renderer.rules.image = (tokens, index, options, env, self) => {
		const token = tokens[index];
		if (token) {
			const srcIndex = token.attrIndex('src');
			if (srcIndex >= 0) {
				const src = String(token.attrs?.[srcIndex]?.[1] ?? '');
				token.attrs = token.attrs ?? [];
				token.attrs[srcIndex] = ['src', resolveAsset(src)];
			}
		}
		return originalImage ? originalImage(tokens, index, options, env, self) : self.renderToken(tokens, index, options);
	};

	return md.render(text);
}

/** 把 Markdown 里相对图片路径解析成 `/file` 资源 URL；basePath 供 DSH 等挂载在子路径的宿主使用。 */
export function resolveMarkdownAsset(src: string, mdDirectory: string, pathOps: PathOps, basePath = ''): string {
	if (isRemoteOrData(src)) {
		return src;
	}
	const prefix = basePath.replace(/\/+$/, '');
	if (isAbsolutePath(src)) {
		return `${prefix}/file?path=${encodeURIComponent(src)}`;
	}
	const joined = pathOps.join(mdDirectory, src.replace(/\\/g, pathOps.sep));
	return `${prefix}/file?path=${encodeURIComponent(joined)}`;
}
