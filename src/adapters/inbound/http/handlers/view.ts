import { randomBytes } from 'node:crypto';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { binaryKindForPath, type ViewKind } from '../../../../application/standalone/index.js';
import { escapeHtml } from '../../../../ui/shared/html.js';
import { binaryContentSecurityPolicy, imageContentSecurityPolicy, strictContentSecurityPolicy, videoContentSecurityPolicy } from '../../../../ui/webview/csp.js';
import { renderShell } from '../../../../ui/standalone/shell.js';
import type { StandaloneHttpConfig, StandaloneRuntime } from '../../../../application/standalone/index.js';
import { renderMarkdownPage } from '../../../../ui/markdown/page.js';
import { DEFAULT_MARKDOWN_THEME_MODE } from '../../../../ui/markdown/theme.js';
import { DEFAULT_MARKDOWN_MERMAID_THEME } from '../../../../ui/markdown/mermaid-theme.js';
import { renderImagePage } from '../../../../ui/image/page.js';
import { renderVideoPage } from '../../../../ui/video/page.js';
import { buildHtmlFromSource } from '../../../../ui/html/page.js';
import { renderReadonlyPage } from '../../../../ui/readonly/page.js';
import { renderBinaryPage } from '../../../../ui/binary-view/page.js';
import { describeExecutable, describeShellLink } from '../../../../ui/binary-view/describe.js';
import { renderGraph3dPage } from '../../../../ui/graph3d/page.js';
import { attachNodeImages, extractElementsForSource, graphSourceKind } from '../../../../application/graph3d/index.js';
import { renderXamlPage } from '../../../../ui/xaml/page.js';
import { parseRendererOutput, type XamlRenderer, type XamlRenderResult } from '../../../../application/xaml/index.js';
import { ParseShellLink } from '../../../../application/shell-link/index.js';
import { ParseExecutable } from '../../../../application/executable/index.js';
import { renderSubtreePage } from '../../../../ui/subtree/page.js';
import { columnDefinition, DEFAULT_SORT, type ColumnId } from '../../../../application/subtree/index.js';
import { renderComparePage } from '../../../../ui/compare/page.js';
import { ReadTextPreview, type TextPrefixReader } from '../../../../application/readonly/index.js';
import { resolveMarkdownAsset, renderMarkdownText } from './markdown-render.js';
import { resolveAllowedPath } from '../middleware/path-guard.js';
import { htmlResponse, type HttpContext, type HttpResponse } from '../types.js';

const MAX_BINARY_BYTES = 256 * 1024 * 1024;

function nonce(): string {
	return randomBytes(32).toString('base64');
}

/** 独立端严格 CSP：在共享 strict 策略上追加 connect-src 'self'（前端 fetch 消息桥需要）。 */
function standaloneStrictCsp(n: string): string {
	return `${strictContentSecurityPolicy("'self'", n)} connect-src 'self';`;
}

/** 把值安全地内联进 `<script>`：`<` 转义为 `\u003c`，防止 `</script>` 提前闭合。 */
function jsonForScript(value: unknown): string {
	return JSON.stringify(value).replace(/</g, '\\u003c');
}

function asset(pathName: string): string {
	return `/assets/${pathName}`;
}

function fileUrl(filePath: string): string {
	return `/file?path=${encodeURIComponent(filePath)}`;
}

function titleOf(filePath: string, pathOps: StandaloneRuntime['pathOps']): string {
	return pathOps.basename(filePath) || filePath;
}

