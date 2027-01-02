import { randomBytes } from 'node:crypto';
import * as os from 'node:os';
import { binaryKindForPath, type ViewKind } from '../../../../application/standalone/index.js';
import { escapeAttribute, escapeHtml } from '../../../../ui/shared/html.js';
import { currentLocale, resolveLocale, setLocale, type Locale } from '../../../../application/shared/i18n/index.js';
import { binaryContentSecurityPolicy, imageContentSecurityPolicy, strictContentSecurityPolicy, videoContentSecurityPolicy } from '../../../../ui/webview/csp.js';
import { renderShell } from '../../../../ui/standalone/shell.js';
import { renderAndroidShell } from '../../../../ui/android-shell/page.js';
import { renderThemeCss } from '../../../../ui/standalone/theme.js';
import type { StandaloneHttpConfig, StandaloneRuntime } from '../../../../application/standalone/index.js';
import { renderMarkdownPage } from '../../../../ui/markdown/page.js';
import { DEFAULT_MARKDOWN_THEME_MODE } from '../../../../ui/markdown/theme.js';
import { DEFAULT_MARKDOWN_MERMAID_THEME, isMarkdownMermaidTheme } from '../../../../ui/markdown/mermaid-theme.js';
import { renderImagePage } from '../../../../ui/image/page.js';
import { renderVideoPage } from '../../../../ui/video/page.js';
import { buildHtmlFromSource, injectIntoHead } from '../../../../ui/html/page.js';
import { renderSandboxedHtmlPage } from '../../../../ui/html/sandbox.js';
import { renderReadonlyPage } from '../../../../ui/readonly/page.js';
import { renderBinaryPage } from '../../../../ui/binary-view/page.js';
import { describeExecutable, describeShellLink } from '../../../../ui/binary-view/describe.js';
import { renderGraph3dPage } from '../../../../ui/graph3d/page.js';
import { renderStandaloneMermaidPage } from '../../../../ui/mermaid/standalone-page.js';
import { attachNodeImages, extractElementsForSource, graphSourceKind } from '../../../../application/graph3d/index.js';
import { renderXamlPage } from '../../../../ui/xaml/page.js';
import type { XamlRenderResult } from '../../../../application/xaml/index.js';
import { ParseShellLink } from '../../../../application/shell-link/index.js';
import { ParseExecutable } from '../../../../application/executable/index.js';
import { renderSubtreePage } from '../../../../ui/subtree/page.js';
import { BUILTIN_EXPLORER_COMMANDS, NATIVE_FILE_COMMANDS, columnDefinition, DEFAULT_SORT, localizeCommands, withSystemTerminalChildren, type ColumnId, type ExplorerCommand } from '../../../../application/subtree/index.js';
import { systemTerminalOptions } from '../../../../application/shared/system-terminal.js';
import { renderComparePage } from '../../../../ui/compare/page.js';
import { ReadTextPreview, type TextPrefixReader } from '../../../../application/readonly/index.js';
import { resolveMarkdownAsset, renderMarkdownText } from './markdown-render.js';
import { mimeForPath } from './file.js';
import { renderXamlText } from './xaml-render.js';
import { resolveAllowedPath } from '../middleware/path-guard.js';
import { basePathOf, htmlResponse, prefixed, type HttpContext, type HttpResponse } from '../types.js';

const MAX_BINARY_BYTES = 256 * 1024 * 1024;
/** DSH 沙箱 HTML 内联资源上限：超过后保留原相对 URL（避免打开 HTML 时把宿主内存打爆）。 */
const MAX_INLINE_RESOURCE_BYTES = 16 * 1024 * 1024;

function nonce(): string {
	return randomBytes(32).toString('base64');
}

/** 独立端严格 CSP：在共享 strict 策略上追加 connect-src 'self'（前端 fetch 消息桥需要）。 */
function standaloneStrictCsp(n: string): string {
	return `${strictContentSecurityPolicy("'self'", n)} connect-src 'self';`;
}

/** 新 Android 多标签壳的 iframe 页面：由 `?android=1` 识别。 */
function isAndroidShell(ctx: HttpContext): boolean {
	return ctx.query.get('android') === '1';
}

/**
 * Android WebView 已在原生侧关闭 supportZoom；再给页面 viewport 加
 * `user-scalable=no` 作为第二道门，防止不同厂商 WebView 仍整体 pinch 缩放。
 * 局部缩放由图片/图表 panzoom 与 3D OrbitControls 自己处理。
 */
