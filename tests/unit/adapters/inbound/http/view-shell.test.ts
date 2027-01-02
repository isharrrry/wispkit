import { describe, expect, it, vi } from 'vitest';
import { JSDOM } from 'jsdom';
import { createPosixPathOps } from '../../../../../src/application/shared/path-ops.js';
import { GuardPath, ResolveView, type StandaloneRuntime, type SystemOpener } from '../../../../../src/application/standalone/index.js';
import { renderViewForKind } from '../../../../../src/adapters/inbound/http/handlers/view.js';
import { handleMessage, type MessageState } from '../../../../../src/adapters/inbound/http/handlers/message.js';
import type { HttpContext, HttpResponse } from '../../../../../src/adapters/inbound/http/types.js';

function bodyText(res: HttpResponse): string {
	return new TextDecoder().decode(res.body);
}

interface StorageDeviceFixture {
	readonly id: string;
	readonly name: string;
	readonly children: readonly Record<string, unknown>[];
}

function makeRuntime(devices: readonly StorageDeviceFixture[], isDirectory: (p: string) => boolean = () => false, text = 'hello readonly\n'): StandaloneRuntime {
	const bytes = new TextEncoder().encode(text);
	const fileSystem = {
		readFile: vi.fn(async () => bytes),
		readText: vi.fn(async () => text),
		readDirectory: vi.fn(async () => []),
		stat: vi.fn(async (p: string) => ({ size: bytes.length, mtimeMs: 0, isDirectory: isDirectory(p) })),
		writeFile: vi.fn(async () => {}),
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
		processRunner: { exec: vi.fn(async () => ({ ok: true, code: 0, stdout: '', stderr: '' })) },
		systemOpener,
		clipboard: { writeText: vi.fn(async () => {}) },
		shortcutWriter: { rewrite: vi.fn(async () => {}) },
		pathOps: createPosixPathOps('/'),
		resolveView: new ResolveView(),
		guardPath: new GuardPath(createPosixPathOps('/')),
		listStorage: { execute: vi.fn(async () => ({ devices })) } as never,
	};
}

function makeCtx(runtime: StandaloneRuntime, root: string): HttpContext {
	return {
		method: 'GET',
		url: new URL('http://127.0.0.1/view'),
		headers: {},
		query: new URLSearchParams(),
		runtime,
		config: { platform: 'linux', host: '127.0.0.1', port: 0, root, token: 't', open: false, mediaRoot: '/media' },
		realRoot: root,
		roots: [root],
	};
}

