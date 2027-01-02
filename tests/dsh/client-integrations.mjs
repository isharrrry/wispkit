// 验证客户端向 IDE 提交的注册契约与动作；不渲染 UI，不访问用户工作区。
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'

export function checkClientIntegrations(bundle) {
	let plugin
	const loader = { load({ factory }) { plugin = factory(() => ({})) } }
	runInNewContext(bundle, { window: { __ModuleLoader__: loader } }, { timeout: 3000 })
	const calls = []
	const records = new Map()
	const ideCode = {
		openTextDocument() {},
		openDocument(path, { providerId }) { calls.push([providerId, path]) },
		openTool(id, props) { calls.push([id, props.root, props.path]) },
	}
	for (const kind of ['Tool', 'SidebarPanel', 'Command', 'Menu', 'EditableDocument']) {
		const entries = new Map()
		records.set(kind, entries)
		ideCode[`register${kind}`] = entry => {
			assert(!entries.has(entry.id), `duplicate ${entry.id}`)
			entries.set(entry.id, entry)
			return () => entries.delete(entry.id)
		}
	}
	const cleanup = []
	plugin.apply({ ideCode, effect(fn) { cleanup.push(fn()) } })
	const docs = [...records.get('EditableDocument').values()]
	assert.equal(docs.length, 13)
	assert.equal(records.get('Tool').get('wispkit.convert').keepAlive, true)
	for (const view of ['treemd', 'drawcode', 'flowscope', 'markdown']) assert.equal(records.get('EditableDocument').get(`wispkit.${view}`).keepAlive, true)
	for (const [view, names] of Object.entries({
		treemd: ['a.TREE.MD'], markdown: ['a.md', 'a.tree.markdown'],
		drawcode: ['x.dll', 'x.SO', 'x.out', 'x.a', 'x.o'],
		flowscope: ['a.csv', 'a.tsv', 'a.parquet', 'a.mat', 'a.MF4'],
		executable: ['x.exe'],
	})) {
		for (const name of names) {
			const matches = docs.filter(doc => doc.auto && doc.matches({ path: name })).sort((a, b) => b.priority - a.priority)
			assert.equal(matches[0]?.id, `wispkit.${view}`, name)
			if (view === 'treemd') assert(matches[0].priority > matches[1].priority)
		}
	}
	const menus = records.get('Menu')
	const convert = menus.get('wispkit.convert.menu')
	const root = 'D:/project'
	for (const path of ['a.md', 'a.markdown', 'word.doc', 'word.docx', 'd/book.yml', 'BOOK.YAML', 'a.c', 'a.hpp', 'a.cs']) {
		assert(convert.when({ root, kind: 'file', path }), path)
	}
	for (const path of ['x.csv', 'a.mmd', 'a.md.tmp', 'cookbook.yaml', 'note.txt']) assert(!convert.when({ root, path }), path)
	assert(!convert.when({ root, paths: ['a.md', 'b.md'] }))
	const dir = { root, kind: 'dir', path: 'folder.csv' }
	assert(!menus.get('wispkit.openWith.menu').when(dir))
	assert(convert.when(dir))
	convert.run(dir)
	assert.deepEqual(calls.pop(), ['wispkit.convert', root, `${root}/folder.csv`])
	menus.get('wispkit.tab.convert.menu').run({ root, path: '中文 a.md', activePath: 'other.md' })
	assert.deepEqual(calls.pop(), ['wispkit.convert', root, `${root}/中文 a.md`])
	menus.get('wispkit.openWith.menu').run({ root, path: 'a.tree.md' })
	assert.deepEqual(calls.pop(), ['wispkit.treemd', 'a.tree.md'])
	menus.get('wispkit.asMarkdown.menu').run({ root, path: 'a.tree.md' })
	assert.deepEqual(calls.pop(), ['wispkit.markdown', 'a.tree.md'])
	for (const dispose of cleanup.reverse()) dispose?.()
	for (const entries of records.values()) assert.equal(entries.size, 0)
}

const source = readFileSync(new URL('../../src/adapters/inbound/dsh/client/index.js', import.meta.url), 'utf8')
checkClientIntegrations(`window.__ModuleLoader__.load({factory(require){\n${source}\n}})`)