/** 目录内容服务地址（供 HTML 视图 `<base>` 解析相对资源）。 */
function dirBaseUrl(directory: string): string {
	return `/dir/?p=${encodeURIComponent(directory)}&r=`;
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

/** 独立端 XAML 渲染：经 ProcessRunner 端口启动 .NET 渲染器并解析 stdout 结果。 */
function runXamlRenderer(ctx: HttpContext, executable: string, xamlPath: string, pngPath: string): Promise<XamlRenderResult> {
	const renderer: XamlRenderer = {
		async render(request) {
			const args = ['render', request.xamlPath, request.pngPath, '--json'];
			for (const assembly of request.extraAssemblies) {
				args.push('--assembly', assembly);
			}
			const outcome = await ctx.runtime.processRunner.exec(executable, args, { timeoutMs: 60_000 });
			const parsed = parseRendererOutput(outcome.stdout);
			if (outcome.ok) {
				return parsed;
			}
			const stderrLine = outcome.stderr.split(/\r?\n/).map(line => line.trim()).find(line => line.length > 0);
			const reasons = [outcome.error, stderrLine, parsed.error].filter((part): part is string => Boolean(part));
			return { ok: false, error: reasons.join(' | '), errorType: parsed.errorType };
		},
	};
	return renderer.render({ xamlPath, pngPath, extraAssemblies: [] });
}

async function renderMarkdown(ctx: HttpContext, filePath: string): Promise<HttpResponse> {
	const text = await readText(ctx.runtime, filePath);
	const mdDirectory = ctx.runtime.pathOps.dirname(filePath);
	const bodyHtml = renderMarkdownText(text, src => resolveMarkdownAsset(src, mdDirectory, ctx.runtime.pathOps));
	const n = nonce();
	const page = renderMarkdownPage({
		title: titleOf(filePath, ctx.runtime.pathOps),
		csp: standaloneStrictCsp(n),
		nonce: n,
		contributionStyles: [],
		contributionScripts: [],
		runtimeScript: asset('markdown.js'),
		runtimeStyle: asset('markdown.css'),
		bodyHtml,
		config: { tocEnabled: true, tocDepth: 6 },
		typography: {},
		themeMode: DEFAULT_MARKDOWN_THEME_MODE,
		mermaidTheme: DEFAULT_MARKDOWN_MERMAID_THEME,
	});
	return htmlResponse(200, injectBridge(page, n));
}

async function renderImage(ctx: HttpContext, filePath: string): Promise<HttpResponse> {
	const format = filePath.toLowerCase().split('.').pop() ?? '';
	const n = nonce();
	return htmlResponse(200, renderImagePage({
		title: titleOf(filePath, ctx.runtime.pathOps),
		csp: imageContentSecurityPolicy("'self'", n),
		nonce: n,
		imageSrc: fileUrl(filePath),
		runtimeScript: asset('image.js'),
		runtimeStyle: asset('image.css'),
		config: { wheelZoom: true, wheelStep: 1.1, dragButton: 'right' },
		format,
	}));
}

async function renderVideo(ctx: HttpContext, filePath: string): Promise<HttpResponse> {
	const format = filePath.toLowerCase().split('.').pop() ?? '';
	const n = nonce();
	return htmlResponse(200, renderVideoPage({
		title: titleOf(filePath, ctx.runtime.pathOps),
		csp: videoContentSecurityPolicy("'self'", n),
		nonce: n,
		videoSrc: fileUrl(filePath),
		runtimeScript: asset('video.js'),
		runtimeStyle: asset('video.css'),
		format,
	}));
}

async function renderHtml(ctx: HttpContext, filePath: string): Promise<HttpResponse> {
	const text = await readText(ctx.runtime, filePath);
	const directory = ctx.runtime.pathOps.dirname(filePath);
	const n = nonce();
	const page = buildHtmlFromSource(text, {
		baseHref: dirBaseUrl(directory),
		cspSource: "'self'",
		scriptSrc: asset('html.js'),
	});
	return htmlResponse(200, injectBridge(page, n));
}

async function renderReadonly(ctx: HttpContext, filePath: string): Promise<HttpResponse> {
	const preview = await readTextPrefix(ctx, filePath, 65536, 800);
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
		runtimeScript: asset('readonly.js'),
		runtimeStyle: asset('readonly.css'),
	}));
}

