#!/usr/bin/env node
/**
 * wispkit-dsh 发布包自检（不启动服务器；先运行 npm run build:dsh）：
 *   ① 纯逻辑解析 demo.mmd / demo.md 并渲染 graph3d 页面；
 *   ② Host 核心：允许根解析、同源写校验；
 *   ③ client.js 构建产物：13 个可编辑文档 provider、资源管理面板、工具/菜单/命令。
 * 用法：先 npm run compile（产出 out/web 与 out/node），再 npm run build:dsh，再 npm run test:dsh。
 */
import { existsSync, readFileSync, realpathSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { checkClientIntegrations } from './client-integrations.mjs'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..')
const pluginRoot = join(root, 'out', 'dsh-plugin')
const pure = await import(pathToFileURL(join(pluginRoot, 'host', 'pure.js')).href)
const core = await import(pathToFileURL(join(pluginRoot, 'host', 'core.js')).href)

let passed = 0
let failed = 0
const check = (name, cond, detail) => {
  if (cond) {
    passed += 1
    console.log(`  ok   ${name}`)
  } else {
    failed += 1
    console.error(`  FAIL ${name}${detail === undefined ? '' : ` — ${detail}`}`)
  }
}

// ① 纯逻辑解析
const mmdPath = join(pluginRoot, 'demo', 'demo.mmd')
const mdPath = join(pluginRoot, 'demo', 'demo.md')
const mmdText = readFileSync(mmdPath, 'utf8')
const kindMmd = pure.graphSourceKind(mmdPath)
const mmdElements = pure.extractElementsForSource(kindMmd, mmdText, 'demo')
check('demo.mmd 解析出节点', mmdElements.length >= 1 && mmdElements[0].nodes.length >= 3, `elements=${mmdElements.length}`)
const mdText = readFileSync(mdPath, 'utf8')
const kindMd = pure.graphSourceKind(mdPath)
const mdElements = pure.extractElementsForSource(kindMd, mdText, 'demo')
check('demo.md 围栏解析出流程图', mdElements.length >= 1 && mdElements[0].kind === 'flowchart', `elements=${mdElements.length}`)
const first = mmdElements[0]
check('节点含 id/label', first.nodes.every((n) => typeof n.id === 'string' && typeof n.label === 'string'))

// ② 页面渲染
const html = pure.renderGraph3dPage({
  title: '3D：demo.mmd',
  csp: "default-src 'none'; script-src 'self' 'nonce-x'",
  nonce: 'x',
  runtimeScript: '/wispkit/assets/graph3d.js',
  runtimeStyle: '/wispkit/assets/graph3d.css',
  payload: { fileName: 'demo.mmd', filePath: mmdPath, elements: mmdElements },
})
check('页面含数据 meta', html.includes('wispkit-3d-data'))
check('页面含运行时脚本', html.includes('/wispkit/assets/graph3d.js'))
check('页面含样式引用', html.includes('/wispkit/assets/graph3d.css'))
check('页面含主题/选择器结构', html.includes('wispkit-3d-toolbar') && html.includes('wispkit-3d-panes'))

// ③ Host 允许根
const demoRoots = await core.resolveAllowedRoots({}, {}, join(pluginRoot, 'demo'))
check('无工作区时回退打包 demo 根', demoRoots.length === 1 && demoRoots[0].toLowerCase().includes('demo'), `roots=${demoRoots.join(';')}`)
const fakeWs = join(tmpdirSafe(), 'wispkit-selftest-ws')
const wsRoots = await core.resolveAllowedRoots({ get: (name) => (name === 'workspaceRegistry' ? { list: () => [{ id: 'w', path: fakeWs }] } : undefined) }, {}, join(pluginRoot, 'demo'))
// 目录不存在时被忽略并回退 demo（避免依赖真实临时目录存在）
const envRegistry = {
  list: () => [{ id: 'w2', defaultEnvironmentId: 'env-1' }],
  environments: { get: (id) => id === 'env-1' ? { id, resources: [{ kind: 'dir', path: pluginRoot }] } : undefined },
}
const envWsRoots = await core.resolveAllowedRoots({ get: (name) => (name === 'workspaceRegistry' ? envRegistry : undefined) }, {}, join(pluginRoot, 'demo'))
const expectedPluginRoot = realpathSync(pluginRoot).toLowerCase()
check('无效工作区被忽略并回退，DSH environments 工作区资源可用', wsRoots.length === 1 && envWsRoots.length === 1 && envWsRoots[0].toLowerCase() === expectedPluginRoot, `roots=${wsRoots.join(';')}; env=${envWsRoots.join(';')}`)
const envRoots = await core.resolveAllowedRoots({ get: () => undefined }, { WISPKIT_ROOTS: `${pluginRoot};${pluginRoot}` }, join(pluginRoot, 'demo'))
check('WISPKIT_ROOTS 生效且去重', envRoots.length === 1, `roots=${envRoots.join(';')}`)

// ④ 同源写校验
const req = (method, origin) => ({ method, headers: origin ? { host: '127.0.0.1:3080', origin } : { host: '127.0.0.1:3080' } })
check('GET 不额外限制（依赖 DSH 鉴权）', core.dshAuthorize(req('GET'), new URL('http://127.0.0.1:3080/')) === undefined)
check('同源 POST 通过', core.dshAuthorize(req('POST', 'http://127.0.0.1:3080'), new URL('http://127.0.0.1:3080/')) === undefined)
check('跨源 POST 拒绝', Boolean(core.dshAuthorize(req('POST', 'http://evil.example'), new URL('http://127.0.0.1:3080/'))))
check('Sec-Fetch-Site cross-site 拒绝', Boolean(core.dshAuthorize({ method: 'POST', headers: { host: '127.0.0.1:3080', 'sec-fetch-site': 'cross-site' } }, new URL('http://127.0.0.1:3080/'))))

// ⑤ 构建产物文件
check('host/core.js 已生成', existsSync(join(pluginRoot, 'host', 'core.js')))
check('host/pure.js 已生成', existsSync(join(pluginRoot, 'host', 'pure.js')))
const mediaFiles = ['graph3d.js', 'graph3d.css', 'markdown.js', 'markdown.css', 'mermaid-lib.js', 'mermaid.js', 'image.js', 'video.js', 'html.js', 'xaml.js', 'readonly.js', 'binary.js', 'subtree.js', 'compare.js']
check('media 包含全部页面资源', mediaFiles.every((name) => existsSync(join(pluginRoot, 'media', name))), mediaFiles.filter((name) => !existsSync(join(pluginRoot, 'media', name))).join(','))

// ⑥ client.js 内容
const clientJs = join(pluginRoot, 'client.js')
const clientText = existsSync(clientJs) ? readFileSync(clientJs, 'utf8') : ''
check('client.js 含模块注册', clientText.includes('__ModuleLoader__') && clientText.includes('wispkit-dsh'))
check('client.js 声明 ideCode 注入', clientText.includes('ideCode'))
checkClientIntegrations(clientText)
check('client.js 注册 13 个 provider 并按实际目标分发文件、目录转换操作', clientText.includes('registerEditableDocument') && ['wispkit.markdown', 'wispkit.mermaid', 'wispkit.image', 'wispkit.video', 'wispkit.html', 'wispkit.xaml', 'wispkit.shellLink', 'wispkit.executable', 'wispkit.readonlyAuto', 'wispkit.text'].every((id) => clientText.includes(id)))
check('client.js 含 3D/子树/对比工具', clientText.includes('wispkit.graph3d') && clientText.includes('wispkit.subtree') && clientText.includes('wispkit.compare'))
check('client.js 含资源管理面板与存储器', clientText.includes('registerSidebarPanel') && clientText.includes('wispkit.panel') && clientText.includes('自定义资源管理') && clientText.includes('存储器'))
check('client.js 含右键菜单与命令', clientText.includes('registerMenu') && clientText.includes('wispkit.openGraph3d.menu') && clientText.includes('wispkit.resourceTree.addGroup') && clientText.includes('openTextDocument'))
check('client.js 含 DSH 自定义 API 使用', clientText.includes('openTextDocument') && clientText.includes('providerId'))

console.log(`\n${passed} passed, ${failed} failed`)
process.exit(failed === 0 ? 0 : 1)

function tmpdirSafe() {
  return process.env.TEMP || process.env.TMP || '/tmp'
}
