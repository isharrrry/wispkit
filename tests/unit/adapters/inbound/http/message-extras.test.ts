import { describe, expect, it, vi } from 'vitest';
import { createPosixPathOps } from '../../../../../src/application/shared/path-ops.js';
import { GuardPath, ResolveView, type StandaloneRuntime, type SystemOpener } from '../../../../../src/application/standalone/index.js';
import { handleMessage, type MessageState } from '../../../../../src/adapters/inbound/http/handlers/message.js';
import { renderViewForKind } from '../../../../../src/adapters/inbound/http/handlers/view.js';
import type { HttpContext, HttpResponse } from '../../../../../src/adapters/inbound/http/types.js';

function bodyText(res: HttpResponse): string {
	return new TextDecoder().decode(res.body);
}

function makeRuntime(text = 'hello', files: Record<string, string> = {}): StandaloneRuntime {
	const fileSystem = {
		readFile: vi.fn(async (p: string) => new TextEncoder().encode(files[p] ?? text)),
		readText: vi.fn(async (p: string) => files[p] ?? text),
		readDirectory: vi.fn(async () => []),
		stat: vi.fn(async () => ({ size: 5, mtimeMs: 0, isDirectory: false })),
		writeFile: vi.fn(async (p: string, data: Uint8Array) => { files[p] = new TextDecoder().decode(data); }),
		rename: vi.fn(async () => {}),
		delete: vi.fn(async () => {}),
		copy: vi.fn(async () => {}),
		realpath: vi.fn(async (p: string) => p),
		createDirectory: vi.fn(async () => {}),
		exists: vi.fn(async () => true),
	};
	const systemOpener: SystemOpener = { openPath: vi.fn(async () => {}) };
	return {
		fileSystem,
		processRunner: { exec: vi.fn(async () => ({ ok: false, code: 1, stdout: '', stderr: 'mock' })) },
		systemOpener,
		clipboard: { writeText: vi.fn(async () => {}) },
		systemTerminal: { launch: vi.fn(async () => ({ ok: true })) },
		shortcutWriter: { rewrite: vi.fn(async () => {}) },
		pathOps: createPosixPathOps('/'),
		resolveView: new ResolveView(),
		guardPath: new GuardPath(createPosixPathOps('/')),
		listStorage: { execute: vi.fn(async () => ({ devices: [] })) } as never,
	};
}

function makeCtx(runtime: StandaloneRuntime, roots: string[], extra: Partial<HttpContext> = {}): HttpContext {
	return {
		method: 'POST',
		url: new URL('http://127.0.0.1/api/message'),
		headers: {},
		query: new URLSearchParams(),
		runtime,
		config: { platform: 'linux', host: '127.0.0.1', port: 0, root: roots[0] ?? '/root', token: 't', open: false, mediaRoot: '/media' },
		realRoot: roots[0] ?? '/root',
		roots,
		...extra,
	};
}