async function renderBinary(ctx: HttpContext, filePath: string): Promise<HttpResponse> {
	const kind = binaryKindForPath(filePath) ?? 'lnk';
	const title = titleOf(filePath, ctx.runtime.pathOps);
	const n = nonce();
	const base = {
		title,
		// 独立端桥接脚本经 fetch('/api/message') 回传消息，CSP 必须放行同源 connect-src。
		csp: `${binaryContentSecurityPolicy("'self'", n)} connect-src 'self';`,
		nonce: n,
		runtimeScript: asset('binary.js'),
		runtimeStyle: asset('binary.css'),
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
		const described = describeShellLink(parsed.value, undefined, { allowEdit: true, platform: ctx.config.platform });
		return htmlResponse(200, renderBinaryPage({ ...base, subtitle: described.subtitle, sections: described.sections, notices: described.notices, form: described.form }));
	}

	const parsed = new ParseExecutable().execute(bytes);
	if (!parsed.ok) {
		return htmlResponse(200, renderBinaryPage({ ...base, subtitle: '不是可识别的 PE 可执行文件', error: parsed.error }));
	}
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
				const allowed = await resolveAllowedPath(ctx.runtime, ctx.realRoot, fsPath);
				const s = await ctx.runtime.fileSystem.stat(allowed);
				return { size: s.size };
			} catch {
				return undefined;
			}
		},
		async read(fsPath) {
			try {
				const allowed = await resolveAllowedPath(ctx.runtime, ctx.realRoot, fsPath);
				return await ctx.runtime.fileSystem.readFile(allowed);
			} catch {
				return undefined;
			}
		},
	}) : [];
	const n = nonce();
	return htmlResponse(200, renderGraph3dPage({
		title: `3D 可视化浏览：${titleOf(filePath, ctx.runtime.pathOps)}`,
		csp: standaloneStrictCsp(n),
		nonce: n,
		runtimeScript: asset('graph3d.js'),
		runtimeStyle: asset('graph3d.css'),
		payload: { fileName: titleOf(filePath, ctx.runtime.pathOps), filePath, elements },
	}));
}

async function renderXamlView(ctx: HttpContext, filePath: string): Promise<HttpResponse> {
	const code = await readText(ctx.runtime, filePath);
	const language = filePath.toLowerCase().endsWith('.xaml.cs') ? 'csharp' : 'xaml';
	const n = nonce();

	let imageSrc: string | undefined;
	let result: XamlRenderResult = { ok: false, error: '渲染器未运行（非 Windows 或未找到 XamlRender.exe）', errorType: 'RendererMissing' };

	if (ctx.config.platform === 'win32') {
		const executable = findXamlRenderer();
		if (executable) {
			// PNG 必须落在白名单 root 内，否则 /file 会因越界拒绝访问。
			const storageDir = ctx.runtime.pathOps.join(ctx.realRoot, '.wispkit', 'xaml-render');
			await ctx.runtime.fileSystem.createDirectory(storageDir);
			const key = randomBytes(8).toString('hex');
			const xamlPath = path.join(storageDir, `preview-${key}.xaml`);
			const pngPath = path.join(storageDir, `preview-${key}.png`);
			await ctx.runtime.fileSystem.writeFile(xamlPath, new TextEncoder().encode(code));
			const rendered = await runXamlRenderer(ctx, executable, xamlPath, pngPath);
			result = { ok: rendered.ok, error: rendered.error ?? '渲染失败', errorType: rendered.errorType };
			if (rendered.ok) {
				imageSrc = fileUrl(pngPath);
			}
		}
	}

	return htmlResponse(200, renderXamlPage({
		title: titleOf(filePath, ctx.runtime.pathOps),
		csp: standaloneStrictCsp(n),
		nonce: n,
		runtimeScript: asset('xaml.js'),
		runtimeStyle: asset('xaml.css'),
		code,
		language,
		imageSrc,
		result,
		config: { wheelStep: 1.1, dragButton: 'right', codeVisible: true, codeWidth: 460 },
	}));
}

function findXamlRenderer(): string | undefined {
	const candidates = [
		path.join(process.cwd(), 'tools', 'xaml-render', 'bin', 'Release', 'net10.0-windows', 'XamlRender.exe'),
		path.join('tools', 'xaml-render', 'bin', 'Release', 'net10.0-windows', 'XamlRender.exe'),
	];
	for (const candidate of candidates) {
		if (fs.existsSync(candidate)) {
			return candidate;
		}
	}
	return undefined;
}

