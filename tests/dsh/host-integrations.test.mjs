// Run after building the plugin: node --test tests/dsh/host-integrations.test.mjs
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import test from 'node:test'
import { createWispkitHandler } from '../../out/dsh-plugin/host/core.js'
import { elf } from '../../integrations/drawcode/elf-fixture.mjs'

async function fixture(t) {
	const root = await mkdtemp(join(tmpdir(), 'wispkit-dsh-integration-'))
	const handler = createWispkitHandler({}, { env: { WISPKIT_ROOTS: root } })
	const server = createServer(handler)
	await new Promise((resolve, reject) => server.once('error', reject).listen(0, '127.0.0.1', resolve))
	const origin = `http://127.0.0.1:${server.address().port}`
	const sessions = []
	t.after(async () => {
		try {
			for (const url of sessions) {
				const release = await fetch(url + '_release', { method: 'POST', headers: { origin }, signal: AbortSignal.timeout(5000) })
				assert.equal(release.status, 204)
			}
		} finally {
			await new Promise(resolve => server.close(resolve))
			await handler.dispose()
			await rm(root, { recursive: true, force: true })
		}
	})
	const write = (file, data) => writeFile(join(root, file), data)
	const open = async (view, file) => {
		const query = new URLSearchParams({ view, root, path: join(root, file), theme: 'light' })
		const res = await fetch(`${origin}/wispkit/view?${query}`, { signal: AbortSignal.timeout(30000) })
		const html = await res.text()
		assert.equal(res.status, 200, html.slice(-1000))
		assert.match(new URL(res.url).pathname, /^\/wispkit\/integrations\/[a-f0-9]+\/$/)
		const session = new URL(res.url)
		assert.equal(session.search, view === 'flowscope' ? '?theme=light' : '')
		session.search = ''
		sessions.push(session.href)
		const json = async (path, body, method = 'POST') => {
			const response = await fetch(new URL(path, session), {
				method: body ? method : 'GET', signal: AbortSignal.timeout(30000),
				headers: { origin, 'content-type': 'application/json' }, body: JSON.stringify(body),
			})
			const data = await response.json()
			assert(response.ok, JSON.stringify(data))
			return data
		}
		return { html, json }
	}
	return { open, root, write }
}

test('DSH /wispkit: TreeMD opens a selected file and saves against its revision', async t => {
	const { open, root, write } = await fixture(t)
	const file = '中文 计划.tree.md'
	const original = await readFile(new URL('../../submodules/tree.md/examples/minimal.tree.md', import.meta.url), 'utf8')
	await write(file, original)
	const { json } = await open('treemd', file)
	const initial = await json('api/file')
	assert.equal(initial.content, original)
	await json('api/file', { baseHash: initial.hash, content: original + '\nDSH-test\n' }, 'PUT')
	assert.match(await readFile(join(root, file), 'utf8'), /DSH-test/)
})

test('DSH /wispkit: Drawcode reads ELF signal metadata', async t => {
	const { open, write } = await fixture(t)
	await write('board.o', elf())
	const { json } = await open('drawcode', 'board.o')
	assert.equal((await json('model?open=1')).model.signals[0].name, 'voltage')
})

test('DSH /wispkit: FlowScope binds the CSV and reads a plotted series', async t => {
	const { open, write } = await fixture(t)
	await write('signal.csv', 'time,speed\n0,22\n1,33\n2,44\n')
	const { json } = await open('flowscope', 'signal.csv')
	const { datasets } = await json('api/datasets')
	assert.equal(datasets[0].name, 'signal.csv')
	assert.deepEqual((await json(`api/datasets/${datasets[0].id}/series`, { x: 'time', y: 'speed' })).y, [22, 33, 44])
})

test('DSH /wispkit: file and directory menus use the selected input for conversion', async t => {
	const { root, open, write } = await fixture(t)
	await mkdir(join(root, 'docs'))
	await write('docs/demo.md', '# DSH conversion')
	for (const path of ['docs/demo.md', 'docs']) {
		const { html, json } = await open('convert', path)
		assert.match(html, /md2html/)
		const { outputs } = await json('convert', { action: 'md2html' })
		assert.equal(outputs.length, 1)
		assert.match(await readFile(outputs[0], 'utf8'), /DSH conversion/)
	}
})
