/**
 * webview 的 CSP 文本（严格策略 + 图片 / 视频 / 二进制属性页专用策略）。
 *
 * 纯函数：不 import vscode、不触碰 Node 内置模块，浏览器与 Node 测试都能直接跑。
 */

/**
 * 镜像 VS Code 内置 Markdown 预览的 Strict 级策略
 * （extensions/markdown-language-features/src/preview/documentRenderer.ts:275）。
 *
 * 保持逐字一致是有意为之：内置 Mermaid / KaTeX 扩展的脚本是按这条策略写的
 * （脚本带 nonce、样式走 cspSource、内联样式放行），换一条策略就会把它们拦掉。
 */
export function strictContentSecurityPolicy(cspSource: string, nonce: string): string {
	const rule = cspSource.split(';')[0] ?? '';
	return `default-src 'none'; img-src 'self' ${rule} https: data:; media-src 'self' ${rule} https: data:; script-src 'nonce-${nonce}'; style-src 'self' ${rule} 'unsafe-inline' https: data:; font-src 'self' ${rule} https: data:;`;
}

/** 图片视图：`img-src` 必须放行 `data:`（data URI 图片），脚本只认 nonce。 */
export function imageContentSecurityPolicy(cspSource: string, nonce: string): string {
	return `default-src 'none'; img-src data: ${cspSource}; connect-src ${cspSource}; script-src 'nonce-${nonce}'; style-src ${cspSource} 'nonce-${nonce}';`;
}

/** 视频视图：`media-src` 必须放行 webview 资源源，否则 `<video>` 会被拒载。 */
export function videoContentSecurityPolicy(cspSource: string, nonce: string): string {
	return `default-src 'none'; media-src ${cspSource}; img-src data: ${cspSource}; connect-src ${cspSource}; script-src 'nonce-${nonce}'; style-src ${cspSource} 'nonce-${nonce}';`;
}

/** `.lnk` / `.exe` 属性页：没有外部资源，样式与脚本都只认扩展自己的源与 nonce。 */
export function binaryContentSecurityPolicy(cspSource: string, nonce: string): string {
	return `default-src 'none'; img-src ${cspSource} data:; script-src 'nonce-${nonce}'; style-src ${cspSource} 'nonce-${nonce}';`;
}