async function renderMermaid(ctx: HttpContext, filePath: string): Promise<HttpResponse> {
	const source = await readText(ctx.runtime, filePath);
	const title = titleOf(filePath, ctx.runtime.pathOps);
	const n = nonce();
	const html = `<!DOCTYPE html>
<html lang="zh-cn" data-theme="auto">
<head>
	<meta charset="UTF-8">
	<meta name="viewport" content="width=device-width, initial-scale=1.0">
	<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'self' 'nonce-${n}'; style-src 'unsafe-inline'; img-src data:;">
	<title>${escapeHtml(title)}</title>
	<style>
		body { margin: 0; padding: 12px; background: var(--vscode-editor-background, #1e1e1e); color: var(--vscode-foreground, #cccccc); font-family: sans-serif; }
		.toolbar { display: flex; gap: 8px; align-items: center; margin-bottom: 12px; }
		button { background: #0e639c; color: #fff; border: 0; padding: 6px 12px; border-radius: 2px; cursor: pointer; }
		#stage { background: #fff; border: 1px solid #333; border-radius: 4px; padding: 12px; overflow: auto; }
		#source { display: none; white-space: pre-wrap; font-family: monospace; }
		#error { color: #f48771; display: none; }
	</style>
</head>
<body>
	<div class="toolbar">
		<button id="render">渲染</button>
		<button id="toggle-source">源码</button>
		<button id="open-3d">3D 可视化浏览</button>
		<span id="error"></span>
	</div>
	<pre id="source"></pre>
	<div id="stage"></div>
	<script src="/assets/mermaid-lib.js" nonce="${n}"></script>
	<script nonce="${n}">
	const source = ${jsonForScript(source)};
	document.getElementById('source').textContent = source;
	const stage = document.getElementById('stage');
	const errorEl = document.getElementById('error');
	function render() {
		stage.textContent = '';
		errorEl.textContent = '';
		errorEl.style.display = 'none';
		try {
			if (typeof window.mermaid === 'undefined') { throw new Error('mermaid 库未加载'); }
			window.mermaid.render('mmd-' + Date.now(), source).then(result => { stage.innerHTML = result.svg; }).catch(e => { errorEl.textContent = String(e.message || e); errorEl.style.display = 'inline'; });
		} catch (e) { errorEl.textContent = String(e.message || e); errorEl.style.display = 'inline'; }
	}
	document.getElementById('render').addEventListener('click', render);
	document.getElementById('toggle-source').addEventListener('click', () => { const s = document.getElementById('source'); s.style.display = s.style.display === 'none' ? 'block' : 'none'; });
	document.getElementById('open-3d').addEventListener('click', () => { location.href = '/view?path=' + encodeURIComponent(${jsonForScript(filePath)}) + '&view=graph3d'; });
	window.mermaid && window.mermaid.initialize ? (window.mermaid.initialize({ startOnLoad: false }), render()) : errorEl.textContent = 'mermaid 库未加载';
	</script>
</body>
</html>`;
	return htmlResponse(200, html);
}