describe('独立端消息桥扩展', () => {
	it('wispkit.requestSource 返回 Markdown 源码', async () => {
		const runtime = makeRuntime('# 源文本');
		const res = await handleMessage(makeCtx(runtime, ['/root']), { type: 'wispkit.requestSource', path: '/root/a.md' }, {} as MessageState);
		expect(JSON.parse(bodyText(res))).toEqual({ type: 'wispkit.source', text: '# 源文本' });
		const saved = await handleMessage(makeCtx(runtime, ['/root']), { type: 'wispkit.save', path: '/root/a.md', text: '# 新标题\n\n正文', requestId: 'r1', wantUpdate: true }, {} as MessageState);
		const messages = JSON.parse(bodyText(saved)) as { type: string; ok?: boolean; bodyHtml?: string }[];
		expect(Array.isArray(messages)).toBe(true);
		expect(messages[0]).toMatchObject({ type: 'wispkit.saveResult', ok: true });
		expect(messages[1]?.type).toBe('wispkit.update');
		expect(messages[1]?.bodyHtml).toContain('新标题');
	});

	it('wispkit.renderXaml 缺渲染器时返回明确失败结构', async () => {
		const runtime = makeRuntime('<Window />');
		const res = await handleMessage(makeCtx(runtime, ['/root']), { type: 'wispkit.renderXaml', path: '/root/a.xaml', text: '<Window />', requestId: 'r1' }, {} as MessageState);
		const data = JSON.parse(bodyText(res)) as { type: string; requestId: string; ok: boolean; errorType: string };
		expect(data.type).toBe('wispkit.xamlRendered');
		expect(data.requestId).toBe('r1');
		expect(data.ok).toBe(false);
		expect(data.errorType).toBe('RendererMissing');
	});

	it('wispkit.save 拒绝写入 .WispkitView 保留目录', async () => {
		const runtime = makeRuntime('x');
		const res = await handleMessage(makeCtx(runtime, ['/root']), { type: 'wispkit.save', path: '/root/.WispkitView/evil.txt', text: 'x', requestId: 'r' }, {} as MessageState);
		expect(JSON.parse(bodyText(res))).toMatchObject({ ok: false });
	});

	it('wispkit.subtree.fileAction newFile 拒绝写入 .WispkitView', async () => {
		const runtime = makeRuntime('x');
		const res = await handleMessage(makeCtx(runtime, ['/root']), {
			type: 'wispkit.subtree.fileAction', action: 'wispkit.subtree.newFile', paths: ['/root/.WispkitView'], name: 'evil.txt',
		}, {} as MessageState);
		expect(bodyText(res)).toContain('不能写入');
	});

	it('多允许根：第二个根下的路径可通过白名单', async () => {
		const runtime = makeRuntime('second root');
		const res = await handleMessage(makeCtx(runtime, ['/root-a', '/root-b']), { type: 'wispkit.requestSource', path: '/root-b/b.md' }, {} as MessageState);
		expect(JSON.parse(bodyText(res)).text).toBe('second root');
	});

	it('wispkit.binary.openTarget 对非 .lnk 文件返回明确失败', async () => {
		const runtime = makeRuntime('not a shortcut');
		const res = await handleMessage(makeCtx(runtime, ['/root']), { type: 'wispkit.binary.openTarget', path: '/root/a.txt' }, {} as MessageState);
		const data = JSON.parse(bodyText(res)) as { type: string; ok: boolean };
		expect(data.type).toBe('wispkit.binary.target');
		expect(data.ok).toBe(false);
	});

	it('wispkit.resolveLink 解析相对/vscode 文件链接并保留行号，外部链接标记 external', async () => {
		const runtime = makeRuntime('target');
		const rootRes = await handleMessage(makeCtx(runtime, ['/root']), { type: 'wispkit.resolveLink', href: '../b.md#L5', path: '/root/docs/a.md' }, {} as MessageState);
		const relative = JSON.parse(bodyText(rootRes)) as { ok: boolean; kind: string; path?: string; line?: number };
		expect(relative).toMatchObject({ ok: true, kind: 'file', path: '/root/b.md', line: 5 });
		const vscode = JSON.parse(bodyText(await handleMessage(makeCtx(runtime, ['/root']), { type: 'wispkit.resolveLink', href: 'vscode://file//root/b.md:7', path: '/root/a.md' }, {} as MessageState))) as { ok: boolean; kind: string; path?: string; line?: number };
		expect(vscode).toMatchObject({ ok: true, kind: 'file', path: '/root/b.md', line: 7 });
		const outside = JSON.parse(bodyText(await handleMessage(makeCtx(runtime, ['/root']), { type: 'wispkit.resolveLink', href: '../outside.md', path: '/root/a.md' }, {} as MessageState))) as { ok: boolean };
		expect(outside.ok).toBe(false);
		const external = JSON.parse(bodyText(await handleMessage(makeCtx(runtime, ['/root']), { type: 'wispkit.resolveLink', href: 'https://example.com/x', path: '/root/a.md' }, {} as MessageState))) as { ok: boolean; kind: string; href?: string };
		expect(external).toMatchObject({ ok: true, kind: 'external', href: 'https://example.com/x' });
		const commandHref = 'command:vscode.open?' + encodeURIComponent(JSON.stringify(['file:///root/b.md']));
		const command = JSON.parse(bodyText(await handleMessage(makeCtx(runtime, ['/root']), { type: 'wispkit.resolveLink', href: commandHref, path: '/root/a.md' }, {} as MessageState))) as { ok: boolean; kind: string; path?: string };
		expect(command).toMatchObject({ ok: true, kind: 'file', path: '/root/b.md' });
	});

	it('独立端 wispkit.openLink 返回应用内 navigate，不再调用桌面 systemOpener', async () => {
		const runtime = makeRuntime('target');
		const ctx = makeCtx(runtime, ['/root'], { query: new URLSearchParams('lang=zh-CN&theme=dark') });
		const fileRes = JSON.parse(bodyText(await handleMessage(ctx, {
			type: 'wispkit.openLink', href: '../b.md', path: '/root/docs/a.md',
		}, {} as MessageState))) as { ok: boolean; navigate?: string };
		expect(fileRes.ok).toBe(true);
		expect(fileRes.navigate).toBeTruthy();
		const fileUrl = new URL(fileRes.navigate ?? '', 'http://127.0.0.1');
		expect(fileUrl.pathname).toBe('/view');
		expect(fileUrl.searchParams.get('path')).toBe('/root/b.md');
		expect(fileUrl.searchParams.get('lang')).toBe('zh-CN');
		expect(fileUrl.searchParams.get('theme')).toBe('dark');

		const externalRes = JSON.parse(bodyText(await handleMessage(makeCtx(runtime, ['/root']), {
			type: 'wispkit.openLink', href: 'https://example.com/x', path: '/root/a.md',
		}, {} as MessageState))) as { ok: boolean; navigate?: string };
		expect(externalRes).toMatchObject({ ok: true, navigate: 'https://example.com/x' });

		const outsideRes = JSON.parse(bodyText(await handleMessage(makeCtx(runtime, ['/root']), {
			type: 'wispkit.openLink', href: '../outside.md', path: '/root/a.md',
		}, {} as MessageState))) as { ok: boolean };
		expect(outsideRes.ok).toBe(false);
		expect((runtime.systemOpener as { openPath: ReturnType<typeof vi.fn> }).openPath).not.toHaveBeenCalled();
	});

	it('wispkit.subtree.systemTerminal 经 runtime.systemTerminal 启动并回传状态', async () => {
		const runtime = makeRuntime('x');
		const res = await handleMessage(makeCtx(runtime, ['/root']), { type: 'wispkit.subtree.systemTerminal', kind: 'linux-terminal', paths: ['/root'] }, {} as MessageState);
		const data = JSON.parse(bodyText(res)) as { type: string; message: string; kind: string };
		expect(data.type).toBe('wispkit.subtree.status');
		expect(data.kind).toBe('ok');
		expect(data.message).toContain('系统终端');
		expect((runtime.systemTerminal as { launch: ReturnType<typeof vi.fn> }).launch).toHaveBeenCalledWith('linux-terminal', '/root');
		const compareRes = await handleMessage(makeCtx(runtime, ['/root']), { type: 'wispkit.compare.systemTerminal', kind: 'linux-terminal', paths: ['/root'] }, {} as MessageState);
		const compareData = JSON.parse(bodyText(compareRes)) as { type: string; kind: string };
		expect(compareData.type).toBe('wispkit.subtree.status');
		expect(compareData.kind).toBe('ok');
		expect((runtime.systemTerminal as { launch: ReturnType<typeof vi.fn> }).launch).toHaveBeenCalledTimes(2);
	});
});

describe('页面 basePath', () => {
	it('basePath=/wispkit 时资源、桥和主题前缀全部正确', async () => {
		const runtime = makeRuntime('readonly body');
		const ctx = makeCtx(runtime, ['/root'], {
			method: 'GET',
			url: new URL('http://127.0.0.1/wispkit/view?path=/root/a.txt&view=readonly&theme=dark'),
			query: new URLSearchParams('path=/root/a.txt&view=readonly&theme=dark'),
			config: { platform: 'linux', host: '127.0.0.1', port: 0, root: '/root', token: 't', open: false, mediaRoot: '/media', basePath: '/wispkit' },
		});
		const res = await renderViewForKind('readonly', ctx, '/root/a.txt');
		const html = bodyText(res);
		expect(html).toContain('/wispkit/assets/readonly.js');
		expect(html).not.toContain('src="/assets/');
		expect(html).toContain("var base = \"/wispkit\"");
		expect(html).toContain('data-theme="dark"');
	});
});