describe('独立端视图外壳', () => {
	it('acquireVsCodeApi 桥在页面运行时脚本之前注入（经典脚本可直接调用），独立只读页不渲染解锁按钮', async () => {
		const ctx = makeCtx(makeRuntime([]), '/root');
		const res = await renderViewForKind('readonly', ctx, '/root/a.txt');
		const html = bodyText(res);
		const bridgeAt = html.indexOf('window.acquireVsCodeApi');
		const runtimeAt = html.indexOf('/assets/readonly.js');
		expect(bridgeAt).toBeGreaterThan(-1);
		expect(runtimeAt).toBeGreaterThan(-1);
		expect(bridgeAt).toBeLessThan(runtimeAt);
		expect(html.indexOf('charset="UTF-8"')).toBeLessThan(bridgeAt);
		expect(bridgeAt).toBeLessThan(html.indexOf('Content-Security-Policy'));
		expect(html).not.toContain('wispkit-readonly-unlock');
		expect(html).not.toContain('解锁编辑');
	});

	it('HTML 视图：桥只在 head 顶部注入一次，位于用户 head 脚本与 CSP meta 之前', async () => {
		const source = '<!doctype html><html><head><meta charset="utf-8"><script>window.__probe = typeof acquireVsCodeApi;</script>'
			+ '<meta http-equiv="Content-Security-Policy" content="default-src \'self\'"></head><body>hi \'</head>\'</body></html>';
		const ctx = makeCtx(makeRuntime([], undefined, source), '/root');
		const res = await renderViewForKind('html', ctx, '/root/page.html');
		const html = bodyText(res);
		expect(html.split('window.acquireVsCodeApi = function').length - 1).toBe(1);
		const bridgeAt = html.indexOf('window.acquireVsCodeApi = function');
		expect(bridgeAt).toBeLessThan(html.indexOf('<script>window.__probe'));
		expect(bridgeAt).toBeLessThan(html.indexOf('<meta http-equiv="Content-Security-Policy"'));
		expect(html).toContain("hi '</head>'");
	});

	it('二进制属性页（.lnk/.exe）同样先注入桥，且 CSP 放行同源 connect-src', async () => {
		const ctx = makeCtx(makeRuntime([]), '/root');
		const res = await renderViewForKind('binary', ctx, '/root/a.lnk');
		const html = bodyText(res);
		expect(html).toContain("connect-src 'self'");
		expect(html.indexOf('window.acquireVsCodeApi')).toBeLessThan(html.indexOf('/assets/binary.js'));
	});

	it('存储器视图渲染真实的 storageMount 文件夹与 storageInfo 子行', async () => {
		const devices: StorageDeviceFixture[] = [{
			id: 'storage:disk:0',
			name: 'Disk 0',
			children: [
				{ type: 'folder', storageMount: true, id: 'storage:mount:/mnt/c', name: 'C:', path: '/mnt/c', sizeText: '100 GB', tooltipText: 'tip', children: [] },
				{ type: 'storageInfo', id: 'storage:err', name: '失败', description: '说明文本', tooltip: '详情', children: [] },
			],
		}];
		const ctx = makeCtx(makeRuntime(devices), '/root');
		const res = await renderViewForKind('storage', ctx, '');
		const html = bodyText(res);
		const dom = new JSDOM(html, {
			runScripts: 'dangerously',
			beforeParse(window) {
				(window as unknown as { fetch: () => Promise<unknown> }).fetch = async () => ({ json: async () => ({ store: { roots: [] } }) });
				(window as unknown as { prompt: () => null }).prompt = () => null;
			},
		});
		const devicesEl = dom.window.document.getElementById('devices');
		expect(devicesEl).not.toBeNull();
		expect(devicesEl?.textContent).toContain('Disk 0');
		expect(devicesEl?.querySelectorAll('.mount').length).toBe(1);
		expect(devicesEl?.querySelectorAll('.info').length).toBe(1);
		expect(devicesEl?.textContent).toContain('C:');
		expect(devicesEl?.textContent).toContain('失败');
		dom.window.close();
	});

	it('对比视图右栏默认是允许根 realRoot，左栏不再带误导性的主目录回退提示', async () => {
		const ctx = makeCtx(makeRuntime([]), '/root');
		const res = await renderViewForKind('compare', ctx, '/root/sub');
		const dom = new JSDOM(bodyText(res));
		const meta = dom.window.document.getElementById('wispkit-compare-config');
		expect(meta).not.toBeNull();
		const config = JSON.parse(meta?.getAttribute('data-wispkit') || '{}') as { panes?: { id: string; root: string; note?: string }[] };
		const left = config.panes?.find(p => p.id === 'left');
		const right = config.panes?.find(p => p.id === 'right');
		expect(left?.root).toBe('/root/sub');
		expect(left?.note).toBeUndefined();
		expect(right?.root).toBe('/root');
		dom.window.close();
	});

	it('对比视图 navigate/up/refresh 返回 root+level，子目录 read 不改写根，并拒绝根外路径', async () => {
		const runtime = makeRuntime([], p => p === '/root/sub' || p === '/root');
		const ctx = makeCtx(runtime, '/root');
		const state: MessageState = { clipboard: undefined, compareRoots: { left: '/root' } };

		const nav = await handleMessage(ctx, { type: 'wispkit.compare.navigate', pane: 'left', input: '/root/sub', requestId: 'r1' }, state);
		const navMessages = JSON.parse(bodyText(nav)) as { type: string; root?: string; path?: string; pane?: string }[];
		expect(Array.isArray(navMessages)).toBe(true);
		expect(navMessages[0]?.type).toBe('wispkit.compare.root');
		expect(navMessages[0]?.root).toBe('/root/sub');
		expect(navMessages[1]?.type).toBe('wispkit.compare.level');
		expect(navMessages[1]?.path).toBe('/root/sub');
		expect(state.compareRoots.left).toBe('/root/sub');

		const refresh = await handleMessage(ctx, { type: 'wispkit.compare.refresh', pane: 'left', requestId: 'r2' }, state);
		expect(JSON.parse(bodyText(refresh)).type).toBe('wispkit.compare.level');
		expect(JSON.parse(bodyText(refresh)).path).toBe('/root/sub');

		// 展开子目录会发 compare.read；它不能把栏根改写成子目录。
		const childRead = await handleMessage(ctx, { type: 'wispkit.compare.read', pane: 'left', path: '/root/sub/deep', requestId: 'r2b' }, state);
		expect(JSON.parse(bodyText(childRead)).path).toBe('/root/sub/deep');
		expect(state.compareRoots.left).toBe('/root/sub');

		const up = await handleMessage(ctx, { type: 'wispkit.compare.up', pane: 'left', requestId: 'r3' }, state);
		const upMessages = JSON.parse(bodyText(up)) as { type: string; root?: string }[];
		expect(upMessages[0]?.type).toBe('wispkit.compare.root');
		expect(upMessages[0]?.root).toBe('/root');
		expect(state.compareRoots.left).toBe('/root');

		const top = await handleMessage(ctx, { type: 'wispkit.compare.up', pane: 'left', requestId: 'r4' }, state);
		expect(JSON.parse(bodyText(top)).type).toBe('wispkit.compare.status');

		const outside = await handleMessage(ctx, { type: 'wispkit.compare.navigate', pane: 'left', input: '/etc', requestId: 'r5' }, state);
		const outsideReply = JSON.parse(bodyText(outside));
		expect(outsideReply.type).toBe('wispkit.compare.status');
		expect(outsideReply.kind).toBe('error');
		expect(state.compareRoots.left).toBe('/root');
	});

	it('对比视图首次 read 初始化栏根', async () => {
		const runtime = makeRuntime([], p => p === '/root/sub' || p === '/root');
		const ctx = makeCtx(runtime, '/root');
		const state: MessageState = { clipboard: undefined, compareRoots: {} };
		await handleMessage(ctx, { type: 'wispkit.compare.read', pane: 'right', path: '/root/sub', requestId: 'init' }, state);
		expect(state.compareRoots.right).toBe('/root/sub');
	});
});