async function renderStorage(ctx: HttpContext): Promise<HttpResponse> {
	const listing = await ctx.runtime.listStorage.execute();
	const n = nonce();
	const payload = JSON.stringify(listing.devices);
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
	const devices = ${payload};
	const devEl = document.getElementById('devices');
	function node(type, name, sizeText, tooltip) {
		const el = document.createElement('div');
		el.className = type;
		el.textContent = name + (sizeText ? ' · ' + sizeText : '');
		if (tooltip) el.title = tooltip;
		return el;
	}
	for (const device of devices) {
		const d = document.createElement('div'); d.className = 'device';
		const name = document.createElement('div'); name.className = 'device-name'; name.textContent = device.name || device.id;
		d.appendChild(name);
		for (const child of (device.children || [])) {
			if (child.storageMount === true || child.type === 'mount') { d.appendChild(node('mount', child.name || child.path || '', child.sizeText, child.tooltipText)); }
			else if (child.type === 'storageInfo' || child.type === 'info') { d.appendChild(node('info', child.name || child.description || '', child.sizeText || child.description, child.tooltipText || child.tooltip)); }
		}
		devEl.appendChild(d);
	}

	const rt = document.getElementById('resource-tree');
	const warnEl = document.getElementById('import-warn');
	async function api(action, extra) {
		const res = await fetch('/api/resource-tree', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(Object.assign({ action }, extra || {})) });
		return res.json();
	}
	function nodeRow(n) {
		const row = document.createElement('div'); row.className = 'row';
		const label = document.createElement('span'); label.className = 'name'; label.textContent = (n.type === 'folder' ? '📁 ' : '📦 ') + n.name + (n.type === 'folder' ? ' — ' + n.path : '');
		row.appendChild(label);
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
	async function loadTree() {
		const res = await fetch('/api/resource-tree');
		const data = await res.json();
		rt.textContent = '';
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
	document.getElementById('export').addEventListener('click', async () => {
		const res = await fetch('/api/resource-tree', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'export' }) });
		const data = await res.json();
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

function subtreeConfig(ctx: HttpContext, filePath: string) {
	const columns: readonly ColumnId[] = ['name', 'size', 'type', 'mtime'];
	return {
		rootPath: filePath,
		rootName: titleOf(filePath, ctx.runtime.pathOps),
		owner: safeOwner(),
		columns: columns.map(id => columnDefinition(id)),
		commands: [],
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
	const n = nonce();
	return htmlResponse(200, renderSubtreePage({
		title: `子树：${titleOf(filePath, ctx.runtime.pathOps)}`,
		csp: standaloneStrictCsp(n),
		nonce: n,
		runtimeScript: asset('subtree.js'),
		runtimeStyle: asset('subtree.css'),
		config: subtreeConfig(ctx, filePath) as never,
	}));
}

async function renderCompare(ctx: HttpContext, filePath: string): Promise<HttpResponse> {
	const n = nonce();
	const compareColumns: readonly ColumnId[] = ['name', 'size', 'mtime'];
	const columns = compareColumns.map(id => ({ ...columnDefinition(id), width: id === 'name' ? 260 : id === 'size' ? 90 : 150 }));
	return htmlResponse(200, renderComparePage({
		title: '对比浏览',
		csp: standaloneStrictCsp(n),
		nonce: n,
		runtimeScript: asset('compare.js'),
		runtimeStyle: asset('compare.css'),
		baseStyle: asset('subtree.css'),
		config: {
			panes: [
				// 独立端只能浏览 realRoot 白名单内的路径；左栏是 URL 传入目录，右栏默认给允许根，而不是白名单外的用户主目录。
				{ id: 'left', root: filePath, title: '左侧' },
				{ id: 'right', root: ctx.realRoot, title: '右侧' },
			],
			columns,
			locationGroups: [],
			commands: [],
			tools: [],
		},
	}));
}

/** acquireVsCodeApi 桥脚本：postMessage 读响应并 dispatch 回 window（模拟宿主消息推送）。 */
function bridgeScript(): string {
	return `window.acquireVsCodeApi = function () {
	return {
		postMessage: function (msg) {
			fetch('/api/message', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(Object.assign({ path: new URLSearchParams(location.search).get('path') || '' }, msg)) })
				.then(function (r) { return r.json(); })
				.then(function (reply) { var list = Array.isArray(reply) ? reply : [reply]; for (var i = 0; i < list.length; i++) { var item = list[i]; if (item && item.type) { window.dispatchEvent(new MessageEvent('message', { data: item })); } } })
				.catch(function () {});
		},
		getState: function () { return {}; },
		setState: function () {},
	};
};`;
}

/** 把 acquireVsCodeApi 桥紧跟在 `<head>`（若开头有 charset meta 则在其后）之后，保证它在任何页面脚本与用户 CSP meta 之前。 */
function injectBridge(html: string, n: string): string {
	const bridge = `<script nonce="${n}">\n${bridgeScript()}\n</script>`;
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
function withBridge(html: string, n: string): string {
	return injectBridge(html, n);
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

/** 按视图种类渲染对应页面。 */
export async function renderViewForKind(kind: ViewKind, ctx: HttpContext, filePath: string): Promise<HttpResponse> {
	let response: HttpResponse;
	switch (kind) {
		case 'markdown':
			return renderMarkdown(ctx, filePath);
		case 'image':
			response = await renderImage(ctx, filePath);
			break;
		case 'video':
			response = await renderVideo(ctx, filePath);
			break;
		case 'html':
			return renderHtml(ctx, filePath);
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
			return renderMermaid(ctx, filePath);
		case 'storage':
			return renderStorage(ctx);
		case 'subtree':
			response = await renderSubtree(ctx, filePath);
			break;
		case 'compare':
			response = await renderCompare(ctx, filePath);
			break;
		default:
			return htmlResponse(400, '<h1>未知视图</h1>');
	}
	if (BRIDGED_VIEWS.has(kind)) {
		const text = new TextDecoder().decode(response.body);
		const match = /\bnonce="([^"]+)"/.exec(text);
		const pageNonce = match?.[1] ?? '';
		return htmlResponse(response.status, withBridge(text, pageNonce));
	}
	return response;
}

/** 独立 shell 主页。 */
export function renderShellPage(ctx: HttpContext): HttpResponse {
	const n = nonce();
	return htmlResponse(200, renderShell({
		token: ctx.config.token,
		nonce: n,
		title: 'Wispkit',
		root: ctx.realRoot,
	}));
}
