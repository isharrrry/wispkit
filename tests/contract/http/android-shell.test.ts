import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import * as http from 'node:http';
import * as os from 'node:os';
import * as path from 'node:path';
import * as fs from 'node:fs/promises';
import { buildStandaloneRuntime } from '../../../src/composition/standalone.js';
import { readStandaloneHttpConfig } from '../../../src/composition/config.js';
import { createRouter } from '../../../src/adapters/inbound/http/router.js';

const token = 'android-shell-token';
let server: http.Server;
let base = '';
let root = '';
let extraRoot = '';
let previousExtraRoots: string | undefined;

function request(urlPath: string): Promise<{ status: number; body: string; headers: http.IncomingHttpHeaders }> {
	return new Promise((resolve, reject) => {
		const req = http.request(`http://127.0.0.1:${base}${urlPath}`, res => {
			const chunks: Buffer[] = [];
			res.on('data', chunk => chunks.push(chunk as Buffer));
			res.on('end', () => resolve({ status: res.statusCode ?? 0, body: Buffer.concat(chunks).toString('utf8'), headers: res.headers }));
		});
		req.on('error', reject);
		req.end();
	});
}

/** Extract and decode a `data-wispkit` config attribute from a rendered page. */
function readConfig(body: string, metaId: string): any {
	const pattern = new RegExp(`id="${metaId}"[^>]*data-wispkit="([^"]*)"`);
	const match = pattern.exec(body);
	if (!match) {throw new Error(`missing ${metaId}`);}
	const decoded = (match[1] ?? '').replace(/&quot;/g, '"').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&#39;/g, "'");
	return JSON.parse(decoded);
}

beforeAll(async () => {
	root = await fs.mkdtemp(path.join(os.tmpdir(), 'wispkit-android-shell-'));
	await fs.writeFile(path.join(root, 'README.md'), '# Hello\n\nBody', 'utf8');
	await fs.mkdir(path.join(root, 'assets'));
	await fs.writeFile(path.join(root, 'assets', 'sample.txt'), 'sample', 'utf8');
	extraRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'wispkit-android-extra-'));
	await fs.writeFile(path.join(extraRoot, 'direct.md'), '# Direct root\n\nLive content', 'utf8');
	previousExtraRoots = process.env.WISPKIT_EXTRA_ROOTS;
	process.env.WISPKIT_EXTRA_ROOTS = extraRoot;
	const runtime = buildStandaloneRuntime(process.platform);
	const realRoot = await runtime.fileSystem.realpath(root);
	const config = readStandaloneHttpConfig({
		platform: process.platform,
		host: '127.0.0.1',
		port: 0,
		root,
		token,
		open: false,
		mediaRoot: path.resolve(process.cwd(), 'media'),
	});
	server = http.createServer(createRouter({ runtime, config, realRoot }));
	await new Promise<void>(resolve => server.listen(0, '127.0.0.1', () => resolve()));
	const address = server.address();
	base = typeof address === 'object' && address ? String(address.port) : '';
});

afterAll(async () => {
	await new Promise<void>(resolve => server.close(() => resolve()));
	if (previousExtraRoots === undefined) {delete process.env.WISPKIT_EXTRA_ROOTS;}
	else {process.env.WISPKIT_EXTRA_ROOTS = previousExtraRoots;}
});

describe('Android v2 多标签壳 (/app)', () => {
	it('renders the tabbed shell with locked viewport, assets, and an HttpOnly session cookie', async () => {
		const res = await request(`/app?token=${token}&lang=en`);
		expect(res.status).toBe(200);
		expect(res.body).toContain('id="wk-app"');
		expect(res.body).toContain('/assets/android-shell.js');
		expect(res.body).toContain('/assets/android-shell.css');
		expect(res.body).toContain('user-scalable=no');
		expect(res.body).toContain('data-wispkit=');
		expect(res.body).not.toContain(token);
		const cookie = String(res.headers['set-cookie'] ?? '');
		expect(cookie).toContain('wispkit_token=');
		expect(cookie).toContain('HttpOnly');
	});

	it('Compare accepts right/ws, lists folder shortcuts and filters Android-incompatible commands', async () => {
		const q = new URLSearchParams({
			path: root,
			view: 'compare',
			right: path.join(root, 'assets'),
			ws: root,
			android: '1',
			lang: 'en',
			token,
		});
		const res = await request(`/view?${q.toString()}`);
		expect(res.status).toBe(200);
		expect(res.body).toContain('user-scalable=no');
		const config = readConfig(res.body, 'wispkit-compare-config');
		expect(config.panes).toHaveLength(2);
		expect(config.panes[0].root).toBe(await fs.realpath(root));
		expect(config.panes[1].root).toBe(await fs.realpath(path.join(root, 'assets')));
		const allLocations = (config.locationGroups ?? []).flatMap((group: any) => group.locations ?? []);
		expect(allLocations.some((location: any) => location.label === '当前工作区')).toBe(true);
		expect(allLocations.some((location: any) => location.label === 'assets')).toBe(true);
		const ids = (config.commands ?? []).map((command: any) => command.id);
		expect(ids).toContain('wispkit.subtree.openDefault');
		expect(ids).not.toContain('wispkit.subtree.openInSystemExplorer');
		expect(ids).not.toContain('wispkit.subtree.openInTerminal');
		expect(ids).not.toContain('wispkit.subtree.systemTerminal');
	});

	it('Subtree on Android hides terminal/system-explorer commands but keeps openDefault + copy path', async () => {
		const q = new URLSearchParams({
			path: root,
			view: 'subtree',
			android: '1',
			lang: 'zh-CN',
			token,
		});
		const res = await request(`/view?${q.toString()}`);
		expect(res.status).toBe(200);
		expect(res.body).toContain('user-scalable=no');
		const config = readConfig(res.body, 'wispkit-subtree-config');
		const ids = (config.commands ?? []).map((command: any) => command.id);
		expect(ids).toContain('wispkit.subtree.openDefault');
		expect(ids).toContain('copyFilePath');
		expect(ids).not.toContain('wispkit.subtree.openInSystemExplorer');
		expect(ids).not.toContain('wispkit.subtree.openInTerminal');
		expect(ids).not.toContain('wispkit.subtree.systemTerminal');
	});

	it('allows an extra root (Android /storage) for in-place /app, /view and /api/tree', async () => {
		const app = await request(`/app?token=${token}&lang=en`);
		expect(app.status).toBe(200);
		const config = readConfig(app.body, 'wk-config');
		expect(config.allowedRoots).toContain(await fs.realpath(extraRoot));
		expect(config.allowedRoots).toContain(await fs.realpath(root));
		const view = await request(`/view?path=${encodeURIComponent(path.join(extraRoot, 'direct.md'))}&android=1&lang=zh-CN&token=${token}`);
		expect(view.status).toBe(200);
		expect(view.body).toContain('Direct root');
		expect(view.body).toContain('Live content');
		const tree = await request(`/api/tree?path=${encodeURIComponent(extraRoot)}&token=${token}`);
		expect(tree.status).toBe(200);
		expect(tree.body).toContain('direct.md');
	});
});
