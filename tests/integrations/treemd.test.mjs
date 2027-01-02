import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { mkdtemp, readFile, rename, rm, symlink, unlink, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { createSession } from '../../out/integrations/treemd/index.mjs';

const example = new URL('../../submodules/tree.md/examples/minimal.tree.md', import.meta.url);
const original = await readFile(example, 'utf8');

async function fixture(t, readOnly = false) {
	const root = await mkdtemp(join(tmpdir(), 'wispkit-treemd-'));
	t.after(() => rm(root, { recursive: true, force: true }));
	const filePath = join(root, '学习计划.tree.md');
	await writeFile(filePath, original);
	const session = await createSession({ filePath, root, readOnly });
	const prefix = '/wispkit/editor/123';
	const server = createServer((req, res) => {
		if (req.url.startsWith(prefix)) return session.handle(req, res, req.url.slice(prefix.length));
		res.setHeader('content-type', 'text/html; charset=utf-8');
		res.end(`<script>window.changes=[];onmessage=({data})=>{if(data.source==='wispkit-dsh')changes.push(data.dirty)}</script>
			<iframe width="1420" height="850" src="${prefix}/?embed=1"></iframe>`);
	});
	await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
	t.after(() => { session.dispose(); server.close(); server.closeAllConnections(); });
	const url = `http://127.0.0.1:${server.address().port}`;
	const request = (path, options) => fetch(url + prefix + path, options);
	const get = () => request('/api/file?fresh=1');
	const put = (baseHash, content) => request('/api/file', {
		method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ baseHash, content }),
	});
	return { filePath, root, session, url, request, get, put };
}

test('TreeMD validates before atomic save and rejects stale, concurrent or malformed writes', async t => {
	const { filePath, get, put, request } = await fixture(t);
	const initial = await (await get()).json();
	assert.equal(initial.content, original);
	assert.equal(initial.fileName, '学习计划.tree.md');
	assert.equal(initial.readOnly, false);
	assert.equal((await request('/api/file', { method: 'PUT', body: '{' })).status, 400);
	const invalid = await put(initial.hash, 'not a TreeMD document');
	assert.equal(invalid.status, 422);
	assert.ok((await invalid.json()).errors.length);
	assert.equal(await readFile(filePath, 'utf8'), original);
	const updates = await Promise.all(['A', 'B'].map(label => put(initial.hash, `${original}\n${label}`)));
	assert.deepEqual(updates.map(r => r.status).sort(), [200, 409]);
	const current = await (await get()).json();
	assert.notEqual(current.hash, initial.hash);
	await writeFile(filePath, original);
	const conflict = await put(current.hash, 'invalid');
	assert.equal(conflict.status, 409);
	assert.equal((await conflict.json()).content, original);
	assert.equal(await readFile(filePath, 'utf8'), original);
});

test('TreeMD confines reads and saves to one live, authorized document', async t => {
	const { root, filePath, session, get, put, request } = await fixture(t, true);
	const initial = await (await get()).json();
	assert.equal(initial.readOnly, true);
	assert.equal((await put(initial.hash, `${original}\nupdate`)).status, 403);
	assert.equal(await readFile(filePath, 'utf8'), original);
	assert.equal((await request('/api/attachments', { method: 'POST' })).status, 404);
	assert.equal((await request('/api/file', { method: 'DELETE' })).status, 405);
	assert.equal((await request('/assets/%2e%2e%2fsecret')).status, 404);
	assert.equal((await get()).status, 200);
	const outside = await fixture(t);
	await assert.rejects(createSession({ filePath: outside.filePath, root }), { status: 403 });
	const link = join(root, 'link');
	await symlink(outside.root, link, 'junction');
	await assert.rejects(createSession({ filePath: join(link, '学习计划.tree.md'), root }), { status: 403 });
	await unlink(link);
	// Replacing a parent with a junction must not redirect an existing session.
	const parent = join(root, 'before');
	await rename(outside.root, parent);
	await symlink(root, outside.root, 'junction');
	assert.equal((await outside.get()).status, 403);
	assert.equal((await outside.put(initial.hash, `${original}\nupdate`)).status, 403);
	assert.equal(await readFile(filePath, 'utf8'), original);
	session.dispose();
	assert.equal((await get()).status, 410);
	await rename(filePath, join(root, 'other.md'));
	await assert.rejects(createSession({ filePath: join(root, 'other.md'), root }), { status: 403 });
});

test('TreeMD renders the real file in an iframe, saves edits and notifies the IDE', { skip: !process.env.TREEMD_BROWSER }, async t => {
	const { chromium } = await import('playwright-core');
	const { url, filePath } = await fixture(t);
	const executablePath = [process.env.BROWSER_PATH, 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
		'C:/Program Files/Google/Chrome/Application/chrome.exe', '/usr/bin/chromium'].find(p => p && existsSync(p));
	const browser = await chromium.launch({ executablePath, headless: true });
	t.after(() => browser.close());
	const page = await browser.newPage({ viewport: { width: 1480, height: 940 } });
	page.setDefaultTimeout(8000);
	const errors = [];
	page.on('pageerror', error => errors.push(error.message));
	page.on('console', message => { if (message.type() === 'error') t.diagnostic(message.text()); });
	await page.goto(url);
	const frame = page.frameLocator('iframe');
	await frame.locator('.vrow[data-id="367WA0"]').click();
	const input = frame.locator('textarea.title-input').first();
	await input.fill('Wispkit TreeMD 实测');
	await input.blur();
	await page.waitForFunction(() => window.changes.includes(true));
	const saved = await frame.locator('body').evaluate(() => window.__wispkitBridge.saveNow());
	assert.deepEqual(saved, { ok: true });
	await page.waitForFunction(() => window.changes.at(-1) === false);
	assert.match(await readFile(filePath, 'utf8'), /Wispkit TreeMD 实测/);
	await input.fill('本地未提交编辑');
	await input.blur();
	await page.waitForFunction(() => window.changes.at(-1) === true);
	await writeFile(filePath, original);
	const response = page.waitForResponse(r => r.request().method() === 'PUT');
	await frame.locator('#saveBtn').click();
	assert.equal((await response).status(), 409);
	assert.equal(await readFile(filePath, 'utf8'), original);
	assert.equal(await page.evaluate(() => window.changes.at(-1)), true);
	assert.deepEqual(errors, []);
});