function applyAndroidViewport(ctx: HttpContext, html: string): string {
	if (!isAndroidShell(ctx)) {
		return html;
	}
	const locked = 'width=device-width, initial-scale=1.0, maximum-scale=1.0, minimum-scale=1.0, user-scalable=no, viewport-fit=cover';
	if (/<meta\b[^>]*\bname=["']viewport["'][^>]*>/i.test(html)) {
		return html.replace(/<meta\b[^>]*\bname=["']viewport["'][^>]*>/i, `<meta name="viewport" content="${locked}">`);
	}
	return html.replace(/<head\b[^>]*>/i, match => `${match}\n\t<meta name="viewport" content="${locked}">`);
}

/** 请求语言：显式 `?lang=` 优先，其次 Accept-Language 中第一个受支持语言，最后回退英文。 */
function requestLocale(ctx: HttpContext): Locale | undefined {
	const explicit = ctx.query.get('lang');
	if (explicit) {
		return resolveLocale(explicit);
	}
	const header = ctx.headers['accept-language'];
	const raw = Array.isArray(header) ? header[0] : header;
	if (typeof raw === 'string') {
		for (const part of raw.split(',')) {
			const tag = (part.split(';')[0] ?? '').trim();
			const lower = tag.toLowerCase();
			if (lower === 'zh' || lower.startsWith('zh-') || lower === 'es' || lower.startsWith('es-') || lower === 'en' || lower.startsWith('en-')) {
				return resolveLocale(tag);
			}
		}
	}
	return undefined;
}

/** 在同步构建页面前应用本次请求的语言（中间没有 await，保证并发请求不会串语言）。 */
function applyRequestLocale(ctx: HttpContext): Locale {
	const locale = requestLocale(ctx);
	if (locale !== undefined) {
		setLocale(locale);
	}
	return currentLocale();
}

/** 把值安全地内联进 `<script>`：`<` 转义为 `\u003c`，防止 `</script>` 提前闭合。 */
function jsonForScript(value: unknown): string {
	return JSON.stringify(value).replace(/</g, '\\u003c');
}

function asset(ctx: HttpContext, pathName: string): string {
	return prefixed(ctx, `/assets/${pathName}`);
}

function fileUrl(ctx: HttpContext, filePath: string): string {
	return prefixed(ctx, `/file?path=${encodeURIComponent(filePath)}`);
}

function titleOf(filePath: string, pathOps: StandaloneRuntime['pathOps']): string {
	return pathOps.basename(filePath) || filePath;
}

/** 目录内容服务地址（供 HTML 视图 `<base>` 解析相对资源）。目录编码进路径段，相对 URL 不会丢目录。 */
function dirBaseUrl(ctx: HttpContext, directory: string): string {
	return prefixed(ctx, `/dir/${encodeURIComponent(directory)}/`);
}

function viewUrl(ctx: HttpContext, filePath: string, kind: string): string {
	let extra = '';
	const lang = ctx.query.get('lang');
	if (lang) {
		extra += `&lang=${encodeURIComponent(lang)}`;
	}
	const theme = ctx.query.get('theme');
	if (theme === 'dark' || theme === 'light') {
		extra += `&theme=${theme}`;
	}
	return prefixed(ctx, `/view?path=${encodeURIComponent(filePath)}&view=${encodeURIComponent(kind)}&root=${encodeURIComponent(ctx.realRoot)}${extra}`);
}

async function readText(runtime: StandaloneRuntime, filePath: string): Promise<string> {
	return runtime.fileSystem.readText(filePath);
}

/** 只读预览前缀：复用 application/readonly 的 BOM 解码 + 字节/行截断，端口注入独立端文件系统。 */
async function readTextPrefix(ctx: HttpContext, filePath: string, maxBytes: number, maxLines: number) {
	const reader: TextPrefixReader = {
		async read(fsPath, limit) {
			const stat = await ctx.runtime.fileSystem.stat(fsPath);
			const bytes = await ctx.runtime.fileSystem.readFile(fsPath);
			return { totalBytes: stat.size, bytes: bytes.subarray(0, Math.min(bytes.length, limit)) };
		},
	};
	return new ReadTextPreview(reader).execute(filePath, maxBytes, maxLines);
}

async function renderMarkdown(ctx: HttpContext, filePath: string): Promise<HttpResponse> {
	const text = await readText(ctx.runtime, filePath);
	const mdDirectory = ctx.runtime.pathOps.dirname(filePath);
	const base = basePathOf(ctx);
	const bodyHtml = renderMarkdownText(text, src => resolveMarkdownAsset(src, mdDirectory, ctx.runtime.pathOps, base));
	const explicitTheme = ctx.query.get('theme');
	const themeMode = explicitTheme === 'dark' ? 'dark' : explicitTheme === 'light' ? 'light' : DEFAULT_MARKDOWN_THEME_MODE;
	const hasMermaid = /class="mermaid"/.test(bodyHtml);
	const mermaidParam = ctx.query.get('mermaidTheme');
	const mermaidTheme = isMarkdownMermaidTheme(mermaidParam) ? mermaidParam : DEFAULT_MARKDOWN_MERMAID_THEME;
	applyRequestLocale(ctx);
	const n = nonce();
	const page = renderMarkdownPage({
		title: titleOf(filePath, ctx.runtime.pathOps),
		csp: standaloneStrictCsp(n),
		nonce: n,
		contributionStyles: [],
		contributionScripts: [],
		runtimeScript: asset(ctx, 'markdown.js'),
		runtimeStyle: asset(ctx, 'markdown.css'),
		mermaidScript: hasMermaid ? asset(ctx, 'mermaid-lib.js') : undefined,
		bodyHtml,
		config: { tocEnabled: true, tocDepth: 6, builtinMermaid: hasMermaid },
		typography: {},
		themeMode,
		mermaidTheme,
	});
	return htmlResponse(200, injectBridge(ctx, page, n));
}

async function renderImage(ctx: HttpContext, filePath: string): Promise<HttpResponse> {
	const format = filePath.toLowerCase().split('.').pop() ?? '';
	applyRequestLocale(ctx);
	const n = nonce();
	return htmlResponse(200, renderImagePage({
		title: titleOf(filePath, ctx.runtime.pathOps),
		csp: imageContentSecurityPolicy("'self'", n),
		nonce: n,
		imageSrc: fileUrl(ctx, filePath),
		runtimeScript: asset(ctx, 'image.js'),
		runtimeStyle: asset(ctx, 'image.css'),
		config: { wheelZoom: true, wheelStep: 1.1, dragButton: 'right' },
		format,
	}));
}

async function renderVideo(ctx: HttpContext, filePath: string): Promise<HttpResponse> {
	const format = filePath.toLowerCase().split('.').pop() ?? '';
	applyRequestLocale(ctx);
	const n = nonce();
	return htmlResponse(200, renderVideoPage({
		title: titleOf(filePath, ctx.runtime.pathOps),
		csp: videoContentSecurityPolicy("'self'", n),
		nonce: n,
		videoSrc: fileUrl(ctx, filePath),
		runtimeScript: asset(ctx, 'video.js'),
		runtimeStyle: asset(ctx, 'video.css'),
		format,
	}));
}

function isRelativeResource(value: string): boolean {
	const v = value.trim();
	if (!v || v.startsWith('#') || v.startsWith('//') || v.startsWith('/') || v.startsWith('\\')) {
		return false;
	}
	return !/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(v);
}

async function readResourceData(ctx: HttpContext, directory: string, relative: string, mimeOverride?: string): Promise<{ text: string; dataUrl: string; path: string } | undefined> {
	try {
		const withoutQuery = relative.replace(/[?#].*$/, '');
		let decoded = withoutQuery;
		try {
			decoded = decodeURIComponent(withoutQuery);
		} catch {
			/* 保留原始相对路径 */
		}
		const target = ctx.runtime.pathOps.join(directory, decoded.replace(/\\/g, '/'));
		const allowed = await resolveAllowedPath(ctx.runtime, ctx.roots, target);
		const info = await ctx.runtime.fileSystem.stat(allowed);
		if (info.isDirectory || info.size > MAX_INLINE_RESOURCE_BYTES) {
			return undefined;
		}
		const bytes = await ctx.runtime.fileSystem.readFile(allowed);
		if (bytes.byteLength > MAX_INLINE_RESOURCE_BYTES) {
			return undefined;
		}
		const mime = mimeOverride ?? mimeForPath(allowed);
		return {
			text: new TextDecoder('utf-8').decode(bytes),
			dataUrl: `data:${mime};base64,${Buffer.from(bytes).toString('base64')}`,
			path: allowed,
		};
	} catch {
		return undefined;
	}
}

async function replaceAsync(source: string, pattern: RegExp, replacer: (...args: string[]) => Promise<string>): Promise<string> {
	const matches = [...source.matchAll(pattern)];
	if (matches.length === 0) {
		return source;
	}
	const replacements = new Map<number, string>();
	for (const match of matches) {
		if (match.index === undefined) {
			continue;
		}
		replacements.set(match.index, await replacer(...(match as unknown as string[])));
	}
	let out = '';
	let last = 0;
	for (const match of matches) {
		if (match.index === undefined) {
			continue;
		}
		out += source.slice(last, match.index) + (replacements.get(match.index) ?? match[0]);
		last = match.index + match[0].length;
	}
	return out + source.slice(last);
}

const MAX_INLINE_DEPTH = 4;

async function inlineCss(ctx: HttpContext, css: string, baseDir: string, depth = 0): Promise<string> {
	if (depth > MAX_INLINE_DEPTH) {
		return css;
	}
	let out = await replaceAsync(css, /(@import\s+)(?:url\(\s*)?(["']?)([^"')\s;]+)\2\s*\)?(\s*[^;]*);/gi, async (whole, prefix, _quote, value, condition) => {
		if (!isRelativeResource(value ?? '')) {
			return whole;
		}
		const imported = await readResourceData(ctx, baseDir, value ?? '', 'text/css; charset=utf-8');
		if (!imported) {
			return whole;
		}
		const processed = await inlineCss(ctx, imported.text, ctx.runtime.pathOps.dirname(imported.path), depth + 1);
		const dataUrl = `data:text/css;base64,${Buffer.from(processed).toString('base64')}`;
		return `${prefix}url("${dataUrl}")${condition ?? ''};`;
	});
	out = await replaceAsync(out, /url\(\s*(?:"([^"]*)"|'([^']*)'|([^"')\s]+))\s*\)/gi, async (whole, doubleQuoted, singleQuoted, bare) => {
		const value = String(doubleQuoted ?? singleQuoted ?? bare ?? '');
		if (!isRelativeResource(value)) {
			return whole;
		}
		const asset = await readResourceData(ctx, baseDir, value);
		return asset ? `url("${asset.dataUrl}")` : whole;
	});
	return out;
}

/** 把 ES module 里的相对静态/动态 import/export specifier 递归替换成 data URL，保留模块语义。 */
async function inlineModuleImports(ctx: HttpContext, js: string, baseDir: string, depth = 0): Promise<string> {
	if (depth > MAX_INLINE_DEPTH) {
		return js;
	}
	const rewrite = async (source: string, pattern: RegExp): Promise<string> => replaceAsync(source, pattern, async (whole, prefix, quote, spec) => {
		if (!isRelativeResource(spec ?? '')) {
			return whole;
		}
		const mod = await readResourceData(ctx, baseDir, spec ?? '', 'text/javascript; charset=utf-8');
		if (!mod) {
			return whole;
		}
		const processed = await inlineModuleImports(ctx, mod.text, ctx.runtime.pathOps.dirname(mod.path), depth + 1);
		const dataUrl = `data:text/javascript;base64,${Buffer.from(processed).toString('base64')}`;
		return `${prefix}${quote}${dataUrl}${quote}`;
	});
	let out = js;
	out = await rewrite(out, /(\bimport\b[^;]*?\bfrom\s*)(["'])(\.[^"']+)\2/g);
	out = await rewrite(out, /(\bexport\b[^;]*?\bfrom\s*)(["'])(\.[^"']+)\2/g);
	out = await rewrite(out, /(\bimport\s+)(["'])(\.[^"']+)\2/g);
	out = await rewrite(out, /(\bimport\s*\(\s*)(["'])(\.[^"']+)\2/g);
	return out;
}

/** 只改写一个标签上的属性值，保留标签其余属性（defer/async/type/media/title 等）与数据 URL 语义。 */
async function rewriteTagAttr(ctx: HttpContext, tag: string, attr: string, resolver: (value: string) => Promise<string | undefined>): Promise<string> {
	const pattern = new RegExp(`((?:^|\\s)${attr}\\s*=\\s*)(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, 'i');
	const match = pattern.exec(tag);
	if (!match || match.index === undefined) {
		return tag;
	}
	const value = match[2] ?? match[3] ?? match[4] ?? '';
	const rewritten = await resolver(value);
	if (rewritten === undefined) {
		return tag;
	}
	return `${tag.slice(0, match.index)}${match[1]}"${rewritten}"${tag.slice(match.index + match[0].length)}`;
}

/** srcset 候选分隔符是逗号；data: URL 内的逗号不能拆（候选只有在无空白的数据 URL 内才允许含逗号）。 */
function splitSrcsetCandidates(value: string): string[] {
	const parts: string[] = [];
	let start = 0;
	for (let i = 0; i < value.length; i++) {
		if (value[i] !== ',') {
			continue;
		}
		const segment = value.slice(start, i);
		const trimmed = segment.trimStart();
		if (/^data:/i.test(trimmed) && !/\s/.test(trimmed)) {
			continue;
		}
		parts.push(segment);
		start = i + 1;
	}
	parts.push(value.slice(start));
	return parts;
}

async function rewriteSrcset(ctx: HttpContext, tag: string, directory: string): Promise<string> {
	return rewriteTagAttr(ctx, tag, 'srcset', async (value) => {
		const candidates = splitSrcsetCandidates(value).filter(part => part.trim() !== '');
		if (candidates.length === 0) {
			return undefined;
		}
		let changed = false;
		const out: string[] = [];
		for (const candidate of candidates) {
			const parts = candidate.trim().split(/\s+/);
			const url = parts[0] ?? '';
			if (isRelativeResource(url)) {
				const asset = await readResourceData(ctx, directory, url);
				if (asset) {
					changed = true;
					parts[0] = asset.dataUrl;
				}
			}
			out.push(parts.join(' '));
		}
		return changed ? out.join(', ') : undefined;
	});
}

/**
 * DSH 沙箱 HTML 视图：iframe 没有 allow-same-origin，无法带 DSH 会话加载站内资源；
 * 渲染前把相对 `<link rel=stylesheet>` / `<script src>` / `<img src/srcset>` 与 CSS
 * `@import`/`url()` 内联为 data URL（保留原标签属性、defer/async/module 语义），页面不再向 DSH
 * 发起子资源请求，只保留沙箱脚本执行。
 */
async function inlineHtmlResources(ctx: HttpContext, html: string, directory: string): Promise<string> {
	let out = await replaceAsync(html, /<link\b(?:[^>"']|"[^"]*"|'[^']*')*>/gi, async (tag) => {
		if (!/\brel\s*=\s*["']?stylesheet/i.test(tag)) {
			return tag;
		}
		return rewriteTagAttr(ctx, tag, 'href', async (href) => {
			if (!isRelativeResource(href)) {
				return undefined;
			}
			const css = await readResourceData(ctx, directory, href, 'text/css; charset=utf-8');
			if (!css) {
				return undefined;
			}
			const processed = await inlineCss(ctx, css.text, ctx.runtime.pathOps.dirname(css.path));
			return `data:text/css;base64,${Buffer.from(processed).toString('base64')}`;
		});
	});
	out = await replaceAsync(out, /<script\b(?:[^>"']|"[^"]*"|'[^']*')*>/gi, async (tag) => {
		const isModule = /\btype\s*=\s*["']?module\b/i.test(tag);
		return rewriteTagAttr(ctx, tag, 'src', async (src) => {
			if (!isRelativeResource(src)) {
				return undefined;
			}
			const js = await readResourceData(ctx, directory, src, 'text/javascript; charset=utf-8');
			if (!js) {
				return undefined;
			}
			const processed = isModule
				? await inlineModuleImports(ctx, js.text, ctx.runtime.pathOps.dirname(js.path))
				: js.text.replace(/<\/script/gi, '<\\/script');
			return `data:text/javascript;base64,${Buffer.from(processed).toString('base64')}`;
		});
	});
	out = await replaceAsync(out, /<script\b((?:[^>"']|"[^"]*"|'[^']*')*)>([\s\S]*?)<\/script>/gi, async (whole, attrs, body) => {
		if (/\bsrc\s*=/i.test(attrs ?? '') || !/\btype\s*=\s*["']?module\b/i.test(attrs ?? '')) {
			return whole;
		}
		const processed = await inlineModuleImports(ctx, body ?? '', directory);
		return `<script${attrs ?? ''}>${processed.replace(/<\/script/gi, '<\\/script')}</script>`;
	});
	out = await replaceAsync(out, /<(?:img|source)\b(?:[^>"']|"[^"]*"|'[^']*')*>/gi, async (tag) => {
		let next = await rewriteTagAttr(ctx, tag, 'src', async (src) => {
			if (!isRelativeResource(src)) {
				return undefined;
			}
			const asset = await readResourceData(ctx, directory, src);
			return asset?.dataUrl;
		});
		if (/\bsrcset\s*=/i.test(next)) {
			next = await rewriteSrcset(ctx, next, directory);
		}
		return next;
	});
	out = await replaceAsync(out, /<style\b((?:[^>"']|"[^"]*"|'[^']*')*)>([\s\S]*?)<\/style>/gi, async (whole, attrs, css) => {
		return `<style${attrs ?? ''}>${await inlineCss(ctx, css ?? '', directory)}</style>`;
	});
	return out;
}

async function renderHtml(ctx: HttpContext, filePath: string): Promise<HttpResponse> {
	const text = await readText(ctx.runtime, filePath);
	const directory = ctx.runtime.pathOps.dirname(filePath);
	const n = nonce();
	if (ctx.config.sandboxHtml) {
		const inlined = await inlineHtmlResources(ctx, text, directory);
		applyRequestLocale(ctx);
		const messageQuery = new URLSearchParams();
		const lang = ctx.query.get('lang');
		const theme = ctx.query.get('theme');
		if (lang) {messageQuery.set('lang', lang);}
		if (theme === 'light' || theme === 'dark') {messageQuery.set('theme', theme);}
		const messageQueryString = messageQuery.toString();
		const page = buildHtmlFromSource(inlined, {
			cspSource: "'self'",
			rewriteVscodeLinks: false,
		});
		// The inner page keeps a tiny postMessage link bridge only. It runs in
		// an opaque origin, so it cannot read cookies or call Wispkit's API as
		// the app origin; relative links are resolved by the parent through the
		// normal message handler.
		return htmlResponse(200, renderSandboxedHtmlPage({
			title: titleOf(filePath, ctx.runtime.pathOps),
			language: currentLocale(),
			html: injectInlineHtmlLinkBridge(page),
			basePath: basePathOf(ctx),
			pagePath: filePath,
			messageQuery: messageQueryString ? `?${messageQueryString}` : '',
		}));
	}
	if (ctx.config.inlineHtml) {
		const inlined = await inlineHtmlResources(ctx, text, directory);
		applyRequestLocale(ctx);
		const page = buildHtmlFromSource(inlined, {
			cspSource: "'self'",
			// 沙箱没有 VS Code command URI 处理器；保留原始 href，由下面的链接路由发给 DSH 宿主在 IDE 内打开。
			rewriteVscodeLinks: false,
		});
		// 沙箱 iframe 不注入需要 DSH 会话的桥，也不加载页面级 html.js；改用 postMessage 链接桥。
		return htmlResponse(200, injectInlineHtmlLinkBridge(page));
	}
	applyRequestLocale(ctx);
	const page = buildHtmlFromSource(text, {
		baseHref: dirBaseUrl(ctx, directory),
		cspSource: "'self'",
		scriptSrc: asset(ctx, 'html.js'),
		rewriteVscodeLinks: false,
	});
	return htmlResponse(200, injectBridge(ctx, page, n));
}

/** 沙箱 HTML 的链接桥：捕获点击后 postMessage 给父级 DSH Client（不能用 fetch/会话 API）。 */
function injectInlineHtmlLinkBridge(html: string): string {
	const script = `<script data-wispkit-inline-links="1">\n(function () {\n\tdocument.addEventListener('click', function (event) {\n\t\tif (event.defaultPrevented || (typeof event.button === 'number' && event.button !== 0)) return;\n\t\tvar node = event.target;\n\t\twhile (node && !(node.tagName && node.tagName.toLowerCase() === 'a')) node = node.parentNode;\n\t\tif (!node || typeof node.getAttribute !== 'function') return;\n\t\tvar href = String(node.getAttribute('href') || node.getAttribute('xlink:href') || '').trim();\n\t\tif (!href || href.charAt(0) === '#' || /^(javascript|data|blob|about|vbscript):/i.test(href)) return;\n\t\tevent.preventDefault();\n\t\tevent.stopPropagation();\n\t\ttry { window.parent.postMessage({ source: 'wispkit-dsh', type: 'openLink', href: href }, '*'); } catch (e) {}\n\t}, false);\n})();\n</script>`;
	// 放到 <head> 最前，避免在可见浏览器里点击早于 body 末尾内联脚本执行而漏拦。
	return injectIntoHead(html, script);
}

async function renderReadonly(ctx: HttpContext, filePath: string): Promise<HttpResponse> {
	const preview = await readTextPrefix(ctx, filePath, 65536, 800);
	applyRequestLocale(ctx);
	const n = nonce();
	return htmlResponse(200, renderReadonlyPage({
		title: titleOf(filePath, ctx.runtime.pathOps),
		csp: standaloneStrictCsp(n),
		nonce: n,
		text: preview.text,
		totalBytes: preview.totalBytes,
		shownLines: preview.shownLines,
		truncated: preview.truncated,
		// 独立端没有原生编辑器可解锁，不渲染 VS Code 专用的「解锁编辑」按钮。
		allowUnlock: false,
		runtimeScript: asset(ctx, 'readonly.js'),
		runtimeStyle: asset(ctx, 'readonly.css'),
	}));
}

async function renderBinary(ctx: HttpContext, filePath: string): Promise<HttpResponse> {
	applyRequestLocale(ctx);
	const kind = binaryKindForPath(filePath) ?? 'lnk';
	const title = titleOf(filePath, ctx.runtime.pathOps);
	const n = nonce();
	const base = {
		title,
		// 独立端桥接脚本经 fetch('/api/message') 回传消息，CSP 必须放行同源 connect-src。
		csp: `${binaryContentSecurityPolicy("'self'", n)} connect-src 'self';`,
		nonce: n,
		runtimeScript: asset(ctx, 'binary.js'),
		runtimeStyle: asset(ctx, 'binary.css'),
		kind: kind as 'lnk' | 'pe',
		subtitle: '',
		sections: [],
		notices: [],
	};

	let bytes: Uint8Array;
	try {
		const stat = await ctx.runtime.fileSystem.stat(filePath);
		if (stat.size > MAX_BINARY_BYTES) {
			return htmlResponse(200, renderBinaryPage({
				...base,
				subtitle: '文件太大',
				error: `文件 ${stat.size} 字节，超过 ${MAX_BINARY_BYTES} 字节的解析上限。`,
			}));
		}
		bytes = await ctx.runtime.fileSystem.readFile(filePath);
	} catch (error) {
		return htmlResponse(200, renderBinaryPage({
			...base,
			subtitle: '无法读取',
			error: error instanceof Error ? error.message : String(error),
		}));
	}

	if (kind === 'lnk') {
		const parsed = new ParseShellLink().execute(bytes);
		if (!parsed.ok) {
			return htmlResponse(200, renderBinaryPage({ ...base, subtitle: '不是可识别的 Windows 快捷方式', error: parsed.error }));
		}
		applyRequestLocale(ctx);
		const described = describeShellLink(parsed.value, undefined, { allowEdit: true, platform: ctx.config.platform });
		return htmlResponse(200, renderBinaryPage({ ...base, subtitle: described.subtitle, sections: described.sections, notices: described.notices, form: described.form }));
	}

	const parsed = new ParseExecutable().execute(bytes);
	if (!parsed.ok) {
		return htmlResponse(200, renderBinaryPage({ ...base, subtitle: '不是可识别的 PE 可执行文件', error: parsed.error }));
	}
	applyRequestLocale(ctx);
	const described = describeExecutable(parsed.value);
	return htmlResponse(200, renderBinaryPage({ ...base, subtitle: described.subtitle, sections: described.sections, notices: described.notices }));
}

async function renderGraph3d(ctx: HttpContext, filePath: string): Promise<HttpResponse> {
	const kind = graphSourceKind(filePath);
	const text = await readText(ctx.runtime, filePath);
	const elements = kind ? await attachNodeImages(extractElementsForSource(kind, text, titleOf(filePath, ctx.runtime.pathOps)), {
		baseDir: ctx.runtime.pathOps.dirname(filePath),
		pathOps: ctx.runtime.pathOps,
		async stat(fsPath) {
			try {
				const allowed = await resolveAllowedPath(ctx.runtime, ctx.roots, fsPath);
				const s = await ctx.runtime.fileSystem.stat(allowed);
				return { size: s.size };
			} catch {
				return undefined;
			}
		},
		async read(fsPath) {
			try {
				const allowed = await resolveAllowedPath(ctx.runtime, ctx.roots, fsPath);
				return await ctx.runtime.fileSystem.readFile(allowed);
			} catch {
				return undefined;
			}
		},
	}) : [];
	applyRequestLocale(ctx);
	const n = nonce();
	return htmlResponse(200, renderGraph3dPage({
		title: `3D 可视化浏览：${titleOf(filePath, ctx.runtime.pathOps)}`,
		csp: standaloneStrictCsp(n),
		nonce: n,
		runtimeScript: asset(ctx, 'graph3d.js'),
		runtimeStyle: asset(ctx, 'graph3d.css'),
		payload: { fileName: titleOf(filePath, ctx.runtime.pathOps), filePath, elements },
	}));
}

async function renderXamlView(ctx: HttpContext, filePath: string): Promise<HttpResponse> {
	const code = await readText(ctx.runtime, filePath);
	const language = filePath.toLowerCase().endsWith('.xaml.cs') ? 'csharp' : 'xaml';
	const n = nonce();
	const rendered = await renderXamlText(ctx, { filePath, code });
	const result: XamlRenderResult = rendered.result;
	const imageSrc = rendered.imageSrc;

	applyRequestLocale(ctx);
	return htmlResponse(200, renderXamlPage({
		title: titleOf(filePath, ctx.runtime.pathOps),
		csp: standaloneStrictCsp(n),
		nonce: n,
		runtimeScript: asset(ctx, 'xaml.js'),
		runtimeStyle: asset(ctx, 'xaml.css'),
		code,
		language,
		imageSrc,
		result,
		config: { wheelStep: 1.1, dragButton: 'right', codeVisible: true, codeWidth: 460 },
	}));
}

async function renderMermaid(ctx: HttpContext, filePath: string): Promise<HttpResponse> {
	const source = await readText(ctx.runtime, filePath);
	const title = titleOf(filePath, ctx.runtime.pathOps);
	const n = nonce();
	const explicitTheme = ctx.query.get('theme');
	const theme = explicitTheme === 'dark' ? 'dark' : explicitTheme === 'light' ? 'light' : 'auto';
	applyRequestLocale(ctx);
	return htmlResponse(200, renderStandaloneMermaidPage({
		title,
		fileName: title,
		filePath,
		source,
		csp: `default-src 'none'; script-src 'self' 'nonce-${n}'; style-src 'self' 'unsafe-inline'; img-src data: 'self'; font-src 'self' data:;`,
		nonce: n,
		theme,
		runtimeScript: asset(ctx, 'mmd.js'),
		runtimeStyle: asset(ctx, 'mmd.css'),
		mermaidScript: asset(ctx, 'mermaid-lib.js'),
		view3dHref: viewUrl(ctx, filePath, 'graph3d'),
	}));
}

async function renderStorage(ctx: HttpContext): Promise<HttpResponse> {
	const listing = await ctx.runtime.listStorage.execute();
	const n = nonce();
	const base = basePathOf(ctx);
	const root = ctx.realRoot;
	const html = `<!DOCTYPE html>
<html lang="zh-cn" data-theme="auto">
<head>
	<meta charset="UTF-8">
	<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'nonce-${n}'; style-src 'unsafe-inline'; connect-src 'self';">
	<title>存储器 · 资源树</title>
	<style>
		body { margin: 0; padding: 16px; background: var(--vscode-editor-background, #1e1e1e); color: var(--vscode-foreground, #cccccc); font-family: sans-serif; }
		h2 { font-size: 15px; border-bottom: 1px solid var(--vscode-panel-border, #333); padding-bottom: 6px; }
		.device { margin-bottom: 12px; padding: 10px; border: 1px solid var(--vscode-panel-border, #333); border-radius: 4px; }
		.device-name { font-weight: 600; margin-bottom: 4px; }
		.mount { padding: 2px 0 2px 16px; color: var(--vscode-descriptionForeground, #9d9d9d); }
		.info { padding: 2px 0 2px 16px; font-size: 12px; }
		.tree-node { margin: 2px 0; padding: 3px 6px; border: 1px solid var(--vscode-panel-border, #333); border-radius: 3px; }
		.tree-node .row { display: flex; align-items: center; gap: 4px; }
		.tree-node .name { flex: 1; }
		.tree-node .children { margin-left: 16px; }
		button { background: var(--vscode-button-background, #0e639c); color: var(--vscode-button-foreground, #fff); border: 0; padding: 2px 7px; margin-left: 3px; border-radius: 2px; cursor: pointer; font-size: 11px; }
		button.danger { background: #a1260d; }
		input, textarea { background: var(--vscode-input-background, #3c3c3c); color: var(--vscode-input-foreground, #ccc); border: 1px solid var(--vscode-input-border, #333); padding: 3px 6px; }
		.toolbar { display: flex; gap: 6px; margin: 8px 0; flex-wrap: wrap; align-items: center; }
	</style>
</head>
<body>
	<h2>存储器</h2>
	<div id="devices"></div>
	<h2>资源树</h2>
	<div class="toolbar">
		<input id="new-name" placeholder="名称" size="12">
		<input id="new-path" placeholder="文件夹路径（可留空=分组）" size="28">
		<button id="add-root">添加</button>
		<button id="refresh-tree">刷新</button>
		<button id="compare-browse">对比浏览</button>
		<button id="open-storage">打开资源树 JSON</button>
		<button id="export">导出 JSON</button>
	</div>
	<div class="toolbar">
		<textarea id="import-text" placeholder="粘贴资源树 JSON" rows="3" cols="50"></textarea>
		<button id="import-replace">导入替换</button>
		<button id="import-merge">导入合并</button>
	</div>
	<div id="import-warn" style="color:#cca700"></div>
	<div id="resource-tree"></div>
	<script nonce="${n}">
	const base = ${jsonForScript(base)};
	const root = ${jsonForScript(root)};
	const devices = ${jsonForScript(listing.devices)};
	const devEl = document.getElementById('devices');
	function rootQuery() { return root ? '?root=' + encodeURIComponent(root) : ''; }
	function viewHref(path, view) {
		return base + '/view?path=' + encodeURIComponent(path) + (view ? '&view=' + encodeURIComponent(view) : '') + (root ? '&root=' + encodeURIComponent(root) : '');
	}
	async function hostMsg(body) {
		const res = await fetch(base + '/api/message' + rootQuery(), { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
		return res.json();
	}
	function addActionButton(parent, label, onClick, title) {
		const btn = document.createElement('button');
		btn.textContent = label;
		btn.type = 'button';
		if (title) btn.title = title;
		btn.addEventListener('click', onClick);
		parent.appendChild(btn);
		return btn;
	}
	function node(type, name, sizeText, tooltip, mountPath) {
		const el = document.createElement('div');
		el.className = type;
		const text = document.createElement('span');
		text.textContent = name + (sizeText ? ' · ' + sizeText : '');
		el.appendChild(text);
		if (tooltip) el.title = tooltip;
		if (mountPath) {
			addActionButton(el, '浏览', () => { location.href = viewHref(mountPath, 'subtree'); }, '浏览文件夹');
			addActionButton(el, '复制路径', () => { void hostMsg({ type: 'wispkit.media.copyPath', path: mountPath }); }, '复制路径');
			addActionButton(el, '资源管理器', () => { void hostMsg({ type: 'wispkit.subtree.fileAction', action: 'wispkit.subtree.openInSystemExplorer', paths: [mountPath], path: mountPath }); }, '在系统资源管理器中打开');
		}
		return el;
	}
	for (const device of devices) {
		const d = document.createElement('div'); d.className = 'device';
		const name = document.createElement('div'); name.className = 'device-name'; name.textContent = device.name || device.id;
		d.appendChild(name);
		for (const child of (device.children || [])) {
			if (child.storageMount === true || child.type === 'mount') { d.appendChild(node('mount', child.name || child.path || '', child.sizeText, child.tooltipText, child.path || '')); }
			else if (child.type === 'storageInfo' || child.type === 'info') { d.appendChild(node('info', child.name || child.description || '', child.sizeText || child.description, child.tooltipText || child.tooltip, '')); }
		}
		devEl.appendChild(d);
	}

	const rt = document.getElementById('resource-tree');
	const warnEl = document.getElementById('import-warn');
	async function api(action, extra) {
		const res = await fetch(base + '/api/resource-tree' + rootQuery(), { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(Object.assign({ action }, extra || {})) });
		return res.json();
	}
	function nodeRow(n) {
		const row = document.createElement('div'); row.className = 'row';
		const label = document.createElement('span'); label.className = 'name'; label.textContent = (n.type === 'folder' ? '📁 ' : '📦 ') + n.name + (n.type === 'folder' ? ' — ' + n.path : '');
		row.appendChild(label);
		if (n.type === 'folder' && n.path) {
			addActionButton(row, '浏览', () => { location.href = viewHref(n.path, 'subtree'); }, '浏览文件夹');
			addActionButton(row, '复制路径', () => { void hostMsg({ type: 'wispkit.media.copyPath', path: n.path }); }, '复制路径');
			addActionButton(row, '资源管理器', () => { void hostMsg({ type: 'wispkit.subtree.fileAction', action: 'wispkit.subtree.openInSystemExplorer', paths: [n.path], path: n.path }); }, '在系统资源管理器中打开');
		}
		const rename = document.createElement('button'); rename.textContent = '改名'; rename.addEventListener('click', async () => { const v = prompt('新名称', n.name); if (v) { await api('rename', { id: n.id, name: v }); loadTree(); } });
		const up = document.createElement('button'); up.textContent = '↑'; up.addEventListener('click', async () => { await api('moveUp', { id: n.id }); loadTree(); });
		const down = document.createElement('button'); down.textContent = '↓'; down.addEventListener('click', async () => { await api('moveDown', { id: n.id }); loadTree(); });
		const addChild = document.createElement('button'); addChild.textContent = '+子'; addChild.addEventListener('click', async () => { const v = prompt('子节点名称'); const p = prompt('子文件夹路径（留空=分组）', ''); if (v) { await api(p ? 'addFolder' : 'addGroup', { parentId: n.id, name: v, path: p || '' }); loadTree(); } });
		const del = document.createElement('button'); del.textContent = '删除'; del.className = 'danger'; del.addEventListener('click', async () => { await api('remove', { id: n.id }); loadTree(); });
		row.append(rename, up, down, addChild, del);
		return row;
	}
	function renderNode(n) {
		const box = document.createElement('div'); box.className = 'tree-node';
		box.appendChild(nodeRow(n));
		if (n.children && n.children.length) {
			const kids = document.createElement('div'); kids.className = 'children';
			for (const child of n.children) kids.appendChild(renderNode(child));
			box.appendChild(kids);
		}
		return box;
	}
	let storageFile = '';
	async function loadTree() {
		const res = await fetch(base + '/api/resource-tree' + rootQuery());
		const data = await res.json();
		rt.textContent = '';
		storageFile = typeof data.file === 'string' ? data.file : '';
		const store = data.store || { roots: [] };
		for (const n of (store.roots || [])) rt.appendChild(renderNode(n));
	}
	document.getElementById('add-root').addEventListener('click', async () => {
		const name = document.getElementById('new-name').value.trim();
		const p = document.getElementById('new-path').value.trim();
		if (!name) return;
		await api(p ? 'addFolder' : 'addGroup', { name, path: p });
		document.getElementById('new-name').value = ''; document.getElementById('new-path').value = '';
		loadTree();
	});
	document.getElementById('refresh-tree').addEventListener('click', () => loadTree());
	document.getElementById('compare-browse').addEventListener('click', () => { location.href = viewHref(root, 'compare'); });
	document.getElementById('open-storage').addEventListener('click', () => { if (storageFile) location.href = viewHref(storageFile, 'readonly'); });
	document.getElementById('export').addEventListener('click', async () => {
		const data = await api('export', {});
		const blob = new Blob([data.text], { type: 'application/json' });
		const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'resource-tree.json'; a.click();
	});
	async function doImport(mode) {
		const text = document.getElementById('import-text').value.trim();
		if (!text) return;
		const data = await api('import', { text, mode });
		if (data.error) { warnEl.textContent = data.error; return; }
		warnEl.textContent = data.warnings && data.warnings.length ? ('导入警告：' + data.warnings.join('；')) : '';
		loadTree();
	}
	document.getElementById('import-replace').addEventListener('click', () => doImport('replace'));
	document.getElementById('import-merge').addEventListener('click', () => doImport('merge'));
	loadTree();
	</script>
</body>
</html>`;
	return htmlResponse(200, html);
}

/** 独立 Web / DSH 子树与对比共用的右键/操作栏命令表（与 VS Code 扩展的文件命令对齐，去掉 VS Code 专属入口）。 */
function standaloneTreeCommands(ctx: HttpContext): ExplorerCommand[] {
	const isDsh = Boolean(basePathOf(ctx));
	const android = isAndroidShell(ctx);
	const openLabel = isDsh ? '在 IDE 中打开' : '在 Wispkit 中打开';
	const raw = [
		...NATIVE_FILE_COMMANDS.filter(command => command.id !== 'wispkit.subtree.compare'
			&& (command.id !== 'wispkit.subtree.openInTerminal' || isDsh)
			// Android has no system terminal / system file explorer. Keep
			// "openDefault" (native bridge) and "openInVSCode" (relabelled).
			&& (!android || (command.id !== 'wispkit.subtree.openInSystemExplorer'
				&& command.id !== 'wispkit.subtree.openInTerminal'
				&& command.id !== 'wispkit.subtree.systemTerminal'))),
		...BUILTIN_EXPLORER_COMMANDS.filter(command => command.id === 'copyFilePath' || command.id === 'copyRelativeFilePath'),
	].map(command => {
		if (command.id === 'wispkit.subtree.openInVSCode') {
			return { ...command, label: openLabel, disabledReason: '请在子树里选中一个条目' };
		}
		if (command.id === 'wispkit.subtree.openInTerminal') {
			return { ...command, label: '在内置终端中打开', disabledReason: '请在子树里选中一个条目' };
		}
		return command;
	});
	const withTerminals = withSystemTerminalChildren(raw, android ? [] : systemTerminalOptions(ctx.config.platform));
	return localizeCommands(android ? withTerminals.filter(command => command.id !== 'wispkit.subtree.systemTerminal') : withTerminals, currentLocale()).map(command => ({
		id: command.id,
		label: command.label,
		kind: command.kind,
		source: command.source,
		group: command.group,
		groupLabel: command.groupLabel,
		icon: command.icon,
		appliesTo: command.appliesTo,
		disabledReason: command.disabledReason,
		children: command.children,
	})) as ExplorerCommand[];
}

function subtreeConfig(ctx: HttpContext, filePath: string) {
	const columns: readonly ColumnId[] = ['name', 'size', 'type', 'mtime'];
	return {
		rootPath: filePath,
		rootName: titleOf(filePath, ctx.runtime.pathOps),
		owner: safeOwner(),
		columns: columns.map(id => columnDefinition(id)),
		commands: standaloneTreeCommands(ctx),
		tools: [],
		sort: { key: DEFAULT_SORT.key, direction: DEFAULT_SORT.direction },
		clipboard: undefined as string | undefined,
		typeAhead: true,
		iconTheme: undefined,
	};
}

function safeOwner(): string {
	try {
		return os.userInfo().username;
	} catch {
		return '';
	}
}

async function renderSubtree(ctx: HttpContext, filePath: string): Promise<HttpResponse> {
	applyRequestLocale(ctx);
	const n = nonce();
	return htmlResponse(200, renderSubtreePage({
		title: `子树：${titleOf(filePath, ctx.runtime.pathOps)}`,
		csp: standaloneStrictCsp(n),
		nonce: n,
		runtimeScript: asset(ctx, 'subtree.js'),
		runtimeStyle: asset(ctx, 'subtree.css'),
		config: subtreeConfig(ctx, filePath) as never,
	}));
}

async function renderCompare(ctx: HttpContext, filePath: string): Promise<HttpResponse> {
	applyRequestLocale(ctx);
	const n = nonce();
	const compareColumns: readonly ColumnId[] = ['name', 'size', 'mtime'];
	const columns = compareColumns.map(id => ({ ...columnDefinition(id), width: id === 'name' ? 260 : id === 'size' ? 90 : 150 }));
	// Android shell passes right/ws so Compare starts on the current workspace
	// and the other pane can be defaulted to the shared root. Both are strictly
	// validated against the allowed roots (same guard as every other view).
	let rightPath = ctx.realRoot;
	const requestedRight = ctx.query.get('right');
	if (requestedRight) {
		try {
			const allowedRight = await resolveAllowedPath(ctx.runtime, ctx.roots, requestedRight);
			const stat = await ctx.runtime.fileSystem.stat(allowedRight);
			if (stat.isDirectory) {rightPath = allowedRight;}
		} catch { /* fall back to the default root */ }
	}
	const locations: { label: string; path: string; description: string; kind: 'workspace' | 'common' }[] = [];
	const addLocation = (label: string, raw: string | undefined | null) => {
		if (!raw) {return;}
		const normalized = ctx.runtime.pathOps.normalize(raw);
		if (!locations.some(item => item.path === normalized)) {
			locations.push({ label, path: normalized, description: normalized, kind: 'workspace' });
		}
	};
	let activeWs = filePath;
	const requestedWs = ctx.query.get('ws');
	if (requestedWs) {
		try { activeWs = await resolveAllowedPath(ctx.runtime, ctx.roots, requestedWs); } catch { activeWs = filePath; }
	}
	addLocation('当前工作区', activeWs);
	addLocation('默认工作区', ctx.realRoot);
	addLocation('左侧目录', filePath);
	// Convenient one-tap locations for Compare's path dropdown on Android:
	// direct folders of the current workspace (limited to a sensible count).
	try {
		const entries = await ctx.runtime.fileSystem.readDirectory(activeWs);
		const folders = entries
			.filter(entry => entry && entry.isDirectory && !/^\./.test(entry.name))
			.slice()
			.sort((a, b) => a.name.localeCompare(b.name))
			.slice(0, 12);
		for (const folder of folders) {
			addLocation(folder.name, folder.path || ctx.runtime.pathOps.join(activeWs, folder.name));
		}
	} catch { /* a non-readable location list must never break Compare */ }
	return htmlResponse(200, renderComparePage({
		title: '对比浏览',
		csp: standaloneStrictCsp(n),
		nonce: n,
		runtimeScript: asset(ctx, 'compare.js'),
		runtimeStyle: asset(ctx, 'compare.css'),
		baseStyle: asset(ctx, 'subtree.css'),
		config: {
			panes: [
				// 独立端只能浏览 realRoot 白名单内的路径；左栏是 URL 传入目录，右栏默认给允许根，而不是白名单外的用户主目录。
				{ id: 'left', root: filePath, title: '左侧' },
				{ id: 'right', root: rightPath, title: '右侧' },
			],
			columns,
			locationGroups: locations.length
				? [{ title: '快速位置', locations }]
				: [],
			commands: standaloneTreeCommands(ctx),
			tools: [],
		},
	}));
}

/**
 * acquireVsCodeApi 桥脚本：把页面的 postMessage 转成 `${basePath}/api/message`（带当前页面
 * path/root），把响应逐条 dispatch 回 window；在 DSH iframe 中额外暴露 `__wispkitBridge`
 * 供可编辑文档保存/脏状态联动（独立 Web 页面无 parent，不启用）。
 */
function bridgeScript(basePath: string, root: string): string {
	return `(function () {
	window.__wispkitRouteAllLinks = true;
	var base = ${jsonForScript(basePath)};
	var pageRoot = ${jsonForScript(root)};
	var waiters = [];
	var parentWindow = window.parent && window.parent !== window ? window.parent : null;
	function pageParams() {
		try { return new URLSearchParams(location.search); } catch (e) { return { get: function () { return null; } }; }
	}
	function pagePath() { return pageParams().get('path') || ''; }
	function pageRootParam() { return pageParams().get('root') || pageRoot; }
	function androidBridgeSecret() {
		try {
			var cookie = document.cookie || '';
			var prefix = 'wispkit_android_bridge=';
			var parts = cookie.split(';');
			for (var i = 0; i < parts.length; i++) {
				var part = parts[i].replace(/^\\s+/, '');
				if (part.indexOf(prefix) === 0) return decodeURIComponent(part.slice(prefix.length));
			}
		} catch (e) {}
		return '';
	}
	function notifyParent(data) {
		if (!parentWindow) return;
		try { parentWindow.postMessage(Object.assign({ source: 'wispkit-dsh' }, data), '*'); } catch (e) {}
	}
	function settleWaiters(reply, msg) {
		if (!waiters.length) return;
		var list = Array.isArray(reply) ? reply : [reply];
		var result = null;
		for (var i = 0; i < list.length; i++) {
			var item = list[i];
			if (item && item.type === 'wispkit.saveResult') result = item;
		}
		if (!result) result = { ok: false, error: '保存没有返回结果' };
		var pending = waiters.splice(0, waiters.length);
		for (var j = 0; j < pending.length; j++) pending[j](result);
		notifyParent({ type: 'saveResult', ok: result.ok === true, error: result.error || '' });
	}
	function postHost(msg) {
		// Optional Android host bridge (injected by the Wispkit APK wrapper).
		// It is unavailable in browsers/VS Code/DSH, so those keep using the
		// existing HTTP bridge. Only narrow, user-triggered actions are handled
		// here. Android injects the interface into all frames, including the
		// HTML sandbox; sensitive methods require a per-process secret cookie
		// that only trusted same-origin pages can read (opaque origin cannot).
		var androidBridge = window.WispkitAndroid;
		if (androidBridge) {
			try {
				var androidSecret = androidBridgeSecret();
				if (msg && msg.type === 'wispkit.media.copyPath') {
					var copied = androidBridge.copyText(pagePath(), androidSecret);
					if (copied !== false) return Promise.resolve({ ok: true });
				}
				if (msg && msg.type === 'wispkit.media' && msg.action === 'copyPath') {
					var copiedPath = '';
					try {
						var mediaUrl = new URL(String(msg.src || ''), location.href);
						if (mediaUrl.pathname === '/file' || mediaUrl.pathname.slice(-5) === '/file') {
							copiedPath = mediaUrl.searchParams.get('path') || '';
						}
					} catch (e) {}
					if (copiedPath) {
						var copiedMedia = androidBridge.copyText(copiedPath, androidSecret);
						if (copiedMedia !== false) return Promise.resolve({ ok: true });
					}
				}
				if (msg && (msg.type === 'wispkit.media.openExternal' || msg.type === 'wispkit.binary.openSystem')) {
					var opened = androidBridge.openPath(pagePath(), androidSecret);
					if (opened !== false) return Promise.resolve({ ok: true });
				}
				// Subtree / Compare tree actions on Android: openDefault goes to
				// the native content-URI chooser; commands that cannot exist on
				// Android return a real status message instead of a dead click.
				if (msg && (msg.type === 'wispkit.subtree.fileAction' || msg.type === 'wispkit.compare.fileAction')) {
					var isCompareAction = msg.type === 'wispkit.compare.fileAction';
					var actionStatus = function (message, kind) {
						return { type: isCompareAction ? 'wispkit.compare.status' : 'wispkit.subtree.status', pane: msg.pane, message: message, kind: kind || 'ok' };
					};
					var actionPaths = Array.isArray(msg.paths) ? msg.paths : [];
					if (msg.action === 'wispkit.subtree.openDefault') {
						var defaultTarget = actionPaths[0] || pagePath();
						var defaultOpened = androidBridge.openPath(defaultTarget, androidSecret);
						if (defaultOpened === false) return Promise.resolve(actionStatus('无法用系统应用打开：文件须在工作区内且有可处理的应用。', 'error'));
						return Promise.resolve(actionStatus('已请求用系统应用打开'));
					}
					if (msg.action === 'wispkit.subtree.openInSystemExplorer') {
						return Promise.resolve(actionStatus('Android 版不提供系统文件资源管理器；请在「资源管理器」标签浏览，或用「打开文件夹为工作区…」。', 'error'));
					}
					if (msg.action === 'wispkit.subtree.openInTerminal') {
						return Promise.resolve(actionStatus('Android 版不提供系统终端。', 'error'));
					}
				}
				if (msg && (msg.type === 'wispkit.subtree.systemTerminal' || msg.type === 'wispkit.compare.systemTerminal')) {
					return Promise.resolve({
						type: msg.type === 'wispkit.compare.systemTerminal' ? 'wispkit.compare.status' : 'wispkit.subtree.status',
						pane: msg.pane,
						message: 'Android 版不提供系统终端。',
						kind: 'error',
					});
				}
				if (msg && (msg.type === 'wispkit.subtree.command' || msg.type === 'wispkit.compare.command')
					&& (msg.command === 'copyFilePath' || msg.command === 'copyRelativeFilePath')) {
					var commandTarget = Array.isArray(msg.paths) ? msg.paths[0] : '';
					if (!commandTarget) {
						return Promise.resolve({
							type: msg.type === 'wispkit.compare.command' ? 'wispkit.compare.status' : 'wispkit.subtree.status',
							pane: msg.pane,
							message: '请先选中一个条目。',
							kind: 'error',
						});
					}
					var commandValue = commandTarget;
					if (msg.command === 'copyRelativeFilePath' && pageRoot && commandTarget.indexOf(pageRoot + '/') === 0) {
						commandValue = commandTarget.slice(pageRoot.length + 1);
					}
					androidBridge.copyText(commandValue, androidSecret);
					return Promise.resolve({
						type: msg.type === 'wispkit.compare.command' ? 'wispkit.compare.status' : 'wispkit.subtree.status',
						pane: msg.pane,
						message: msg.command === 'copyRelativeFilePath' ? '已复制相对路径' : '已复制绝对路径',
						kind: 'ok',
					});
				}
			} catch (nativeError) {
				// Fall through to the HTTP message bridge and surface its error.
			}
		}
		// DSH iframe：链接交给父级 Client 按设置决定 IDE 内打开或交系统；独立 Web（base 为空）仍走 /api/message。
		if (msg && msg.type === 'wispkit.openLink' && base && parentWindow) {
			notifyParent({ type: 'openLink', href: String(msg.href || '') });
			return Promise.resolve({ ok: true, handled: true });
		}
		var target = Object.assign({ path: pagePath() }, msg);
		if (msg && (msg.type === 'wispkit.save' || msg.type === 'wispkit.saveText')) target.wantUpdate = true;
		var rootParam = pageRootParam();
		var url = base + '/api/message' + (rootParam ? '?root=' + encodeURIComponent(rootParam) : '');
		return fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(target) })
			.then(function (r) { return r.json(); })
			.then(function (reply) {
				var list = Array.isArray(reply) ? reply : [reply];
				for (var i = 0; i < list.length; i++) {
					var item = list[i];
					if (item && item.type) window.dispatchEvent(new MessageEvent('message', { data: item }));
				}
				if (msg && (msg.type === 'wispkit.save' || msg.type === 'wispkit.saveText')) settleWaiters(reply, msg);
				return reply;
			})
			.catch(function (error) { return { ok: false, error: String(error && error.message ? error.message : error) }; });
	}
	window.acquireVsCodeApi = function () {
		return {
			postMessage: function (msg) { return postHost(msg); },
			getState: function () { return {}; },
			setState: function () {},
		};
	};
	window.__wispkitBridge = {
		postMessage: postHost,
		getDirty: function () {
			var st = window.__wispkitSelftest;
			try { return Boolean(st && typeof st.isDirty === 'function' && st.isDirty()); } catch (e) { return false; }
		},
		saveNow: function () {
			var st = window.__wispkitSelftest;
			if (!st) return Promise.resolve({ ok: true, noop: true });
			var saveFn = typeof st.saveNow === 'function' ? st.saveNow : (typeof st.save === 'function' ? st.save : null);
			if (!saveFn) return Promise.resolve({ ok: true, noop: true });
			var dirty = typeof st.isDirty === 'function' ? Boolean(st.isDirty()) : true;
			var editing = typeof st.editModeActive === 'function' ? Boolean(st.editModeActive()) : true;
			if (!dirty || !editing) return Promise.resolve({ ok: true, noop: true });
			return new Promise(function (resolve) {
				var settled = false;
				function finish(result) { if (settled) return; settled = true; resolve(result); }
				waiters.push(finish);
				try { saveFn.call(st); } catch (e) { finish({ ok: false, error: String(e) }); }
				setTimeout(function () { finish({ ok: false, error: '保存超时' }); }, 15000);
			});
		},
	};
	if (parentWindow) {
		var lastDirty = false;
		setInterval(function () {
			var st = window.__wispkitSelftest;
			var dirty = false;
			try { dirty = Boolean(st && typeof st.isDirty === 'function' && st.isDirty()); } catch (e) {}
			if (dirty !== lastDirty) { lastDirty = dirty; notifyParent({ type: 'dirty', dirty: dirty }); }
		}, 350);
	}
})();`;
}

/** 把 acquireVsCodeApi 桥紧跟在 `<head>`（若开头有 charset meta 则在其后）之后，保证它在任何页面脚本与用户 CSP meta 之前。 */
function injectBridge(ctx: HttpContext, html: string, n: string): string {
	const bridge = `<script nonce="${n}">\n${bridgeScript(basePathOf(ctx), ctx.realRoot)}\n</script>`;
	const head = /<head\b[^>]*>/i.exec(html);
	if (!head) {
		return `${bridge}${html}`;
	}
	const afterHead = head.index + head[0].length;
	const charset = /^\s*<meta\b[^>]*charset[^>]*>/i.exec(html.slice(afterHead));
	const insertAt = charset ? afterHead + charset[0].length : afterHead;
	return `${html.slice(0, insertAt)}\n${bridge}${html.slice(insertAt)}`;
}

/** 给纯页面（image/video/readonly/binary/graph3d/xaml/subtree/compare）注入桥。 */
function withBridge(ctx: HttpContext, html: string, n: string): string {
	return injectBridge(ctx, html, n);
}

export interface ViewDeps {
	readonly runtime: StandaloneRuntime;
	readonly config: StandaloneHttpConfig;
}

/** 需要注入 acquireVsCodeApi 桥的视图（前端媒体 bundle 依赖它）。 */
const BRIDGED_VIEWS: ReadonlySet<ViewKind> = new Set([
	'image',
	'video',
	'readonly',
	'binary',
	'graph3d',
	'xaml',
	'subtree',
	'compare',
]);

/** 给页面注入主题 CSS 与明暗属性（DSH 传 theme=dark|light；未传时保留或补上 data-theme="auto"，交给主题 CSS 的 prefers-color-scheme 规则）。 */
function applyExplicitTheme(ctx: HttpContext, html: string): string {
	const explicit = ctx.query.get('theme');
	const theme = explicit === 'dark' ? 'dark' : explicit === 'light' ? 'light' : '';
	let withAttr = html;
	if (theme) {
		withAttr = html.replace(/<html\b([^>]*)>/i, (_match, attrs: string) => {
			const cleaned = attrs.replace(/\sdata-theme="[^"]*"/i, '');
			return `<html${cleaned} data-theme="${theme}">`;
		});
	} else {
		withAttr = html.replace(/<html\b([^>]*)>/i, (match, attrs: string) => {
			return /\bdata-theme="/i.test(attrs) ? match : `<html${attrs} data-theme="auto">`;
		});
	}
	const label = theme || 'auto';
	const nonceMatch = /\bnonce="([^"]+)"/.exec(withAttr);
	const nonceAttr = nonceMatch && nonceMatch[1] ? ` nonce="${escapeAttribute(nonceMatch[1])}"` : '';
	return withAttr.replace(/<head\b[^>]*>/i, (match) => `${match}\n<style data-wispkit-theme="${label}"${nonceAttr}>\n${renderThemeCss()}\n</style>`);
}

/** /view 路径校验失败时的友好错误页（避免 iframe 里只显示一行 JSON）。 */
export function renderViewErrorPage(ctx: HttpContext, status: number, message: string): HttpResponse {
	const explicitTheme = ctx.query.get('theme');
	const theme = explicitTheme === 'dark' ? 'dark' : explicitTheme === 'light' ? 'light' : 'auto';
	const lang = applyRequestLocale(ctx);
	const viewport = ctx.query.get('android') === '1'
		? 'width=device-width, initial-scale=1.0, maximum-scale=1.0, minimum-scale=1.0, user-scalable=no'
		: 'width=device-width, initial-scale=1.0';
	return htmlResponse(status, `<!DOCTYPE html>\n<html lang="${escapeAttribute(lang)}" data-theme="${theme}">\n<head>\n<meta charset="UTF-8">\n<meta name="viewport" content="${viewport}">\n<title>Wispkit · 无法打开</title>\n<style>\n${renderThemeCss()}\nhtml,body{margin:0;height:100%;background:var(--vscode-editor-background);color:var(--vscode-foreground);font-family:var(--vscode-font-family);}\n.wispkit-view-error{box-sizing:border-box;min-height:100%;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:10px;padding:32px;text-align:center;}\n.wispkit-view-error h1{margin:0;font-size:16px;font-weight:600;}\n.wispkit-view-error p{margin:0;max-width:760px;font-size:13px;line-height:1.6;color:var(--vscode-descriptionForeground);word-break:break-word;}\n</style>\n</head>\n<body>\n<div class="wispkit-view-error">\n<h1>无法打开此视图</h1>\n<p>${escapeHtml(message)}</p>\n</div>\n</body>\n</html>`);
}

/** 按视图种类渲染对应页面。 */
export async function renderViewForKind(kind: ViewKind, ctx: HttpContext, filePath: string): Promise<HttpResponse> {
	applyRequestLocale(ctx);
	let response: HttpResponse;
	switch (kind) {
		case 'markdown':
			response = await renderMarkdown(ctx, filePath);
			break;
		case 'image':
			response = await renderImage(ctx, filePath);
			break;
		case 'video':
			response = await renderVideo(ctx, filePath);
			break;
		case 'html':
			response = await renderHtml(ctx, filePath);
			break;
		case 'readonly':
			response = await renderReadonly(ctx, filePath);
			break;
		case 'binary':
			response = await renderBinary(ctx, filePath);
			break;
		case 'graph3d':
			response = await renderGraph3d(ctx, filePath);
			break;
		case 'xaml':
			response = await renderXamlView(ctx, filePath);
			break;
		case 'mermaid':
			response = await renderMermaid(ctx, filePath);
			break;
		case 'storage':
			response = await renderStorage(ctx);
			break;
		case 'subtree':
			response = await renderSubtree(ctx, filePath);
			break;
		case 'compare':
			response = await renderCompare(ctx, filePath);
			break;
		default:
			return htmlResponse(400, '<h1>未知视图</h1>');
	}
	let text = new TextDecoder().decode(response.body);
	if (BRIDGED_VIEWS.has(kind)) {
		const match = /\bnonce="([^"]+)"/.exec(text);
		const pageNonce = match?.[1] ?? '';
		text = withBridge(ctx, text, pageNonce);
	}
	text = applyExplicitTheme(ctx, text);
	text = applyAndroidViewport(ctx, text);
	return htmlResponse(response.status, text);
}

/** 独立 shell 主页。 */
export function renderShellPage(ctx: HttpContext): HttpResponse {
	const lang = applyRequestLocale(ctx);
	const n = nonce();
	const requestedTheme = ctx.query.get('theme');
	return htmlResponse(200, renderShell({
		token: ctx.config.token,
		nonce: n,
		title: 'Wispkit',
		root: ctx.realRoot,
		allowedRoots: ctx.roots,
		lang: String(lang),
		platform: ctx.config.platform,
		wispkitVersion: '0.2.20',
		nodeVersion: process.versions.node,
		theme: requestedTheme === 'light' || requestedTheme === 'dark' ? requestedTheme : 'auto',
	}));
}

/**
 * Android v2 多标签壳：`/app`。与桌面 `/` 的 standalone shell 分开，
 * 统一承载 Compare / Explorer / Settings / Console / file tabs，并把
 * WispkitAndroid 桥的 Android 能力并入网页菜单。
 */
export function renderAndroidShellPage(ctx: HttpContext): HttpResponse {
	const lang = applyRequestLocale(ctx);
	const n = nonce();
	return htmlResponse(200, renderAndroidShell({
		title: 'Wispkit',
		nonce: n,
		lang: String(lang),
		root: ctx.realRoot,
		allowedRoots: ctx.roots,
		version: '0.3.0',
		wispkitVersion: '0.2.20',
		nodeVersion: '26.15.0',
		platform: ctx.config.platform,
	}));
}
