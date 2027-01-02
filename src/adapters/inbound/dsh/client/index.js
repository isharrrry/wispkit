/**
 * wispkit-dsh 客户端贡献（factory 函数体，由 scripts/build.mjs 包进
 * window.__ModuleLoader__.load({ id:'wispkit-dsh', factory(require){ ... } })）。
 *
 * 对齐 Wispkit VS Code 扩展的主要能力：
 * - 11 个默认格式 provider + 全局只读兜底 + 显式 wispkit.text
 * - 自定义资源管理（资源树 + 存储器）侧栏面板
 * - 3D 图 / 子树 / 对比浏览工具页（iframe 复用独立 Web 页面）
 * - 右键菜单（文件树条目 / 空白 / 标签）与完整命令集
 * 只用共享 React（require('react')），不打包第二份 React，不访问 window.__IDE_CODE__。
 */
const React = require('react')
let ReactDOM = null
try { ReactDOM = require('react-dom') } catch (e) { ReactDOM = null }
const { createElement: h, useState, useEffect, useCallback, useRef, useMemo } = React

const BASE = '/wispkit'

const STYLE = {
  root: {
    display: 'flex', flexDirection: 'column', height: '100%', minHeight: 0,
    background: 'var(--wp-bg, #1e1e1e)', color: 'var(--wp-text, #e6e6e6)',
    fontSize: 13, fontFamily: 'var(--wp-font, system-ui, sans-serif)',
  },
  row: { display: 'flex', alignItems: 'center', gap: 6 },
  toolbar: { display: 'flex', flexWrap: 'wrap', gap: 4, padding: '6px 8px', borderBottom: '1px solid var(--wp-border, #333)', alignItems: 'center' },
  tabbar: { display: 'flex', gap: 2, padding: '4px 6px 0', borderBottom: '1px solid var(--wp-border, #333)' },
  tab: active => ({
    padding: '6px 10px', border: 0, borderBottom: active ? '2px solid var(--wp-accent, #4c8bf5)' : '2px solid transparent',
    background: 'transparent', color: active ? 'var(--wp-text, #e6e6e6)' : 'var(--wp-dim, #9d9d9d)',
    cursor: 'pointer', fontSize: 12,
  }),
  button: {
    padding: '3px 8px', borderRadius: 4, border: '1px solid var(--wp-border, #444)',
    background: 'var(--wp-layer, #2d2d2d)', color: 'inherit', cursor: 'pointer', fontSize: 12,
  },
  primary: {
    padding: '5px 12px', borderRadius: 4, border: 0, background: 'var(--wp-accent, #4c8bf5)', color: '#fff', cursor: 'pointer', fontSize: 12,
  },
  danger: {
    padding: '5px 12px', borderRadius: 4, border: 0, background: '#a1260d', color: '#fff', cursor: 'pointer', fontSize: 12,
  },
  input: {
    padding: '5px 7px', borderRadius: 4, border: '1px solid var(--wp-border, #444)',
    background: 'var(--wp-bg, #252525)', color: 'inherit', fontSize: 12, minWidth: 0,
  },
  panelBody: { flex: '1 1 auto', minHeight: 0, overflow: 'auto', padding: '8px 8px 16px' },
  hint: { color: 'var(--wp-dim, #9d9d9d)', fontSize: 12 },
  error: { color: '#e06c6c', fontSize: 12, marginBottom: 6 },
  nodeRow: selected => ({
    display: 'flex', alignItems: 'center', gap: 4, padding: '3px 4px', borderRadius: 4,
    cursor: 'pointer', userSelect: 'none', background: selected ? 'var(--wp-layer2, rgba(255,255,255,0.08))' : 'transparent',
  }),
  menu: {
    position: 'fixed', zIndex: 2147483000, minWidth: 180, maxHeight: '70vh', overflow: 'auto',
    background: 'var(--wp-overlay, #2b2b2b)', color: 'inherit', border: '1px solid var(--wp-border, #555)',
    borderRadius: 6, padding: 4, boxShadow: '0 8px 28px rgba(0,0,0,0.45)',
  },
  menuItem: {
    display: 'flex', alignItems: 'center', gap: 8, width: '100%', padding: '5px 8px', border: 0, borderRadius: 4,
    background: 'transparent', color: 'inherit', cursor: 'pointer', fontSize: 12, textAlign: 'left',
  },
  modalBackdrop: {
    position: 'fixed', inset: 0, zIndex: 2147483001, background: 'rgba(0,0,0,0.45)',
    display: 'flex', alignItems: 'center', justifyContent: 'center',
  },
  modal: {
    width: 420, maxWidth: '92vw', maxHeight: '80vh', overflow: 'auto', padding: 14, borderRadius: 8,
    background: 'var(--wp-overlay, #252526)', color: 'inherit', border: '1px solid var(--wp-border, #555)',
    boxShadow: '0 12px 40px rgba(0,0,0,0.55)', display: 'flex', flexDirection: 'column', gap: 8,
  },
}

const FORMATS = [
  { id: 'wispkit.treemd', view: 'treemd', label: 'Wispkit TreeMD', re: /\.tree\.md$/i, priority: 120, keepAlive: true },
  { id: 'wispkit.drawcode', view: 'drawcode', label: 'Wispkit Drawcode', re: /\.(dll|so|out|a|o)$/i, keepAlive: true },
  { id: 'wispkit.flowscope', view: 'flowscope', label: 'Wispkit FlowScope', re: /\.(csv|tsv|parquet|mat|mf4)$/i, keepAlive: true },
  { id: 'wispkit.markdown', view: 'markdown', label: 'Wispkit Markdown', re: /\.(md|markdown)$/i, keepAlive: true },
  { id: 'wispkit.mermaid', view: 'mermaid', label: 'Wispkit Mermaid（图形浏览）', re: /\.(mmd|mermaid)$/i },
  { id: 'wispkit.image', view: 'image', label: 'Wispkit Image', re: /\.(png|jpe|jpe?g|jfif|bmp|gif|ico|webp|avif|apng|svg|heic|heif|tiff?|jxl)$/i },
  { id: 'wispkit.video', view: 'video', label: 'Wispkit Video', re: /\.(mp4|m4v|mov|webm|ogv|mkv|avi|wmv|flv|mpe?g|m2ts|3gp|3g2|rm|rmvb)$/i },
  { id: 'wispkit.html', view: 'html', label: 'Wispkit HTML', re: /\.(html?)$/i },
  { id: 'wispkit.xaml', view: 'xaml', label: 'Wispkit XAML（源码 + 渲染）', re: /\.xaml$/i },
  { id: 'wispkit.shellLink', view: 'binary', label: 'Wispkit 快捷方式', re: /\.lnk$/i },
  { id: 'wispkit.executable', view: 'binary', label: 'Wispkit 可执行文件', re: /\.exe$/i },
]
const READONLY_FORMAT = { id: 'wispkit.text', view: 'readonly', label: 'Wispkit 只读文本' }
const READONLY_AUTO_FORMAT = { id: 'wispkit.readonlyAuto', view: 'readonly', label: 'Wispkit 只读文本（全局只读模式）' }
const ALL_FORMATS = [...FORMATS, READONLY_FORMAT]
const SOURCE_RE = /\.(md|markdown|mmd|mermaid)$/i
const CONVERT_RE = /(?:\.(?:md|markdown|docx?|c|cpp|cc|h|hpp|hh|cs)|(?:^|[\\/])book\.ya?ml)$/i

function integrationText(key) {
  const labels = {
    convert: ['转换与生成…', 'Convert or generate…', 'Convertir o generar…'],
    hint: ['请右键单个文档、源码或目录，选择「转换与生成…」。', 'Right-click a document, source file or folder and select “Convert or generate…”.', 'Haz clic derecho en un documento, archivo fuente o carpeta y elige «Convertir o generar…».'],
    markdown: ['用 Markdown 预览', 'Preview as Markdown', 'Vista previa de Markdown'],
    save: ['编辑器还未就绪，无法保存。', 'Editor not ready. Could not save.', 'El editor aún no está listo. No se pudo guardar.'],
    busy: ['当前转换仍在进行，未切换目标。请完成或取消后重试。', 'Conversion in progress. Finish or cancel it before choosing another target.', 'Conversión en curso. Finalízala o cancélala antes de elegir otro destino.'],
  }
  return labels[key][dshLocale === 'en' ? 1 : dshLocale === 'es' ? 2 : 0]
}

let conversionRequest = 0
function openConversion(api, root, path) {
  if (path) api?.openTool?.('wispkit.convert', { root: root || '', path: toAbs(root, path), requestId: ++conversionRequest })
}

function refreshGeneratedFiles() {
  emitResourcesChanged()
  activeApi?.refreshExplorer?.()
}

function enc(value) { return encodeURIComponent(String(value == null ? '' : value)) }
function basename(p) {
  const parts = String(p || '').split(/[\\/]/).filter(Boolean)
  return parts[parts.length - 1] || String(p || '')
}
function dirname(p) {
  const s = String(p || '').replace(/[\\/]+$/, '')
  const i = Math.max(s.lastIndexOf('/'), s.lastIndexOf('\\'))
  return i > 0 ? s.slice(0, i) : s
}
function isAbsolute(p) { return /^[A-Za-z]:[\\/]/.test(p) || p.startsWith('/') || p.startsWith('\\\\') }
function toAbs(root, p) {
  const value = String(p || '')
  if (!value || isAbsolute(value)) return value
  const r = String(root || '').replace(/[\\/]+$/, '')
  return r ? r + '/' + value.replace(/^[\\/]+/, '') : value
}
function toRel(root, p) {
  const value = String(p || '')
  const r = String(root || '').replace(/[\\/]+$/, '')
  if (!value || !r) return value
  const norm = v => v.replace(/\\/g, '/').replace(/\/+$/, '')
  const nv = norm(value)
  const nr = norm(r)
  if (nv === nr) return ''
  if (nv.toLowerCase().startsWith(nr.toLowerCase() + '/')) return nv.slice(nr.length + 1)
  return value
}
function formatForPath(path, includeReadonly) {
  const value = String(path || '')
  for (const f of FORMATS) if (f.re.test(value)) return f
  return includeReadonly ? READONLY_FORMAT : null
}
function readPathsFromCtx(ctx) {
  if (!ctx) return []
  if (Array.isArray(ctx.paths) && ctx.paths.length > 0) return ctx.paths.filter(p => typeof p === 'string' && p)
  if (typeof ctx.path === 'string' && ctx.path) return [ctx.path]
  if (typeof ctx.activePath === 'string' && ctx.activePath) return [ctx.activePath]
  return []
}

async function hostJson(root, path, options) {
  const sep = path.includes('?') ? '&' : '?'
  const url = BASE + path + (root ? `${sep}root=${enc(root)}` : '')
  const res = await fetch(url, options)
  const text = await res.text()
  let data
  try { data = text ? JSON.parse(text) : {} } catch (e) { data = { error: text || String(e) } }
  if (!res.ok) throw new Error(data && data.error ? data.error : `HTTP ${res.status}`)
  return data
}
async function hostMessage(root, body) {
  return hostJson(root, '/api/message' + (root ? `?root=${enc(root)}` : ''), {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
  })
}

/* ── 文档 / 工具 iframe 控制器与资源变更通知 ─────────────────────────── */
const docControllers = new Map()
function ctrlKey(root, path) { return `${String(root || '')}\u0000${String(path || '')}` }
const resourceListeners = new Set()
function emitResourcesChanged() {
  for (const fn of [...resourceListeners]) {
    try { fn() } catch (e) { /* ignore */ }
  }
}
let activeApi = null
let activeReadOnly = false
let lastPanelNode = null
const panelCommandListeners = new Set()
let pendingPanelCommand = null
const readonlyListeners = new Set()
function setActiveReadOnly(value) {
  activeReadOnly = value === true
  for (const fn of [...readonlyListeners]) {
    try { fn(activeReadOnly) } catch (e) { /* ignore */ }
  }
}

/* ── 插件设置（localStorage 持久化，默认 IDE 内打开链接） ─────────────── */
const SETTINGS_KEY = 'wispkit-dsh:settings'
const DEFAULT_SETTINGS = { openLinksInIde: true, mermaidTheme: 'vscode', confirmDelete: true }
function loadWispkitSettings() {
  try {
    const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(SETTINGS_KEY) : null
    const parsed = raw ? JSON.parse(raw) : null
    return Object.assign({}, DEFAULT_SETTINGS, parsed && typeof parsed === 'object' ? parsed : {})
  } catch (e) {
    return Object.assign({}, DEFAULT_SETTINGS)
  }
}
let wispkitSettings = loadWispkitSettings()
const settingsListeners = new Set()
function getWispkitSettings() { return wispkitSettings }
function updateWispkitSettings(patch) {
  wispkitSettings = Object.assign({}, wispkitSettings, patch || {})
  try { if (typeof localStorage !== 'undefined') localStorage.setItem(SETTINGS_KEY, JSON.stringify(wispkitSettings)) } catch (e) { /* ignore */ }
  for (const fn of [...settingsListeners]) {
    try { fn(wispkitSettings) } catch (e) { /* ignore */ }
  }
}

/* ── 语言与主题 ─────────────────────────────────────────────────────────── */
let dshLocale = 'zh-cn'
const localeListeners = new Set()
function notifyWispkitLocale() {
  for (const fn of [...localeListeners]) {
    try { fn() } catch (e) { /* ignore */ }
  }
}
function normalizeWispkitLocale(value) {
  const v = String(value == null ? '' : value).trim().toLowerCase().replace(/_/g, '-')
  if (!v) return ''
  if (v === 'zh' || v === 'zh-cn' || v === 'zh-hans' || v.startsWith('zh-')) return 'zh-cn'
  if (v === 'es' || v.startsWith('es-')) return 'es'
  if (v === 'en' || v.startsWith('en-')) return 'en'
  return ''
}
function detectWispkitLocale(ctx) {
  let hasLocaleService = false
  try {
    const loc = ctx && typeof ctx.get === 'function' ? ctx.get('locale') : null
    hasLocaleService = Boolean(loc && typeof loc.getSnapshot === 'function')
    const snap = hasLocaleService ? loc.getSnapshot() : null
    if (snap) {
      const raw = snap.active || snap.locale || snap.language || ''
      if (raw) return normalizeWispkitLocale(raw) || 'en'
    }
  } catch (e) { /* ignore */ }
  try {
    const fromDoc = normalizeWispkitLocale(typeof document !== 'undefined' && document.documentElement ? document.documentElement.lang : '')
    if (fromDoc) return fromDoc
    // 与 DSH 插件内置中文默认保持一致：没有 locale 服务时再看浏览器语言，有服务但尚未就绪时用 DSH 默认中文。
    if (!hasLocaleService) {
      const fromNav = normalizeWispkitLocale(typeof navigator !== 'undefined' ? navigator.language : '')
      if (fromNav) return fromNav
    }
  } catch (e) { /* ignore */ }
  return 'zh-cn'
}
function refreshWispkitLocale(ctx) {
  const next = detectWispkitLocale(ctx)
  if (next === dshLocale) return
  dshLocale = next
  notifyWispkitLocale()
}
function useWispkitLocale() {
  const [, setRevision] = useState(0)
  useEffect(() => {
    const listener = () => setRevision(value => value + 1)
    localeListeners.add(listener)
    return () => { localeListeners.delete(listener) }
  }, [])
  return dshLocale
}
function useWispkitSettings() {
  const [value, setValue] = useState(getWispkitSettings())
  useEffect(() => {
    const listener = next => setValue(next)
    settingsListeners.add(listener)
    return () => { settingsListeners.delete(listener) }
  }, [])
  return value
}
function themeNameOf(theme) {
  if (theme && typeof theme === 'object' && typeof theme.isDark === 'boolean') return theme.isDark ? 'dark' : 'light'
  try { return typeof window !== 'undefined' && window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light' } catch (e) { return 'light' }
}
function viewSrc(root, view, path, themeName, lang) {
  const target = `${BASE}/view?view=${enc(view)}&path=${enc(path)}&root=${enc(root || '')}`
  // 分析和转换由重定向生成独立会话。设置变化不能重开会话、丢失选区或中断转换。
  if (view === 'flowscope') return `${target}&theme=${themeName === 'dark' ? 'dark' : 'light'}`
  if (['treemd', 'drawcode', 'convert'].includes(view)) return target
  return `${target}&theme=${enc(themeName || 'light')}&lang=${enc(lang || dshLocale)}`
}

/** 解析并打开 Wispkit 页面里的链接：默认交给 DSH IDE 内部打开，关闭设置后交系统默认程序。 */
async function handleOpenLink(root, docAbs, href) {
  const link = String(href == null ? '' : href).trim()
  if (!link || !activeApi) return
  try {
    if (getWispkitSettings().openLinksInIde !== true) {
      await hostMessage(root || '', { type: 'wispkit.openLink', href: link, path: docAbs })
      return
    }
    const res = await hostMessage(root || '', { type: 'wispkit.resolveLink', href: link, path: docAbs })
    if (!res || !res.ok) return
    if (res.kind === 'external') {
      await hostMessage(root || '', { type: 'wispkit.openLink', href: res.href || link, path: docAbs })
      return
    }
    if (res.kind !== 'file' || !res.path) return
    const rootStr = root || ''
    const rel = toRel(rootStr, res.path)
    if (res.isDirectory) {
      if (typeof activeApi.openTool === 'function') activeApi.openTool('wispkit.subtree', { root: rootStr, path: res.path })
      return
    }
    const target = rel || res.path
    if (res.line) {
      let opened = false
      try { opened = activeApi.openDocument(target, { line: res.line, column: 1 }) } catch (e) { opened = false }
      // openDocument 只匹配已注册的 Wispkit 格式；普通文本（如 note.txt#L3）回退到 DSH 文本编辑器，避免行号链接静默失败。
      if (opened === false && typeof activeApi.openTextDocument === 'function') {
        try { await activeApi.openTextDocument(target, { line: res.line, column: 1 }) } catch (e) { /* ignore */ }
      }
    } else {
      try {
        const opened = activeApi.openDocument(target)
        if (opened === false && typeof activeApi.openTextDocument === 'function') await activeApi.openTextDocument(target)
      } catch (e) { /* ignore */ }
    }
  } catch (e) { /* ignore */ }
}

/** 命令面板触发的资源管理操作：面板已挂载就立即执行，未挂载则排队等挂载后消费。 */
function dispatchPanelCommand(cmd) {
  if (panelCommandListeners.size === 0) {
    pendingPanelCommand = cmd
    return
  }
  for (const listener of [...panelCommandListeners]) {
    try { listener(cmd) } catch (e) { /* ignore */ }
  }
}

function downloadTextFile(text, filename) {
  const blob = new Blob([text], { type: 'application/json' })
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = filename
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 2000)
}

async function exportResourceTree(root) {
  if (!root) { panelHint('请先在 DSH 打开一个工作区。', 'error'); return }
  try {
    const data = await hostJson(root || '', '/api/resource-tree', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'export' }),
    })
    if (data && typeof data.text === 'string') downloadTextFile(data.text, 'resource-tree.json')
  } catch (e) { /* ignore */ }
}

async function openResourceTreeStorage(root, api) {
  if (!root) { panelHint('请先在 DSH 打开一个工作区。', 'error'); return }
  try {
    const data = await hostJson(root || '', '/api/resource-tree', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'ensure' }),
    })
    const file = data && typeof data.file === 'string' ? data.file : ''
    if (!file) return
    if (api && typeof api.openTextDocument === 'function') {
      const rel = toRel(root || '', file)
      const ok = await api.openTextDocument(rel)
      if (!ok) await hostMessage(root || '', { type: 'wispkit.media.openExternal', path: file })
    } else {
      await hostMessage(root || '', { type: 'wispkit.media.openExternal', path: file })
    }
  } catch (e) { /* ignore */ }
}

function WispkitDocFrame(props) {
  const { root, path, theme, markDirty, kind, sandbox } = props
  const frameRef = useRef(null)
  const abs = toAbs(root, path)
  const themeName = themeNameOf(theme)
  const locale = useWispkitLocale()
  const wispkitSettings = useWispkitSettings()
  const [frameLocale, setFrameLocale] = useState(locale)
  const [frameTheme, setFrameTheme] = useState(themeName)
  const dirtyRef = useRef(false)
  useEffect(() => {
    // 语言/主题切换时重载视图以更新文案与配色；有未保存编辑时先保留旧 iframe，保存/变干净后再切换，避免丢改动。
    if (!dirtyRef.current) setFrameLocale(locale)
  }, [locale])
  useEffect(() => {
    if (!dirtyRef.current) setFrameTheme(themeName)
  }, [themeName])
  useEffect(() => {
    dirtyRef.current = false
    setFrameLocale(locale)
    setFrameTheme(themeName)
  }, [root, path])
  // Markdown 与 FlowScope 接受主题广播。保持初始 URL 不变，保留编辑、图表和选区。
  const initial = useRef({ themeName, locale })
  const src = kind === 'markdown' || kind === 'flowscope'
    ? viewSrc(root, kind, abs, initial.current.themeName, initial.current.locale)
    : viewSrc(root, kind, abs, frameTheme, frameLocale)
  useEffect(() => {
    if (kind !== 'markdown' && kind !== 'flowscope') return undefined
    const frame = frameRef.current
    if (!frame) return undefined
    const mermaidTheme = wispkitSettings.mermaidTheme || 'vscode'
    const send = () => {
      frame.contentWindow?.postMessage({ type: 'wispkit.theme', mode: themeName }, location.origin)
      if (kind === 'markdown') frame.contentWindow?.postMessage({ type: 'wispkit.mermaidTheme', theme: mermaidTheme }, location.origin)
    }
    send()
    frame.addEventListener('load', send)
    return () => frame.removeEventListener('load', send)
  }, [kind, themeName, wispkitSettings.mermaidTheme])
  useEffect(() => {
    const ctrl = {
      save: async () => {
        // 沙箱 iframe（HTML 视图）没有 allow-same-origin，跨源访问 contentWindow 属性会抛 SecurityError；本就没有可保存编辑。
        if (sandbox) return { ok: true, noop: true }
        try {
          const win = frameRef.current && frameRef.current.contentWindow
          const bridge = win && win.__wispkitBridge
          if (bridge && typeof bridge.saveNow === 'function') {
            return await bridge.saveNow()
          }
          if (dirtyRef.current || kind === 'treemd') return { ok: false, error: integrationText('save') }
        } catch (e) {
          return { ok: false, error: String(e && e.message ? e.message : e) }
        }
        return { ok: true, noop: true }
      },
    }
    docControllers.set(ctrlKey(root, path), ctrl)
    return () => {
      if (docControllers.get(ctrlKey(root, path)) === ctrl) docControllers.delete(ctrlKey(root, path))
    }
  }, [root, path, sandbox, kind])
  useEffect(() => {
    const onMessage = event => {
      const frame = frameRef.current
      if (!frame || event.source !== frame.contentWindow) return
      const data = event.data
      if (!data || data.source !== 'wispkit-dsh') return
      if (data.type === 'dirty') {
        dirtyRef.current = data.dirty === true
        if (!dirtyRef.current) { setFrameLocale(locale); setFrameTheme(themeName) }
        if (typeof markDirty === 'function') markDirty(data.dirty === true)
      } else if (data.type === 'filesChanged' && kind === 'drawcode' && event.origin === location.origin) refreshGeneratedFiles()
      else if (data.type === 'openLink' && typeof data.href === 'string') void handleOpenLink(root, abs, data.href)
    }
    window.addEventListener('message', onMessage)
    return () => window.removeEventListener('message', onMessage)
  }, [markDirty, root, path, abs, locale, themeName, kind])
  return h('div', { style: { flex: '1 1 auto', minHeight: 0, minWidth: 0, width: '100%', height: '100%', display: 'flex' } },
    h('iframe', {
      ref: frameRef, src, title: path || kind, sandbox: sandbox || undefined,
      style: { flex: 1, border: 0, width: '100%', height: '100%', minHeight: 0, background: 'transparent' },
    }))
}

function makeDocumentProvider(format, auto, priority) {
  return {
    id: format.id,
    label: format.label,
    priority: priority == null ? 100 : priority,
    auto: auto !== false,
    keepAlive: format.keepAlive === true,
    matches: ({ basename: name, path }) => {
      const target = typeof name === 'string' && name ? name : basename(path)
      if (format.id === 'wispkit.readonlyAuto') {
        return activeReadOnly && !formatForPath(target, false)
      }
      return format.id === 'wispkit.text' ? true : format.re.test(target)
    },
    readDocument: async ({ root, path }) => ({ content: { kind: format.view, path }, revision: '0' }),
    renderDocument: props => h(WispkitDocFrame, Object.assign({}, props, {
      kind: format.view,
      // 不可信 HTML 不能通过同源 iframe 访问 DSH 宿主页面；用无 same-origin 的沙箱隔离。
      sandbox: format.view === 'html' ? 'allow-scripts allow-forms allow-modals allow-popups allow-downloads' : undefined,
    })),
    saveDocument: async ({ root, path, revision }) => {
      const ctrl = docControllers.get(ctrlKey(root, path))
      if (!ctrl && format.keepAlive) throw new Error(integrationText('save'))
      if (ctrl && typeof ctrl.save === 'function') {
        const result = await ctrl.save()
        if (result && result.ok === false) throw new Error(result.error || '保存失败')
      }
      return { revision: String(Date.now()) }
    },
    disposeDocument: ({ root, path }) => { docControllers.delete(ctrlKey(root, path)) },
  }
}

/* ── 工具页：3D / 子树 / 对比 ─────────────────────────────────────────── */
/** 打开 DSH IDE 内置终端（可选目录）；优先用扩展 API 的 openTerminal，失败时给出提示。 */
function openBuiltInTerminal(root, target) {
  const cwd = target || root || ''
  if (activeApi && typeof activeApi.openTerminal === 'function') {
    try { if (activeApi.openTerminal({ cwd }) === true) return true } catch (e) { /* ignore */ }
  }
  panelHint('当前 DSH IDE 未提供内置终端接口，请使用系统终端选项。', 'error')
  return false
}

/** 工具 iframe 请求打开条目：文件按默认规则在 DSH IDE 内打开，文件夹切到子树工具。 */
function openToolPath(root, target, isDirectory) {
  if (!activeApi || !target) return
  if (isDirectory) {
    if (typeof activeApi.openTool === 'function') activeApi.openTool('wispkit.subtree', { root: root || '', path: target })
    return
  }
  const rel = toRel(root || '', target)
  let opened = false
  try { opened = activeApi.openDocument(rel || target) } catch (e) { opened = false }
  if (opened === false && typeof activeApi.openTextDocument === 'function') {
    try { void Promise.resolve(activeApi.openTextDocument(rel || target)).catch(() => {}) } catch (e) { /* ignore */ }
  }
}

function FrameTool(props, view, externalRef) {
  const root = typeof props.root === 'string' ? props.root : ''
  const rawPath = typeof props.path === 'string' && props.path
    ? props.path
    : (typeof props.file === 'string' ? props.file : (typeof props.left === 'string' ? props.left : ''))
  const abs = toAbs(root, rawPath)
  const themeName = themeNameOf(props.theme)
  const locale = useWispkitLocale()
  const localRef = useRef(null)
  const frameRef = externalRef || localRef
  useEffect(() => {
    const onMessage = event => {
      const frame = frameRef.current
      if (!frame || event.source !== frame.contentWindow) return
      const data = event.data
      if (!data || data.source !== 'wispkit-dsh') return
      if (event.origin !== location.origin) return
      if (data.type === 'openPath' && typeof data.path === 'string') {
        if (data.view === 'convert') openConversion(activeApi, root, data.path)
        else openToolPath(root, data.path, data.isDirectory === true)
      } else if (data.type === 'filesChanged' && view === 'convert') refreshGeneratedFiles()
      else if (data.type === 'openTerminal') openBuiltInTerminal(root, typeof data.path === 'string' && data.path ? data.path : root)
    }
    window.addEventListener('message', onMessage)
    return () => window.removeEventListener('message', onMessage)
  }, [root, view])
  const src = abs ? viewSrc(root, view, abs, themeName, locale) : ''
  return h('div', { className: 'wispkit-dsh-root', 'data-tool-id': props.toolId, style: Object.assign({}, STYLE.root, { height: '100%', width: '100%', minHeight: 0, minWidth: 0 }) },
    abs
      ? h('iframe', { ref: frameRef, src, title: view, style: { flex: 1, border: 0, width: '100%', height: '100%', minHeight: 0, background: 'transparent' } })
      : h('div', { style: { padding: 16, opacity: 0.8 } },
          view === 'convert' ? integrationText('hint') : view === 'graph3d'
            ? '请从资源管理器右键 .md / .mmd 文件选择「3D 可视化浏览」，或先打开一个 Markdown / Mermaid 文件再执行命令。'
            : view === 'subtree'
              ? '请从资源管理器右键文件夹选择「浏览子树」，或从 Wispkit 资源管理里点击文件夹。'
              : '请从 Wispkit 资源管理点击「对比」或从文件夹菜单打开对比浏览。'),
    h('div', { style: { display: 'none' } }, h('button', { type: 'button', onClick: () => props.closeTool && props.closeTool() }, '关闭')))
}

function Graph3dTool(props) { return FrameTool(props, 'graph3d') }
function SubtreeTool(props) { return FrameTool(props, 'subtree') }
function CompareTool(props) { return FrameTool(props, 'compare') }
function ConvertTool(props) {
  const frameRef = useRef(null)
  const [target, setTarget] = useState({ path: props.path, root: props.root })
  const [blocked, setBlocked] = useState(false)
  useWispkitLocale()
  useEffect(() => {
    if (target.path === props.path && target.root === props.root) { setBlocked(false); return }
    if (frameRef.current?.contentWindow?.__wispkitBusy) {
      setBlocked(true)
      return
    }
    setBlocked(false)
    setTarget({ path: props.path, root: props.root })
  }, [props.path, props.root, props.requestId, target])
  const tool = FrameTool({ ...props, ...target }, 'convert', frameRef)
  return h('div', { style: { display: 'flex', flexDirection: 'column', height: '100%', minHeight: 0 } },
    blocked ? h('div', { role: 'status', style: { padding: 8 } }, integrationText('busy')) : null,
    h('div', { style: { flex: 1, minHeight: 0 } }, tool))
}

/* ── 侧栏面板：自定义资源管理 + 存储器 ───────────────────────────────── */
function Modal(props) {
  return portalToBody(h('div', { className: 'wp-modal-backdrop', style: props.vars, onMouseDown: e => { if (e.target === e.currentTarget && props.onClose) props.onClose() } },
    h('div', { className: 'wp-modal', role: 'dialog', 'aria-modal': 'true', 'aria-label': props.title },
      h('div', { className: 'wp-modal-head' },
        h('span', null, props.title),
        h('button', { type: 'button', className: 'wp-btn', onClick: props.onClose }, '取消')),
      props.children)))
}

function flattenTree(nodes, depth = 0, out = []) {
  for (const node of nodes || []) {
    out.push({ node, depth })
    if (node.children && node.children.length) flattenTree(node.children, depth + 1, out)
  }
  return out
}
function descendants(node, set = new Set()) {
  set.add(node.id)
  for (const child of node.children || []) descendants(child, set)
  return set
}
function findNode(nodes, id, found = null) {
  for (const node of nodes || []) {
    if (found) return found
    if (node.id === id) return node
    const child = findNode(node.children || [], id)
    if (child) return child
  }
  return found
}
function isWinPlatform() {
  try { return /Win/i.test(navigator.platform || navigator.userAgent || '') } catch (e) { return true }
}

const PANEL_CSS = ".wispkit-dsh-panel{box-sizing:border-box;flex:1 1 auto;min-height:0;width:100%;font-family:var(--wp-font,system-ui,sans-serif)}\n.wispkit-dsh-panel *{box-sizing:border-box}\n.wp-header{display:flex;align-items:center;gap:8px;padding:4px 8px 0;border-bottom:1px solid var(--wp-border);flex:0 0 auto}\n.wp-header-icon{flex:0 0 auto;margin-bottom:4px;margin-left:6px}\n.wp-tabs{display:flex;gap:2px;flex:1 1 auto}\n.wp-tab{appearance:none;background:transparent;border:0;border-bottom:2px solid transparent;color:var(--wp-dim);padding:8px 10px 7px;font:inherit;font-size:12px;cursor:pointer;white-space:nowrap}\n.wp-tab:hover{color:var(--wp-text)}\n.wp-tab[aria-selected=\"true\"]{color:var(--wp-text);border-bottom-color:var(--wp-accent);font-weight:600}\n.wp-meta{margin:8px 8px 0;padding:8px 10px;border:1px solid var(--wp-border);border-radius:6px;background:color-mix(in srgb,var(--wp-layer) 70%,transparent);font-size:11px;line-height:1.5;color:var(--wp-dim);flex:0 0 auto}\n.wp-meta-label{color:var(--wp-dim);opacity:.85;margin-right:4px}\n.wp-meta-path{display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;color:var(--wp-text);word-break:break-all;font-family:ui-monospace,SFMono-Regular,Consolas,monospace;font-size:11px}\n.wp-meta-sub{margin-top:2px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}\n.wp-notice{margin:6px 8px 0;padding:6px 9px;border-radius:5px;font-size:12px;line-height:1.45;border:1px solid transparent;flex:0 0 auto;word-break:break-word}\n.wp-notice-info{background:color-mix(in srgb,var(--wp-accent) 16%,transparent);border-color:color-mix(in srgb,var(--wp-accent) 45%,transparent);color:var(--wp-text)}\n.wp-notice-error{background:rgba(224,108,108,.14);border-color:rgba(224,108,108,.45);color:#ffb4b4}\n.wp-notice-ok{background:rgba(78,201,110,.13);border-color:rgba(78,201,110,.4);color:#a6e3b5}\n.wp-toolbar{display:flex;flex-wrap:wrap;gap:6px;align-items:center;padding:8px;flex:0 0 auto}\n.wp-icon{display:block;flex:0 0 auto}\n.wp-sr-only{position:absolute!important;width:1px!important;height:1px!important;padding:0!important;margin:-1px!important;overflow:hidden!important;clip:rect(0 0 0 0)!important;white-space:nowrap!important;border:0!important}\n.wp-toolbar .wp-btn{flex:0 0 auto;min-width:30px;height:30px;padding:0 7px}\n.wp-btn{appearance:none;display:inline-flex;align-items:center;justify-content:center;gap:4px;white-space:nowrap;padding:4px 8px;min-height:26px;border-radius:5px;border:1px solid var(--wp-border);background:var(--wp-layer);color:var(--wp-text);font:inherit;font-size:11.5px;cursor:pointer}\n.wp-btn:hover:not(:disabled){border-color:var(--wp-accent);background:var(--wp-layer2)}\n.wp-btn:disabled{opacity:.42;cursor:default}\n.wp-btn-primary{border-color:var(--wp-accent);background:var(--wp-accent);color:#fff}\n.wp-btn-primary:hover:not(:disabled){background:color-mix(in srgb,var(--wp-accent) 85%,#000);border-color:var(--wp-accent)}\n.wp-btn-danger{border-color:rgba(224,108,108,.5);color:#ffb4b4}\n.wp-btn-icon{width:24px;min-height:24px;padding:0;font-size:14px;line-height:1}\n.wp-body{flex:1 1 auto;min-height:0;overflow:auto;padding:0 8px 14px}\n.wp-tree-empty{padding:18px 12px;border:1px dashed var(--wp-border);border-radius:8px;color:var(--wp-dim);font-size:12px;line-height:1.6;text-align:center}\n.wp-node{margin:2px 0}\n.wp-node-row{display:flex;align-items:center;gap:6px;min-height:28px;padding:3px 4px;border-radius:5px;cursor:pointer;user-select:none;color:var(--wp-text)}\n.wp-node-row:hover{background:color-mix(in srgb,var(--wp-layer2) 75%,transparent)}\n.wp-node-row.is-selected{background:color-mix(in srgb,var(--wp-accent) 22%,transparent);box-shadow:inset 2px 0 0 var(--wp-accent)}\n.wp-node-caret{width:14px;flex:0 0 auto;text-align:center;color:var(--wp-dim);font-size:10px}\n.wp-node-icon{width:16px;flex:0 0 auto;text-align:center}\n.wp-node-name{flex:1 1 auto;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:12.5px}\n.wp-node-path{flex:0 1 auto;max-width:46%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:var(--wp-dim);font-size:10.5px}\n.wp-children{margin-left:14px;padding-left:2px;border-left:1px solid color-mix(in srgb,var(--wp-border) 55%,transparent)}\n.wp-card{border:1px solid var(--wp-border);border-radius:8px;background:color-mix(in srgb,var(--wp-layer) 65%,transparent);margin:8px 0;overflow:hidden}\n.wp-card-head{display:flex;align-items:center;gap:6px;padding:8px 10px;border-bottom:1px solid var(--wp-border);font-weight:600;font-size:12.5px;color:var(--wp-text);min-width:0}\n.wp-card-head > span:last-child{flex:1 1 auto;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}\n.wp-device-icon{font-size:14px}\n.wp-mount{padding:8px 10px;border-top:1px solid color-mix(in srgb,var(--wp-border) 60%,transparent)}\n.wp-mount:first-child{border-top:0}\n.wp-mount-head{display:flex;align-items:baseline;gap:6px;min-width:0}\n.wp-mount-name{flex:1 1 auto;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:12px;color:var(--wp-text)}\n.wp-mount-size{flex:0 0 auto;font-size:10.5px;color:var(--wp-dim)}\n.wp-mount-path{margin-top:2px;font-size:10.5px;color:var(--wp-dim);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}\n.wp-mount-actions{display:grid;grid-template-columns:1fr 1fr;gap:4px;margin-top:6px}\n.wp-mount-actions .wp-btn{width:100%}\n.wp-info{padding:5px 10px;font-size:11px;color:var(--wp-dim);border-top:1px solid color-mix(in srgb,var(--wp-border) 45%,transparent);line-height:1.45}\n.wp-info:first-child{border-top:0}\n.wp-modal-backdrop{position:fixed;inset:0;z-index:2147483110;background:rgba(0,0,0,.45);display:flex;align-items:center;justify-content:center;padding:16px}\n.wp-modal{width:min(440px,94vw);max-height:82vh;overflow:auto;padding:14px;border-radius:10px;background:var(--wp-overlay);color:var(--wp-text);border:1px solid var(--wp-border);box-shadow:0 16px 48px rgba(0,0,0,.55);display:flex;flex-direction:column;gap:10px;font-size:12.5px}\n.wp-modal-head{display:flex;align-items:center;justify-content:space-between;font-weight:600;font-size:13px}\n.wp-field{display:flex;flex-direction:column;gap:4px}\n.wp-label{font-size:11px;color:var(--wp-dim)}\n.wp-input,.wp-select,.wp-textarea{width:100%;padding:6px 8px;border-radius:6px;border:1px solid var(--wp-border);background:var(--wp-bg);color:var(--wp-text);font:inherit;font-size:12px;outline:none}\n.wp-input:focus,.wp-select:focus,.wp-textarea:focus{border-color:var(--wp-accent)}\n.wp-textarea{min-height:120px;font-family:ui-monospace,SFMono-Regular,Consolas,monospace;resize:vertical}\n.wp-row{display:flex;align-items:center;gap:6px}\n.wp-grow{flex:1 1 auto;min-width:0}\n.wp-modal-actions{display:flex;justify-content:flex-end;gap:6px;margin-top:2px}\n.wp-settings-modal{width:min(660px,94vw);max-height:86vh;padding:0;gap:0;overflow:hidden}\n.wp-settings-modal .wp-modal-head{padding:12px 14px;border-bottom:1px solid var(--wp-border);font-size:14px}\n.wp-settings-body{padding:12px 14px 14px;overflow:auto;display:flex;flex-direction:column;gap:10px}\n.wp-settings-footer{display:flex;justify-content:space-between;align-items:center;gap:8px;padding-top:4px}\n.wp-settings-hint{margin-top:6px;font-size:11px;line-height:1.5;color:var(--wp-dim)}\n.wp-node-row .wp-btn-icon{opacity:.65}\n.wp-node-row:hover .wp-btn-icon{opacity:1}\n.wp-picker{border:1px solid var(--wp-border);border-radius:6px;padding:6px;max-height:190px;overflow:auto;background:var(--wp-bg)}\n.wp-picker-path{font-size:11px;color:var(--wp-dim);word-break:break-all;margin-bottom:4px}\n.wp-picker-item{display:block;width:100%;text-align:left;border:0;background:transparent;color:var(--wp-text);padding:5px 6px;border-radius:4px;cursor:pointer;font:inherit;font-size:12px}\n.wp-picker-item:hover{background:var(--wp-layer2)}\n.wp-menu{position:fixed;z-index:2147483000;min-width:196px;max-height:72vh;overflow:auto;background:var(--wp-overlay);color:var(--wp-text);border:1px solid var(--wp-border);border-radius:8px;padding:4px;box-shadow:0 12px 32px rgba(0,0,0,.5)}\n.wp-menu-item{display:flex;align-items:center;gap:8px;width:100%;padding:6px 9px;border:0;border-radius:5px;background:transparent;color:inherit;cursor:pointer;font:inherit;font-size:12px;text-align:left}\n.wp-menu-item:hover{background:var(--wp-layer2)}\n.wp-menu-item.is-danger{color:#ff8f8f}\n.wp-settings{padding:12px;gap:10px}\n.wp-settings-title{margin:0 0 2px;font-size:15px;font-weight:600;color:var(--wp-text)}\n.wp-settings-sub{margin:0;font-size:11.5px;color:var(--wp-dim);line-height:1.5}\n.wp-section{border:1px solid var(--wp-border);border-radius:8px;background:color-mix(in srgb,var(--wp-layer) 65%,transparent);padding:10px 12px}\n.wp-section-title{margin:0 0 8px;font-size:12.5px;font-weight:600;color:var(--wp-text)}\n.wp-toggle{display:flex;align-items:flex-start;gap:9px;cursor:pointer}\n.wp-toggle input{appearance:none;flex:0 0 auto;width:34px;height:19px;margin:1px 0 0;border-radius:999px;background:color-mix(in srgb,var(--wp-dim) 55%,transparent);position:relative;cursor:pointer;transition:background .15s}\n.wp-toggle input::after{content:'';position:absolute;top:2px;left:2px;width:15px;height:15px;border-radius:50%;background:#fff;transition:left .15s}\n.wp-toggle input:checked{background:var(--wp-accent)}\n.wp-toggle input:checked::after{left:17px}\n.wp-toggle-text{flex:1 1 auto;min-width:0}\n.wp-toggle-title{display:block;font-size:12.5px;color:var(--wp-text);font-weight:500}\n.wp-toggle-desc{display:block;margin-top:2px;font-size:11px;line-height:1.5;color:var(--wp-dim)}\n.wp-chip-list{display:flex;flex-wrap:wrap;gap:5px}\n.wp-chip{padding:2px 7px;border-radius:999px;border:1px solid var(--wp-border);background:var(--wp-bg);font-size:10.5px;color:var(--wp-dim)}\n.wp-kv{font-size:11.5px;line-height:1.55;color:var(--wp-dim)}\n.wp-kv code{font-family:ui-monospace,SFMono-Regular,Consolas,monospace;color:var(--wp-text);font-size:11px;word-break:break-all}\n.wp-root-list{margin:0;padding:0;list-style:none;display:flex;flex-direction:column;gap:4px}\n.wp-root-list li{padding:4px 6px;border-radius:4px;background:var(--wp-bg);font-family:ui-monospace,SFMono-Regular,Consolas,monospace;font-size:10.5px;color:var(--wp-text);word-break:break-all}\n"
const WISPKIT_DSH_VERSION = '0.1.0'
function normalizePathForCompare(value) {
  return String(value == null ? '' : value).replace(/\\/g, '/').replace(/\/+$/, '').toLowerCase()
}
function pathWithinRoots(target, roots) {
  const n = normalizePathForCompare(target)
  if (!n) return false
  return (roots || []).some(root => {
    const r = normalizePathForCompare(root)
    return r !== '' && (n === r || n.startsWith(r + '/'))
  })
}
function PanelStyle() { return h('style', null, PANEL_CSS) }
/** 渲染到 body 的独立顶层，避免被 DSH 右侧停靠会话/IDE overlay 的层叠上下文盖住。 */
function portalToBody(node) {
  if (!node) return node
  if (ReactDOM && typeof ReactDOM.createPortal === 'function' && typeof document !== 'undefined' && document.body) {
    try {
      let host = document.getElementById('wispkit-dsh-portal')
      if (!host) {
        host = document.createElement('div')
        host.id = 'wispkit-dsh-portal'
        document.body.appendChild(host)
      }
      return ReactDOM.createPortal(node, host)
    } catch (e) { /* fallback inline */ }
  }
  return node
}
const WP_ICON_PATHS = {
  layers: ['M8 2 2 5l6 3 6-3-6-3z', 'M2 8l6 3 6-3', 'M2 11l6 3 6-3'],
  'folder-plus': ['M2 4.5h4l1.3 1.5H14v7.5H2z', 'M8 8v3.2M6.4 9.6h3.2'],
  refresh: ['M13 8a5 5 0 1 1-1.46-3.54', 'M13 3v2.8h-2.8'],
  compare: ['M2.5 3h4v10h-4z', 'M9.5 3h4v10h-4z'],
  export: ['M8 10.5V2.8', 'M5.2 5.6 8 2.8l2.8 2.8', 'M2.5 10.5v2.7h11v-2.7'],
  import: ['M8 2.5v7.7', 'M5.2 7.4 8 10.2l2.8-2.8', 'M2.5 10.5v2.7h11v-2.7'],
  code: ['M5.5 4 2 8l3.5 4', 'M10.5 4 14 8l-3.5 4'],
  settings: ['M2.5 4h11', 'M2.5 8h11', 'M2.5 12h11', 'M5.5 2.5v3', 'M10.5 6.5v3', 'M8 10.5v3'],
  close: ['M4 4l8 8M12 4l-8 8'],
}
function WpIcon(props) {
  const size = props && props.size ? props.size : 15
  const paths = WP_ICON_PATHS[props && props.name] || []
  return h('svg', { className: 'wp-icon', width: size, height: size, viewBox: '0 0 16 16', fill: 'none', stroke: 'currentColor', strokeWidth: 1.35, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': 'true', focusable: 'false' },
    paths.map((d, i) => h('path', { key: i, d })))
}
function WpIconButton(props) {
  const label = String(props.label || '')
  const title = props.disabled && props.disabledTitle ? props.disabledTitle : label
  return h('button', {
    type: 'button',
    className: 'wp-btn wp-btn-icon' + (props.primary ? ' wp-btn-primary' : '') + (props.className ? ' ' + props.className : ''),
    title,
    'aria-label': label,
    disabled: props.disabled === true,
    onClick: props.onClick,
  }, h(WpIcon, { name: props.icon, size: props.size || 15 }), h('span', { className: 'wp-sr-only' }, label))
}
function wpPaletteVars(theme) {
  const t = theme && typeof theme === 'object' ? theme : {}
  return {
    '--wp-bg': t.bg || '#1e1e1e',
    '--wp-layer': t.layer || t.bg || '#252526',
    '--wp-layer2': t.layer2 || t.layer || '#333',
    '--wp-overlay': t.overlay || t.layer || '#2b2b2b',
    '--wp-text': t.text || '#e6e6e6',
    '--wp-dim': t.textDim || '#9d9d9d',
    '--wp-accent': t.accent || '#4c8bf5',
    '--wp-border': t.layer2 || '#3a3a3a',
    '--wp-font': t.fontFamily || 'system-ui, sans-serif',
  }
}

function WispkitPanel(props) {
  useWispkitLocale()
  const { panelId, root: propRoot, openTool } = props
  const [tab, setTab] = useState('resources')
  const [health, setHealth] = useState({ roots: [], realRoot: '', usingFallbackRoot: false })
  const [store, setStore] = useState({ version: 1, roots: [] })
  const [file, setFile] = useState('')
  const [devices, setDevices] = useState([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState(null)
  const [menu, setMenu] = useState(null)
  const [dialog, setDialog] = useState(null)
  const [selectedId, setSelectedId] = useState('')
  const [collapsed, setCollapsed] = useState({})
  const [picker, setPicker] = useState(null)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const fileInputRef = useRef(null)

  // DSH 没有工作区时 /api/health 会用插件自带 demo 作为回退根；此时保持空态，避免误编辑 demo 目录。
  const root = propRoot || (health.usingFallbackRoot ? '' : (health.realRoot || health.roots[0])) || ''
  const showNotice = useCallback((text, kind) => {
    const value = String(text == null ? '' : text).trim()
    if (!value) return
    setError('')
    setNotice({ text: value, kind: kind === 'error' ? 'error' : kind === 'ok' ? 'ok' : 'info' })
  }, [])
  const ensureAllowed = useCallback(target => {
    if (!health.roots || health.roots.length === 0) return true
    if (pathWithinRoots(target, health.roots)) return true
    showNotice(`该路径不在 Wispkit 允许的根目录内，无法打开：${target}`, 'error')
    return false
  }, [health.roots, showNotice])

  useEffect(() => {
    if (!notice) return undefined
    const timer = setTimeout(() => setNotice(null), 4200)
    return () => clearTimeout(timer)
  }, [notice])

  const refreshHealth = useCallback(async () => {
    try {
      const data = await hostJson('', '/api/health')
      setHealth({
        roots: Array.isArray(data.roots) ? data.roots : [],
        realRoot: typeof data.realRoot === 'string' ? data.realRoot : '',
        usingFallbackRoot: data.usingFallbackRoot === true,
      })
    } catch (e) { /* ignore */ }
  }, [])

  const loadResources = useCallback(async () => {
    if (!root) return
    setLoading(true)
    try {
      const data = await hostJson(root, '/api/resource-tree')
      setStore(data.store && Array.isArray(data.store.roots) ? data.store : { version: 1, roots: [] })
      setFile(typeof data.file === 'string' ? data.file : '')
      setError('')
    } catch (e) { setError(String(e && e.message ? e.message : e)) }
    finally { setLoading(false) }
  }, [root])

  const loadStorage = useCallback(async () => {
    try {
      const data = await hostJson(root, '/api/storage')
      setDevices(Array.isArray(data.devices) ? data.devices : [])
    } catch (e) { setError(String(e && e.message ? e.message : e)) }
  }, [root])

  useEffect(() => { void refreshHealth() }, [refreshHealth])
  useEffect(() => { void loadResources() }, [loadResources])
  useEffect(() => {
    if (tab === 'storage') void loadStorage()
  }, [tab, loadStorage])
  useEffect(() => {
    const listener = () => { if (tab === 'resources') void loadResources(); else void loadStorage() }
    resourceListeners.add(listener)
    return () => { resourceListeners.delete(listener) }
  }, [tab, loadResources, loadStorage])
  useEffect(() => {
    const close = () => setMenu(null)
    window.addEventListener('click', close)
    window.addEventListener('blur', close)
    return () => { window.removeEventListener('click', close); window.removeEventListener('blur', close) }
  }, [])
  useEffect(() => {
    const handler = cmd => {
      if (!cmd || typeof cmd !== 'object') return
      setTab('resources')
      if (cmd.type === 'newGroup') {
        setDialog({ type: 'new', parentId: cmd.parentId || '', isFolder: false, name: '', path: '' })
      } else if (cmd.type === 'newFolder') {
        setDialog({ type: 'new', parentId: cmd.parentId || '', isFolder: true, name: '', path: cmd.path || root })
      } else if (cmd.type === 'rename' && cmd.node) {
        setDialog({ type: 'rename', node: cmd.node, name: cmd.node.name })
      } else if (cmd.type === 'move' && cmd.node) {
        setDialog({ type: 'move', node: cmd.node, targetId: '' })
      } else if (cmd.type === 'delete' && cmd.node) {
        setDialog({ type: 'delete', node: cmd.node })
      } else if (cmd.type === 'import') {
        setDialog({ type: 'import', text: '', mode: 'replace' })
      } else if (cmd.type === 'openSettings') {
        setSettingsOpen(true)
      } else if (cmd.type === 'hint') {
        if (cmd.text) showNotice(cmd.text, cmd.kind || 'info')
        else setError('')
      }
    }
    panelCommandListeners.add(handler)
    if (pendingPanelCommand) {
      const queued = pendingPanelCommand
      pendingPanelCommand = null
      handler(queued)
    }
    return () => { panelCommandListeners.delete(handler) }
  }, [root, showNotice])

  const rtPost = useCallback(async (action, extra) => {
    if (!root) {
      const message = '请先在 DSH 打开一个工作区。'
      setError(message)
      return { error: message }
    }
    const data = await hostJson(root, '/api/resource-tree', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(Object.assign({ action }, extra || {})),
    })
    if (data.error) { setError(data.error); return data }
    if (data.store) setStore(data.store)
    setError('')
    return data
  }, [root])

  const openFolder = useCallback(folder => {
    if (!folder || !ensureAllowed(folder)) return
    if (typeof openTool === 'function') openTool('wispkit.subtree', { root, path: folder })
  }, [openTool, root, ensureAllowed])
  const openCompare = useCallback(folder => {
    const target = folder || root
    if (!target || !ensureAllowed(target)) return
    if (typeof openTool === 'function') openTool('wispkit.compare', { root, left: target })
  }, [openTool, root, ensureAllowed])

  const copyPath = useCallback(async folder => {
    try {
      const data = await hostMessage(root, { type: 'wispkit.media.copyPath', path: folder })
      if (data && data.ok === false) showNotice(data.error || '复制路径失败', 'error')
      else showNotice('已复制路径', 'ok')
    } catch (e) { showNotice(String(e && e.message ? e.message : e), 'error') }
  }, [root, showNotice])
  const openInShell = useCallback(async folder => {
    if (!folder || !ensureAllowed(folder)) return
    try {
      const data = await hostMessage(root, { type: 'wispkit.subtree.fileAction', action: 'wispkit.subtree.openInSystemExplorer', paths: [folder], path: folder })
      if (data && data.kind === 'error') showNotice(data.message || '打开资源管理器失败', 'error')
    } catch (e) { showNotice(String(e && e.message ? e.message : e), 'error') }
  }, [root, showNotice, ensureAllowed])
  const openSystemTerminal = useCallback(async (folder, kind) => {
    if (!folder || !ensureAllowed(folder)) return
    try {
      const data = await hostMessage(root, { type: 'wispkit.subtree.systemTerminal', kind, paths: [folder], path: folder })
      if (data && data.kind === 'error') showNotice(data.message || '打开系统终端失败', 'error')
      else showNotice((data && data.message) || '已在系统终端打开', 'ok')
    } catch (e) { showNotice(String(e && e.message ? e.message : e), 'error') }
  }, [root, showNotice, ensureAllowed])

  const startNewGroup = parentId => setDialog({ type: 'new', parentId: parentId || '', isFolder: false, name: '', path: '' })
  const startNewFolder = parentId => setDialog({ type: 'new', parentId: parentId || '', isFolder: true, name: '', path: root })
  const startRename = node => setDialog({ type: 'rename', node, name: node.name })
  const startDelete = node => {
    if (getWispkitSettings().confirmDelete === false) {
      void rtPost('remove', { id: node.id })
      return
    }
    setDialog({ type: 'delete', node })
  }
  const startMove = node => setDialog({ type: 'move', node, targetId: '' })
  const startImport = () => setDialog({ type: 'import', text: '', mode: 'replace', fileText: '' })

  const submitDialog = async () => {
    if (!dialog) return
    try {
      if (dialog.type === 'new') {
        const name = String(dialog.name || '').trim()
        if (!name) { setError('名称不能为空'); return }
        if (dialog.isFolder) {
          const folderPath = String(dialog.path || '').trim()
          if (!folderPath) { setError('文件夹路径不能为空'); return }
          await rtPost('addFolder', { parentId: dialog.parentId || undefined, name, path: folderPath })
        } else {
          await rtPost('addGroup', { parentId: dialog.parentId || undefined, name })
        }
        emitResourcesChanged()
      } else if (dialog.type === 'rename') {
        const name = String(dialog.name || '').trim()
        if (!name) { setError('名称不能为空'); return }
        await rtPost('rename', { id: dialog.node.id, name })
      } else if (dialog.type === 'delete') {
        await rtPost('remove', { id: dialog.node.id })
      } else if (dialog.type === 'move') {
        await rtPost('move', { id: dialog.node.id, parentId: dialog.targetId || undefined, index: -1 })
      } else if (dialog.type === 'import') {
        const data = await rtPost('import', { text: dialog.text, mode: dialog.mode || 'replace' })
        if (data && data.error) return
        if (data && data.warnings && data.warnings.length) setError('导入警告：' + data.warnings.join('；'))
      }
      setDialog(null)
    } catch (e) { setError(String(e && e.message ? e.message : e)) }
  }

  const exportTree = async () => {
    await exportResourceTree(root)
  }

  const openStorageJson = async () => {
    if (!file) return
    await openResourceTreeStorage(root, activeApi)
  }

  const browsePicker = async (folderPath) => {
    try {
      const data = await hostJson(root, '/api/tree?path=' + enc(folderPath))
      setPicker({ path: data.path || folderPath, entries: (data.entries || []).filter(e => e.isDirectory) })
    } catch (e) { setPicker({ path: folderPath, entries: [], error: String(e && e.message ? e.message : e) }) }
  }

  const renderNode = (node, depth) => {
    const isFolder = node.type === 'folder'
    const isCollapsed = collapsed[node.id] === true
    const hasChildren = node.children && node.children.length > 0
    const selected = selectedId === node.id
    const fullPath = node.path || node.name || ''
    return h('div', { key: node.id, className: 'wispkit-rt-node wp-node', 'data-node-id': node.id, 'data-node-type': node.type },
      h('div', {
        className: 'wp-node-row' + (selected ? ' is-selected' : ''),
        style: { paddingLeft: 4 + depth * 12 },
        title: fullPath,
        draggable: true,
        onDragStart: e => {
          try {
            e.stopPropagation()
            e.dataTransfer.setData('application/x-wispkit-node', node.id)
            e.dataTransfer.effectAllowed = 'move'
          } catch (err) { /* ignore */ }
        },
        onDragOver: e => {
          if (node.type === 'group' || node.type === 'folder') {
            e.preventDefault()
            try { e.dataTransfer.dropEffect = 'move' } catch (err) { /* ignore */ }
          }
        },
        onDrop: e => {
          e.preventDefault()
          e.stopPropagation()
          let id = ''
          try { id = e.dataTransfer.getData('application/x-wispkit-node') } catch (err) { /* ignore */ }
          if (id && id !== node.id) void rtPost('move', { id, parentId: node.id, index: -1 })
        },
        onClick: () => {
          setSelectedId(node.id)
          lastPanelNode = node
          if (isFolder && !hasChildren) openFolder(node.path)
          else setCollapsed(c => ({ ...c, [node.id]: !c[node.id] }))
        },
        onDoubleClick: () => { if (isFolder) openFolder(node.path) },
        onContextMenu: e => { e.preventDefault(); e.stopPropagation(); setSelectedId(node.id); lastPanelNode = node; setMenu({ x: e.clientX, y: e.clientY, node }) },
      },
        h('span', { className: 'wp-node-caret' }, hasChildren ? (isCollapsed ? '▸' : '▾') : ''),
        h('span', { className: 'wp-node-icon' }, isFolder ? '📁' : '📦'),
        h('span', { className: 'wp-node-name' }, node.name),
        h('button', {
          type: 'button', title: fullPath ? `操作（${fullPath}）` : '操作', 'aria-label': '操作', className: 'wp-btn wp-btn-icon',
          onClick: e => { e.stopPropagation(); setSelectedId(node.id); lastPanelNode = node; setMenu({ x: e.clientX, y: e.clientY, node }) },
        }, '⋯')),
      hasChildren && !isCollapsed ? h('div', { className: 'wp-children' }, node.children.map(child => renderNode(child, depth + 1))) : null)
  }

  const menuItemsFor = node => {
    if (!node) return []
    const items = []
    if (node.type === 'folder') {
      items.push({ label: '浏览文件夹', run: () => openFolder(node.path) })
      items.push({ label: integrationText('convert'), run: () => { if (ensureAllowed(node.path)) openConversion(props, root, node.path) } })
      items.push({ label: '复制路径', run: () => copyPath(node.path) })
      items.push({ label: '在系统资源管理器中打开', run: () => openInShell(node.path) })
      items.push({ label: '对比浏览', run: () => openCompare(node.path) })
      if (activeApi && typeof activeApi.openTerminal === 'function') {
        items.push({ label: '在内置终端中打开', run: () => openBuiltInTerminal(root, node.path) })
      }
      if (isWinPlatform()) {
        items.push({ label: '命令提示符 (cmd)', run: () => openSystemTerminal(node.path, 'windows-cmd') })
        items.push({ label: 'PowerShell', run: () => openSystemTerminal(node.path, 'windows-powershell') })
        items.push({ label: '命令提示符 (管理员)', run: () => openSystemTerminal(node.path, 'windows-cmd-admin') })
        items.push({ label: 'PowerShell (管理员)', run: () => openSystemTerminal(node.path, 'windows-powershell-admin') })
      } else {
        items.push({ label: '系统终端', run: () => openSystemTerminal(node.path, 'linux-terminal') })
      }
    }
    items.push({ label: '新建虚拟组', run: () => startNewGroup(node.id) })
    items.push({ label: '添加文件夹', run: () => startNewFolder(node.id) })
    items.push({ label: '重命名', run: () => startRename(node) })
    items.push({ label: '移动到…', run: () => startMove(node) })
    items.push({ label: '上移', run: () => rtPost('moveUp', { id: node.id }) })
    items.push({ label: '下移', run: () => rtPost('moveDown', { id: node.id }) })
    items.push({ label: '删除', danger: true, run: () => startDelete(node) })
    return items
  }

  const moveTargets = dialog && dialog.type === 'move'
    ? flattenTree(store.roots).filter(({ node }) => !descendants(dialog.node).has(node.id))
    : []

  const renderMenu = () => {
    if (!menu) return null
    return h('div', { className: 'wp-menu', style: { left: menu.x, top: menu.y }, role: 'menu', onMouseDown: e => e.stopPropagation() },
      menuItemsFor(menu.node).map((item, i) => h('button', {
        key: i, type: 'button', role: 'menuitem',
        className: 'wp-menu-item' + (item.danger ? ' is-danger' : ''),
        onClick: e => { e.stopPropagation(); setMenu(null); item.run() },
      }, item.label)))
  }

  const renderDialog = () => {
    if (!dialog) return null
    if (dialog.type === 'new') {
      return h(Modal, { vars: paletteVars, title: dialog.isFolder ? '添加文件夹' : '新建虚拟组', onClose: () => { setDialog(null); setPicker(null) } },
        h('label', { className: 'wp-field' },
          h('span', { className: 'wp-label' }, '名称'),
          h('input', { className: 'wp-input', autoFocus: true, value: dialog.name, placeholder: dialog.isFolder ? '显示名称' : '虚拟组名称', onChange: e => setDialog({ ...dialog, name: e.target.value }) })),
        dialog.isFolder ? h('div', { className: 'wp-field' },
          h('span', { className: 'wp-label' }, '文件夹路径'),
          h('div', { className: 'wp-row' },
            h('input', { className: 'wp-input wp-grow', value: dialog.path, placeholder: '绝对路径，或从允许根浏览', onChange: e => setDialog({ ...dialog, path: e.target.value }) }),
            h('button', { type: 'button', className: 'wp-btn', onClick: () => browsePicker(dialog.path || root) }, '浏览…')),
          picker ? h('div', { className: 'wp-picker' },
            h('div', { className: 'wp-picker-path' }, picker.path),
            picker.error ? h('div', { className: 'wp-notice wp-notice-error' }, picker.error) : null,
            h('button', { type: 'button', className: 'wp-btn', style: { marginBottom: 4 }, onClick: () => setDialog({ ...dialog, path: picker.path }) }, '使用当前目录'),
            (picker.entries || []).map(entry => h('button', {
              key: entry.path, type: 'button', className: 'wp-picker-item',
              onClick: () => browsePicker(entry.path),
            }, '📁 ' + entry.name))) : null
        ) : null,
        h('div', { className: 'wp-modal-actions' },
          h('button', { type: 'button', className: 'wp-btn', onClick: () => { setDialog(null); setPicker(null) } }, '取消'),
          h('button', { type: 'button', className: 'wp-btn wp-btn-primary', onClick: submitDialog }, '确定')))
    }
    if (dialog.type === 'rename') {
      return h(Modal, { vars: paletteVars, title: '重命名', onClose: () => setDialog(null) },
        h('label', { className: 'wp-field' },
          h('span', { className: 'wp-label' }, '新名称'),
          h('input', { className: 'wp-input', autoFocus: true, value: dialog.name, onChange: e => setDialog({ ...dialog, name: e.target.value }) })),
        h('div', { className: 'wp-modal-actions' },
          h('button', { type: 'button', className: 'wp-btn', onClick: () => setDialog(null) }, '取消'),
          h('button', { type: 'button', className: 'wp-btn wp-btn-primary', onClick: submitDialog }, '确定')))
    }
    if (dialog.type === 'delete') {
      return h(Modal, { vars: paletteVars, title: '删除节点', onClose: () => setDialog(null) },
        h('div', null, `确定从资源树中移除「${dialog.node.name}」及其子节点吗？`),
        h('div', { className: 'wp-kv' }, '只移除资源树中的组织条目，不会删除磁盘上的文件或文件夹。'),
        h('div', { className: 'wp-modal-actions' },
          h('button', { type: 'button', className: 'wp-btn', onClick: () => setDialog(null) }, '取消'),
          h('button', { type: 'button', className: 'wp-btn wp-btn-danger', onClick: submitDialog }, '删除')))
    }
    if (dialog.type === 'move') {
      return h(Modal, { vars: paletteVars, title: '移动到…', onClose: () => setDialog(null) },
        h('div', { style: { display: 'flex', flexDirection: 'column', gap: 2 } },
          h('button', { type: 'button', className: 'wp-menu-item', style: dialog.targetId === '' ? { background: 'var(--wp-layer2)' } : undefined, onClick: () => setDialog({ ...dialog, targetId: '' }) }, '根目录'),
          moveTargets.map(({ node, depth }) => h('button', {
            key: node.id, type: 'button', className: 'wp-menu-item',
            style: Object.assign({ paddingLeft: 9 + depth * 14 }, dialog.targetId === node.id ? { background: 'var(--wp-layer2)' } : {}),
            onClick: () => setDialog({ ...dialog, targetId: node.id }),
          }, (node.type === 'folder' ? '📁 ' : '📦 ') + node.name))),
        h('div', { className: 'wp-modal-actions' },
          h('button', { type: 'button', className: 'wp-btn', onClick: () => setDialog(null) }, '取消'),
          h('button', { type: 'button', className: 'wp-btn wp-btn-primary', onClick: submitDialog }, '移动')))
    }
    if (dialog.type === 'import') {
      return h(Modal, { vars: paletteVars, title: '导入资源树', onClose: () => setDialog(null) },
        h('div', { className: 'wp-row' },
          h('label', { className: 'wp-btn' },
            '选择 JSON 文件',
            h('input', { type: 'file', accept: '.json,application/json', style: { display: 'none' }, onChange: async e => {
              const f = e.target.files && e.target.files[0]
              if (!f) return
              const text = await f.text()
              setDialog(d => d && d.type === 'import' ? { ...d, text } : d)
            } })),
          h('select', { className: 'wp-select wp-grow', value: dialog.mode, onChange: e => setDialog({ ...dialog, mode: e.target.value }) },
            h('option', { value: 'replace' }, '替换当前树'),
            h('option', { value: 'merge' }, '合并到当前树'))),
        h('textarea', { className: 'wp-textarea', placeholder: '或粘贴资源树 JSON', value: dialog.text, onChange: e => setDialog({ ...dialog, text: e.target.value }) }),
        h('div', { className: 'wp-modal-actions' },
          h('button', { type: 'button', className: 'wp-btn', onClick: () => setDialog(null) }, '取消'),
          h('button', { type: 'button', className: 'wp-btn wp-btn-primary', onClick: submitDialog }, '导入')))
    }
    return null
  }

  const renderStorage = () => {
    const items = []
    for (const device of devices) {
      items.push(h('div', { key: device.id || device.name, className: 'wispkit-storage-device wp-card', 'data-device-id': device.id || '' },
        h('div', { className: 'wp-card-head' }, h('span', { className: 'wp-device-icon' }, '💾'), h('span', { title: device.name || device.id }, device.name || device.id)),
        (device.children || []).map((child, i) => {
          const mount = child.storageMount === true || child.type === 'mount' || child.type === 'folder'
          const target = child.path || ''
          if (!mount) {
            return h('div', { key: child.id || i, className: 'wispkit-storage-info wp-info' }, child.description || child.name || '')
          }
          const allowed = !health.roots.length || pathWithinRoots(target, health.roots)
          return h('div', { key: child.id || i, className: 'wispkit-storage-mount wp-mount' },
            h('div', { className: 'wp-mount-head' },
              h('span', { className: 'wp-mount-name', title: child.tooltipText || target }, '📁 ' + (child.name || target || child.description || '')),
              h('span', { className: 'wp-mount-size' }, child.sizeText || '')),
            target ? h('div', { className: 'wp-mount-path', title: target }, target) : null,
            target ? h('div', { className: 'wp-mount-actions' },
              h('button', { type: 'button', className: 'wp-btn', disabled: !allowed, title: allowed ? '浏览文件夹' : '不在允许根目录内', onClick: () => openFolder(target) }, '浏览'),
              h('button', { type: 'button', className: 'wp-btn', title: '复制路径', onClick: () => copyPath(target) }, '复制路径'),
              h('button', { type: 'button', className: 'wp-btn', disabled: !allowed, title: allowed ? '在系统资源管理器中打开' : '不在允许根目录内', onClick: () => openInShell(target) }, '资源管理器'),
              h('button', { type: 'button', className: 'wp-btn', disabled: !allowed, title: allowed ? '系统终端' : '不在允许根目录内', onClick: () => openSystemTerminal(target, isWinPlatform() ? 'windows-powershell' : 'linux-terminal') }, '终端')
            ) : null)
        })))
    }
    return items.length
      ? h(React.Fragment, null,
          h('div', { className: 'wp-kv', style: { padding: '2px 2px 4px' } }, '仅允许根目录内的挂载点可直接浏览/打开；盘符根（如 D:\）未加入工作区时按钮会禁用。'),
          items)
      : h('div', { className: 'wp-tree-empty' }, '没有检测到存储器设备。')
  }

  const theme = props.theme && typeof props.theme === 'object' ? props.theme : {}
  const paletteVars = {
    '--wp-bg': theme.bg || '#1e1e1e',
    '--wp-layer': theme.layer || theme.bg || '#252526',
    '--wp-layer2': theme.layer2 || theme.layer || '#333',
    '--wp-overlay': theme.overlay || theme.layer || '#2b2b2b',
    '--wp-text': theme.text || '#e6e6e6',
    '--wp-dim': theme.textDim || '#9d9d9d',
    '--wp-accent': theme.accent || '#4c8bf5',
    '--wp-border': theme.layer2 || '#3a3a3a',
    '--wp-font': theme.fontFamily || 'system-ui, sans-serif',
  }
  return h('div', { className: 'wispkit-dsh-panel', 'data-panel-id': panelId, style: Object.assign({}, STYLE.root, paletteVars, { background: paletteVars['--wp-bg'], color: paletteVars['--wp-text'] }) },
    h(PanelStyle),
    h('div', { className: 'wp-header', role: 'tablist' },
      h('div', { className: 'wp-tabs' },
        h('button', { type: 'button', role: 'tab', 'aria-selected': tab === 'resources', className: 'wp-tab', onClick: () => setTab('resources') }, '自定义资源管理'),
        h('button', { type: 'button', role: 'tab', 'aria-selected': tab === 'storage', className: 'wp-tab', onClick: () => setTab('storage') }, '存储器')),
      h(WpIconButton, { icon: 'settings', label: 'Wispkit 设置', className: 'wp-header-icon', title: 'Wispkit 设置', onClick: () => setSettingsOpen(true) })),
    h('div', { className: 'wp-meta' },
      h('div', null,
        h('span', { className: 'wp-meta-label' }, '工作区'),
        h('span', { className: 'wp-meta-path' }, root || '未打开工作区')),
      file && tab === 'resources' ? h('div', { className: 'wp-meta-sub', title: file }, h('span', { className: 'wp-meta-label' }, '资源树'), file) : null),
    notice ? h('div', { className: 'wp-notice wp-notice-' + notice.kind, role: notice.kind === 'error' ? 'alert' : 'status' }, notice.text) : null,
    error ? h('div', { className: 'wp-notice wp-notice-error', role: 'alert' }, error) : null,
    tab === 'resources'
      ? h(React.Fragment, null,
          h('div', { className: 'wp-toolbar' },
            h(WpIconButton, { icon: 'layers', label: '新建虚拟组', primary: true, disabled: !root, disabledTitle: '新建虚拟组（请先打开工作区）', onClick: () => startNewGroup('') }),
            h(WpIconButton, { icon: 'folder-plus', label: '添加文件夹', disabled: !root, disabledTitle: '添加文件夹（请先打开工作区）', onClick: () => startNewFolder('') }),
            h(WpIconButton, { icon: 'refresh', label: '刷新', disabled: !root, disabledTitle: '刷新（请先打开工作区）', onClick: () => { void loadResources(); emitResourcesChanged() } }),
            h(WpIconButton, { icon: 'compare', label: '对比浏览', disabled: !root, disabledTitle: '对比浏览（请先打开工作区）', onClick: () => openCompare(root) }),
            h(WpIconButton, { icon: 'export', label: '导出', disabled: !root, disabledTitle: '导出（请先打开工作区）', onClick: () => { void exportTree() } }),
            h(WpIconButton, { icon: 'import', label: '导入', disabled: !root, disabledTitle: '导入（请先打开工作区）', onClick: startImport }),
            h(WpIconButton, { icon: 'code', label: '打开 JSON', disabled: !root, disabledTitle: '打开 JSON（请先打开工作区）', onClick: () => { void openStorageJson() } })),
          h('div', { className: 'wp-body', onDragOver: e => { if (e.target === e.currentTarget) e.preventDefault() }, onDrop: e => {
            if (e.target !== e.currentTarget) return
            e.preventDefault()
            let id = ''
            try { id = e.dataTransfer.getData('application/x-wispkit-node') } catch (err) { /* ignore */ }
            if (id) void rtPost('move', { id, parentId: undefined, index: -1 })
          } },
            loading ? h('div', { className: 'wp-kv', style: { padding: '6px 2px' } }, '加载中…') : null,
            !root ? h('div', { className: 'wp-tree-empty' }, '请先在 DSH 打开一个工作区。')
              : (store.roots && store.roots.length
                ? h('div', { 'data-testid': 'wispkit-resource-tree' }, store.roots.map(node => renderNode(node, 0)))
                : h('div', { className: 'wp-tree-empty' }, '资源树为空。点击「新建虚拟组」或「添加文件夹」开始；也可以在资源管理器右键文件夹选择「添加到自定义资源管理」。'))))
      : h(React.Fragment, null,
          h('div', { className: 'wp-toolbar' },
            h(WpIconButton, { icon: 'refresh', label: '刷新存储器', primary: true, onClick: () => { void loadStorage(); emitResourcesChanged() } })),
          h('div', { className: 'wp-body' }, renderStorage())),
    menu ? renderMenu() : null,
    dialog ? renderDialog() : null,
    settingsOpen ? h(SettingsModal, { root, vars: paletteVars, onClose: () => setSettingsOpen(false) }) : null)
}

/* ── 设置模态框（从 Wispkit 资源管理头部齿轮打开）────────────────────── */
function SettingsModal(props) {
  const { root, onClose } = props
  const [settings, setSettingsState] = useState(getWispkitSettings())
  const [readonly, setReadonlyState] = useState(activeReadOnly)
  const [health, setHealth] = useState({ roots: [], realRoot: '', usingFallbackRoot: false })
  const [status, setStatus] = useState('')
  useEffect(() => {
    const fn = next => setSettingsState(next)
    settingsListeners.add(fn)
    return () => { settingsListeners.delete(fn) }
  }, [])
  useEffect(() => {
    const fn = value => setReadonlyState(value)
    readonlyListeners.add(fn)
    return () => { readonlyListeners.delete(fn) }
  }, [])
  useEffect(() => {
    let alive = true
    hostJson('', '/api/health').then(data => {
      if (alive) setHealth({ roots: Array.isArray(data.roots) ? data.roots : [], realRoot: typeof data.realRoot === 'string' ? data.realRoot : '', usingFallbackRoot: data.usingFallbackRoot === true })
    }).catch(() => { /* ignore */ })
    return () => { alive = false }
  }, [])
  useEffect(() => {
    if (!status) return undefined
    const timer = setTimeout(() => setStatus(''), 2400)
    return () => clearTimeout(timer)
  }, [status])
  const change = patch => { setStatus(''); updateWispkitSettings(patch) }
  const reset = () => {
    updateWispkitSettings({ openLinksInIde: true, mermaidTheme: 'vscode', confirmDelete: true })
    setActiveReadOnly(false)
    setStatus('已恢复默认设置')
  }
  const supportedFormats = ['Markdown .md/.markdown', 'Mermaid .mmd/.mermaid', '图片', '视频', 'HTML .html/.htm', 'XAML .xaml', '快捷方式 .lnk', '可执行文件 .exe']
  const mermaidThemes = [
    ['vscode', '跟随明暗主题（默认）'],
    ['default', '默认 default'],
    ['dark', '深色 dark'],
    ['forest', '森林 forest'],
    ['neutral', '中性 neutral'],
    ['base', '基础 base'],
  ]
  return portalToBody(h('div', { className: 'wp-modal-backdrop', style: props.vars, onMouseDown: e => { if (e.target === e.currentTarget) onClose() } },
    h('div', { className: 'wp-modal wp-settings-modal', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Wispkit 设置' },
      h('div', { className: 'wp-modal-head' },
        h('span', null, 'Wispkit 设置'),
        h('button', { type: 'button', className: 'wp-btn wp-btn-icon', title: '关闭', 'aria-label': '关闭', onClick: onClose }, h(WpIcon, { name: 'close' }))),
      h('div', { className: 'wp-settings-body' },
        status ? h('div', { className: 'wp-notice wp-notice-ok', role: 'status' }, status) : null,
        h('p', { className: 'wp-settings-sub' }, '这些设置保存在当前浏览器，仅影响此 DSH IDE 中的 Wispkit 插件。'),
        h('section', { className: 'wp-section' },
          h('h3', { className: 'wp-section-title' }, '链接打开方式'),
          h('label', { className: 'wp-toggle' },
            h('input', { type: 'checkbox', checked: settings.openLinksInIde !== false, onChange: e => change({ openLinksInIde: e.target.checked }) }),
            h('span', { className: 'wp-toggle-text' },
              h('span', { className: 'wp-toggle-title' }, '在 IDE 内打开链接（默认开启）'),
              h('span', { className: 'wp-toggle-desc' }, 'Markdown / HTML 中的相对链接与 vscode://file/... 链接直接用当前 DSH IDE 打开；关闭后交给系统默认程序。'))),
          h('div', { className: 'wp-kv', style: { marginTop: 8 } }, settings.openLinksInIde !== false ? '当前：IDE 内打开（支持相对路径、vscode://file/、#L 行号）' : '当前：系统默认程序打开')),
        h('section', { className: 'wp-section' },
          h('h3', { className: 'wp-section-title' }, 'Mermaid 图表主题'),
          h('label', { className: 'wp-field' },
            h('span', { className: 'wp-label' }, 'Markdown 中 Mermaid 的默认主题'),
            h('select', { className: 'wp-select', value: settings.mermaidTheme || 'vscode', onChange: e => change({ mermaidTheme: e.target.value }) },
              mermaidThemes.map(([value, label]) => h('option', { key: value, value }, label)))),
          h('div', { className: 'wp-settings-hint' }, '对新打开的 Markdown 视图生效；页面内工具栏的 Mermaid 下拉仍可临时切换。')),
        h('section', { className: 'wp-section' },
          h('h3', { className: 'wp-section-title' }, '资源树行为'),
          h('label', { className: 'wp-toggle' },
            h('input', { type: 'checkbox', checked: settings.confirmDelete !== false, onChange: e => change({ confirmDelete: e.target.checked }) }),
            h('span', { className: 'wp-toggle-text' },
              h('span', { className: 'wp-toggle-title' }, '删除节点前确认'),
              h('span', { className: 'wp-toggle-desc' }, '关闭后点击「删除」会直接从资源树移除条目（只影响资源树 JSON，不会删除磁盘文件）。')))),
        h('section', { className: 'wp-section' },
          h('h3', { className: 'wp-section-title' }, '全局只读模式'),
          h('label', { className: 'wp-toggle' },
            h('input', { type: 'checkbox', checked: readonly, onChange: () => setActiveReadOnly(!readonly) }),
            h('span', { className: 'wp-toggle-text' },
              h('span', { className: 'wp-toggle-title' }, '非 Wispkit 格式文件用只读页打开'),
              h('span', { className: 'wp-toggle-desc' }, '开启后 wispkit.readonlyAuto 接管 .txt 等文件；关闭后回到 DSH 文本编辑器。等价于命令 wispkit.toggleReadOnly。')))),
        h('section', { className: 'wp-section' },
          h('h3', { className: 'wp-section-title' }, '默认接管格式'),
          h('div', { className: 'wp-chip-list' }, supportedFormats.map(x => h('span', { key: x, className: 'wp-chip' }, x))),
          h('div', { className: 'wp-kv', style: { marginTop: 6 } }, h('code', null, 'wispkit.text'), ' 为显式只读；右键/标签菜单可随时在 Wispkit 与 DSH 文本编辑器间切换。')),
        h('section', { className: 'wp-section' },
          h('h3', { className: 'wp-section-title' }, '允许的工作区根目录'),
          health.usingFallbackRoot ? h('div', { className: 'wp-notice wp-notice-info', role: 'status' }, '当前没有打开的 DSH 工作区：列表里是插件自带的演示回退目录，资源管理面板在打开工作区前保持空态且不可写入。') : null,
          health.roots.length
            ? h('ul', { className: 'wp-root-list' }, health.roots.map(r => h('li', { key: r, title: r }, r)))
            : h('div', { className: 'wp-kv' }, '未读取到允许根（DSH 工作区加载后再试）。'),
          h('div', { className: 'wp-kv', style: { marginTop: 6 } }, '来自 DSH workspaceRegistry（含 DSH 0.4 environments 资源）与 WISPKIT_ROOTS / WISPKIT_ROOT，缺失时回退插件 demo/。')),
        h('section', { className: 'wp-section' },
          h('h3', { className: 'wp-section-title' }, '资源与插件信息'),
          h('div', { className: 'wp-kv' }, '当前工作区：', h('code', null, root || '未打开')),
          h('div', { className: 'wp-kv', style: { marginTop: 4 } }, 'wispkit-dsh ', h('code', null, WISPKIT_DSH_VERSION), ' · ideCode apiVersion 2 · 资源树保存在 ', h('code', null, '.WispkitView/resource-tree.json'))),
        h('div', { className: 'wp-settings-footer' },
          h('button', { type: 'button', className: 'wp-btn', title: '恢复默认设置', onClick: reset }, '恢复默认设置'),
          h('button', { type: 'button', className: 'wp-btn wp-btn-primary', onClick: onClose }, '关闭'))))))
}

function panelHint(text, kind) {
  try { if (activeApi && typeof activeApi.openSidebarPanel === 'function') activeApi.openSidebarPanel('wispkit.panel') } catch (e) { /* ignore */ }
  dispatchPanelCommand({ type: 'hint', text: String(text == null ? '' : text), kind: kind === 'error' ? 'error' : 'info' })
}

/* ── 公共动作 ─────────────────────────────────────────────────────────── */
function openDocWith(ctx, format, api) {
  if (!api || !format) return false
  const paths = readPathsFromCtx(ctx)
  const target = paths[0] || ''
  if (!target) return false
  try { return api.openDocument(target, { providerId: format.id }) } catch (e) { return false }
}
function openPathInViewer(api, root, target, format) {
  if (!api || !target) return false
  const rel = toRel(root || '', target)
  try { return api.openDocument(rel || target, { providerId: format.id }) } catch (e) { return false }
}
async function openGraph3dFromPath(api, root, p) {
  if (!api || !p) return
  const abs = toAbs(root, p)
  api.openTool('wispkit.graph3d', { root: root || '', path: abs })
}
async function openSubtree(api, root, p) {
  if (!api || !p) return
  api.openTool('wispkit.subtree', { root: root || '', path: toAbs(root, p) })
}
async function openWispkitView(api, root, folder) {
  if (!api || !folder) return
  try {
    const data = await hostJson(root || '', '/api/wispkit-view?path=' + enc(folder))
    if (!data || !data.ok) {
      panelHint((data && data.error) || '未找到 .WispkitView/Wispkit.json', 'error')
      return
    }
    const entryAbs = data.entryPath
    const entryRel = toRel(root || '', entryAbs)
    const openWith = String(data.openWith || '')
    if (openWith === 'wispkit.graph3d') {
      api.openTool('wispkit.graph3d', { root: root || '', path: entryAbs })
      return
    }
    const byId = ALL_FORMATS.find(f => f.id === openWith) || formatForPath(entryAbs, true) || READONLY_FORMAT
    try {
      const opened = api.openDocument(entryRel || entryAbs, { providerId: byId.id })
      if (opened === false) panelHint('无法用 Wispkit 打开 .WispkitView 入口文件', 'error')
    } catch (e) { panelHint(String(e && e.message ? e.message : e), 'error') }
  } catch (e) { panelHint(String(e && e.message ? e.message : e), 'error') }
}
async function openLinkTarget(api, root, targetAbs) {
  if (!api || !targetAbs) return
  try {
    const data = await hostMessage(root || '', { type: 'wispkit.binary.openTarget', path: targetAbs })
    if (!data || !data.ok || !data.path) {
      await hostMessage(root || '', { type: 'wispkit.subtree.open', path: targetAbs })
      return
    }
    if (data.isDirectory) {
      api.openTool('wispkit.subtree', { root: root || '', path: data.path })
    } else {
      const rel = toRel(root || '', data.path)
      const format = formatForPath(data.path, true)
      try { api.openDocument(rel || data.path, format ? { providerId: format.id } : undefined) } catch (e) { /* ignore */ }
    }
  } catch (e) { /* ignore */ }
}
async function addFolderToResourceTree(root, folderAbs) {
  if (!root || !folderAbs) return
  try {
    const name = basename(folderAbs)
    const data = await hostJson(root, '/api/resource-tree', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'addFolder', parentId: undefined, name, path: folderAbs }),
    })
    if (data && data.error) { panelHint(data.error, 'error'); return }
    emitResourcesChanged()
    panelHint('已添加到自定义资源管理：' + name, 'info')
  } catch (e) { panelHint(String(e && e.message ? e.message : e), 'error') }
}
async function systemOpen(root, targetAbs) {
  try { await hostMessage(root || '', { type: 'wispkit.subtree.open', path: targetAbs }) } catch (e) { /* ignore */ }
}

/** 生成返回 Wispkit 主服务注册的对象。 */
function buildPlugin() {
  return {
    inject: ['ideCode'],
    apply(ctx) {
      const api = ctx.ideCode
      activeApi = api
      dshLocale = detectWispkitLocale(ctx)
      ctx.effect(() => {
        try {
          const loc = ctx && typeof ctx.get === 'function' ? ctx.get('locale') : null
          if (loc && typeof loc.subscribe === 'function') {
            return loc.subscribe(() => refreshWispkitLocale(ctx))
          }
        } catch (e) { /* ignore */ }
        return undefined
      })
      ctx.effect(() => api.registerTool({ id: 'wispkit.graph3d', title: 'Wispkit 3D 图', icon: 'layout', description: 'Markdown / Mermaid 的 3D 图浏览', render: Graph3dTool }))
      ctx.effect(() => api.registerTool({ id: 'wispkit.subtree', title: 'Wispkit 子树', icon: 'files', description: '目录树与文件操作', render: SubtreeTool }))
      ctx.effect(() => api.registerTool({ id: 'wispkit.compare', title: 'Wispkit 对比', icon: 'layout', description: '双栏目录对比', render: CompareTool }))
      ctx.effect(() => api.registerTool({ id: 'wispkit.convert', title: `Wispkit ${integrationText('convert')}`, icon: 'files', description: integrationText('hint'), keepAlive: true, render: ConvertTool }))

      ctx.effect(() => api.registerSidebarPanel({
        id: 'wispkit.panel',
        title: 'Wispkit 资源管理',
        icon: 'files',
        description: '自定义资源管理 / 存储器',
        order: -5,
        render: WispkitPanel,
      }))

      const editableSupported = typeof api.registerEditableDocument === 'function'
        && typeof api.openTextDocument === 'function'
        && typeof api.openDocument === 'function'
      if (editableSupported) {
        for (const format of FORMATS) {
          ctx.effect(() => api.registerEditableDocument(makeDocumentProvider(format, true, format.priority ?? 100)))
        }
        ctx.effect(() => api.registerEditableDocument(makeDocumentProvider(READONLY_AUTO_FORMAT, true, 50)))
        ctx.effect(() => api.registerEditableDocument(makeDocumentProvider(READONLY_FORMAT, false, 10)))
      }

      const commands = {}
      const command = (id, title, run, opts) => {
        commands[id] = { id, title, group: 'extension', run, ...(opts || {}) }
        ctx.effect(() => api.registerCommand(commands[id]))
      }

      const activeTarget = cmdCtx => {
        if (cmdCtx && typeof cmdCtx.activePath === 'string' && cmdCtx.activePath) return cmdCtx.activePath
        if (cmdCtx && typeof cmdCtx.path === 'string' && cmdCtx.path) return cmdCtx.path
        const paths = readPathsFromCtx(cmdCtx)
        return paths[0] || ''
      }
      const targetAbs = cmdCtx => toAbs(cmdCtx && cmdCtx.root ? cmdCtx.root : '', activeTarget(cmdCtx))

      if (editableSupported) {
        command('wispkit.openWith', '用 Wispkit 打开', cmdCtx => {
          const format = formatForPath(activeTarget(cmdCtx), false)
          if (format) openDocWith(cmdCtx, format, api)
        })
        command('wispkit.reopenAsText', '用 DSH 文本编辑器打开', async cmdCtx => {
          const target = activeTarget(cmdCtx)
          if (target && typeof api.openTextDocument === 'function') {
            try { await api.openTextDocument(target) } catch (e) { /* ignore */ }
          }
        })
        command('wispkit.openReadonly', '用 Wispkit 只读打开', cmdCtx => {
          const target = activeTarget(cmdCtx)
          if (target) openDocWith(cmdCtx, READONLY_FORMAT, api)
        })
        command('wispkit.toggleReadOnly', '切换全局只读模式', () => {
          setActiveReadOnly(!activeReadOnly)
          queuePanelDialog({ type: 'hint', text: activeReadOnly ? '全局只读模式已开启：非 Wispkit 格式文件将由 wispkit.readonlyAuto 只读打开' : '全局只读模式已关闭' })
        })
      }
      command('wispkit.graph3d.open', '3D 可视化浏览', cmdCtx => { void openGraph3dFromPath(api, cmdCtx && cmdCtx.root || '', targetAbs(cmdCtx)) })
      command('wispkit.openGraph3d', '打开 Wispkit 3D 图', cmdCtx => { void openGraph3dFromPath(api, cmdCtx && cmdCtx.root || '', targetAbs(cmdCtx)) })
      command('wispkit.subtree.open', '浏览子树', cmdCtx => { void openSubtree(api, cmdCtx && cmdCtx.root || '', targetAbs(cmdCtx)) })
      command('wispkit.convert.open', integrationText('convert'), ctx => openConversion(api, ctx.root, activeTarget(ctx)), { when: ctx => CONVERT_RE.test(activeTarget(ctx)) })
      command('wispkit.wispkitView.open', '展示（.WispkitView）', cmdCtx => { void openWispkitView(api, cmdCtx && cmdCtx.root || '', targetAbs(cmdCtx)) })
      command('wispkit.openDefault', '按默认方式打开', cmdCtx => { void systemOpen(cmdCtx && cmdCtx.root || '', targetAbs(cmdCtx)) })
      command('wispkit.shellLink.openSystem', '用系统方式打开', cmdCtx => { void systemOpen(cmdCtx && cmdCtx.root || '', targetAbs(cmdCtx)) })
      command('wispkit.shellLink.openTarget', '在 Wispkit 里打开目标', cmdCtx => { void openLinkTarget(api, cmdCtx && cmdCtx.root || '', targetAbs(cmdCtx)) })
      command('wispkit.shellLink.openViewer', '查看快捷方式属性', cmdCtx => { openPathInViewer(api, cmdCtx && cmdCtx.root || '', targetAbs(cmdCtx), FORMATS.find(f => f.id === 'wispkit.shellLink')) })
      command('wispkit.executable.openSystem', '用系统方式运行', cmdCtx => { void systemOpen(cmdCtx && cmdCtx.root || '', targetAbs(cmdCtx)) })
      command('wispkit.executable.openViewer', '查看 PE 结构', cmdCtx => { openPathInViewer(api, cmdCtx && cmdCtx.root || '', targetAbs(cmdCtx), FORMATS.find(f => f.id === 'wispkit.executable')) })

      // 资源管理命令：带参时操作参数节点，无参时回退到面板最近选中的节点
      const nodeArg = (arg) => (arg && typeof arg === 'object' && typeof arg.id === 'string') ? arg : lastPanelNode
      const panelRun = async (cmdCtx, arg, action, extraFor) => {
        const node = nodeArg(arg)
        if (!node) return
        const root = cmdCtx && typeof cmdCtx.root === 'string' ? cmdCtx.root : ''
        const target = extraFor ? extraFor(node) : {}
        try {
          await hostJson(root, '/api/resource-tree', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(Object.assign({ action }, target)) })
          emitResourcesChanged()
        } catch (e) { /* ignore */ }
      }
      const rtCommands = [
        ['wispkit.resourceTree.addGroup', '新建虚拟组'],
        ['wispkit.resourceTree.addFolder', '添加文件夹'],
        ['wispkit.resourceTree.addFolderFromExplorer', '添加到自定义资源管理'],
        ['wispkit.resourceTree.rename', '重命名'],
        ['wispkit.resourceTree.remove', '删除'],
        ['wispkit.resourceTree.moveTo', '移动到…'],
        ['wispkit.resourceTree.moveUp', '上移'],
        ['wispkit.resourceTree.moveDown', '下移'],
        ['wispkit.resourceTree.openFolder', '浏览文件夹'],
        ['wispkit.resourceTree.openTerminal', '在内置终端中打开'],
        ['wispkit.resourceTree.copyPath', '复制路径'],
        ['wispkit.resourceTree.openInVSCode', '在 VS Code 中打开'],
        ['wispkit.resourceTree.openInSystemExplorer', '在系统资源管理器中打开'],
        ['wispkit.resourceTree.systemTerminal.cmd', '命令提示符 (cmd)'],
        ['wispkit.resourceTree.systemTerminal.powerShell', 'PowerShell'],
        ['wispkit.resourceTree.systemTerminal.cmdAdmin', '命令提示符 (管理员)'],
        ['wispkit.resourceTree.systemTerminal.powerShellAdmin', 'PowerShell (管理员)'],
        ['wispkit.resourceTree.systemTerminal.terminalApp', 'Terminal.app'],
        ['wispkit.resourceTree.systemTerminal.linux', '系统终端'],
        ['wispkit.resourceTree.refresh', '刷新资源树'],
        ['wispkit.resourceTree.compareBrowse', '对比浏览'],
        ['wispkit.resourceTree.import', '导入资源树…'],
        ['wispkit.resourceTree.export', '导出资源树…'],
        ['wispkit.resourceTree.openStorage', '打开资源树 JSON'],
      ]
      const openPanel = () => {
        try { if (activeApi && typeof activeApi.openSidebarPanel === 'function') activeApi.openSidebarPanel('wispkit.panel') } catch (e) { /* ignore */ }
      }
      const selectedContainerId = () => (lastPanelNode && (lastPanelNode.type === 'group' || lastPanelNode.type === 'folder')) ? lastPanelNode.id : ''
      const queuePanelDialog = cmd => { openPanel(); dispatchPanelCommand(cmd) }
      for (const [id, title] of rtCommands) {
        command(id, title, cmdCtx => {
          const node = lastPanelNode
          const root = cmdCtx && typeof cmdCtx.root === 'string' ? cmdCtx.root : ''
          if (!root) { queuePanelDialog({ type: 'hint', text: '请先在 DSH 打开一个工作区。', kind: 'error' }); return }
          if (id.endsWith('.refresh')) { queuePanelDialog({ type: 'hint', text: '' }); emitResourcesChanged(); return }
          if (id.endsWith('.compareBrowse')) { emitResourcesChanged(); api.openTool('wispkit.compare', { root, left: root }); return }
          if (id.endsWith('.import')) { queuePanelDialog({ type: 'import' }); return }
          if (id.endsWith('.export')) { void exportResourceTree(root); return }
          if (id.endsWith('.openStorage')) { void openResourceTreeStorage(root, api); return }
          if (id.endsWith('.addGroup')) { queuePanelDialog({ type: 'newGroup', parentId: selectedContainerId() }); return }
          if (id.endsWith('.addFolder') || id.endsWith('.addFolderFromExplorer')) { queuePanelDialog({ type: 'newFolder', parentId: selectedContainerId(), path: root }); return }
          if (!node) {
            queuePanelDialog({ type: 'hint', text: '请先在 Wispkit 资源树中选中一个节点' })
            return
          }
          if (id.endsWith('.rename')) { queuePanelDialog({ type: 'rename', node }); return }
          if (id.endsWith('.moveTo')) { queuePanelDialog({ type: 'move', node }); return }
          if (id.endsWith('.remove')) { queuePanelDialog({ type: 'delete', node }); return }
          if (id.endsWith('.openFolder')) { if (node.path) api.openTool('wispkit.subtree', { root, path: node.path }); return }
          if (id.endsWith('.copyPath')) { if (node.path) void hostMessage(root, { type: 'wispkit.media.copyPath', path: node.path }); return }
          if (id.endsWith('.openInSystemExplorer') || id.endsWith('.openInVSCode')) {
            if (node.path) void hostMessage(root, { type: 'wispkit.subtree.fileAction', action: 'wispkit.subtree.openInSystemExplorer', paths: [node.path], path: node.path })
            return
          }
          if (id.endsWith('.openTerminal')) {
            const folder = node && node.path ? node.path : root
            openBuiltInTerminal(root, folder)
            return
          }
          if (id.includes('.systemTerminal.')) {
            const folder = node && node.path ? node.path : root
            if (!folder) return
            const kind = /cmdAdmin/.test(id) ? 'windows-cmd-admin' : /powerShellAdmin/.test(id) ? 'windows-powershell-admin' : /cmd/.test(id) ? 'windows-cmd' : /powerShell/.test(id) ? 'windows-powershell' : /terminalApp/.test(id) ? 'macos-terminal' : 'linux-terminal'
            void hostMessage(root, { type: 'wispkit.subtree.systemTerminal', kind, paths: [folder], path: folder })
            return
          }
          if (id.endsWith('.moveUp')) void panelRun(cmdCtx, node, 'moveUp', () => ({ id: node.id }))
          else if (id.endsWith('.moveDown')) void panelRun(cmdCtx, node, 'moveDown', () => ({ id: node.id }))
        })
      }
      command('wispkit.storage.refresh', '刷新存储器', () => { queuePanelDialog({ type: 'hint', text: '' }); emitResourcesChanged() })
      command('wispkit.settings.open', '打开 Wispkit 设置', () => {
        openPanel()
        dispatchPanelCommand({ type: 'openSettings' })
      })

      /* ── 右键菜单 ─────────────────────────────────────────────────────── */
      const menu = (id, location, title, when, run, icon) => {
        ctx.effect(() => api.registerMenu({ id, location, title, icon: icon || 'layout', group: 'wispkit', when, run }))
      }
      const pathWhen = test => ctx => {
        const paths = readPathsFromCtx(ctx)
        return ctx.kind !== 'dir' && paths.length > 0 && paths.every(p => test(p))
      }
      const ctxPath = ctx => readPathsFromCtx(ctx)[0] || ''
      const ctxAbsPath = ctx => toAbs(ctx && ctx.root ? ctx.root : '', ctxPath(ctx))

      for (const [location, prefix] of [['explorerEntry', 'wispkit.'], ['tab', 'wispkit.tab.']]) {
        menu(`${prefix}convert.menu`, location, integrationText('convert'), ctx => {
          const paths = readPathsFromCtx(ctx)
          return paths.length === 1 && (ctx.kind === 'dir' || CONVERT_RE.test(paths[0]))
        }, ctx => openConversion(api, ctx.root, ctxPath(ctx)), 'files')
        if (editableSupported) {
          menu(`${prefix}asMarkdown.menu`, location, integrationText('markdown'), pathWhen(p => /\.tree\.md$/i.test(p)), ctx => {
            api.openDocument(ctxPath(ctx), { providerId: 'wispkit.markdown' })
          })
        }
      }
      menu('wispkit.convertRoot.menu', 'explorerBlank', integrationText('convert'), ctx => Boolean(ctx.root), ctx => openConversion(api, ctx.root, ctx.root), 'files')

      menu('wispkit.openGraph3d.menu', 'explorerEntry', '3D 可视化浏览', pathWhen(p => SOURCE_RE.test(p)), ctx => {
        void openGraph3dFromPath(api, ctx.root || '', ctxAbsPath(ctx))
      })
      if (editableSupported) {
        menu('wispkit.openWith.menu', 'explorerEntry', '用 Wispkit 打开', pathWhen(p => Boolean(formatForPath(p, false))), ctx => {
          const format = formatForPath(ctxPath(ctx), false)
          if (format) api.openDocument(ctxPath(ctx), { providerId: format.id })
        })
        menu('wispkit.reopenAsText.menu', 'explorerEntry', '用 DSH 文本编辑器打开', pathWhen(p => Boolean(formatForPath(p, false))), async ctx => {
          if (typeof api.openTextDocument === 'function') { try { await api.openTextDocument(ctxPath(ctx)) } catch (e) { /* ignore */ } }
        })
        menu('wispkit.openReadonly.menu', 'explorerEntry', '用 Wispkit 只读打开', ctx => ctx.kind !== 'dir' && readPathsFromCtx(ctx).length > 0, ctx => {
          api.openDocument(ctxPath(ctx), { providerId: 'wispkit.text' })
        })
      }
      menu('wispkit.shellLink.openDefault.menu', 'explorerEntry', '按默认方式打开', pathWhen(p => /\.lnk$/i.test(p)), ctx => { void systemOpen(ctx.root || '', ctxAbsPath(ctx)) })
      menu('wispkit.shellLink.openSystem.menu', 'explorerEntry', '用系统方式打开', pathWhen(p => /\.lnk$/i.test(p)), ctx => { void systemOpen(ctx.root || '', ctxAbsPath(ctx)) })
      menu('wispkit.shellLink.openTarget.menu', 'explorerEntry', '在 Wispkit 里打开目标', pathWhen(p => /\.lnk$/i.test(p)), ctx => { void openLinkTarget(api, ctx.root || '', ctxAbsPath(ctx)) })
      menu('wispkit.shellLink.openViewer.menu', 'explorerEntry', '查看快捷方式属性', pathWhen(p => /\.lnk$/i.test(p)), ctx => { openPathInViewer(api, ctx.root || '', ctxAbsPath(ctx), FORMATS.find(f => f.id === 'wispkit.shellLink')) })
      menu('wispkit.executable.openDefault.menu', 'explorerEntry', '按默认方式打开', pathWhen(p => /\.exe$/i.test(p)), ctx => { void systemOpen(ctx.root || '', ctxAbsPath(ctx)) })
      menu('wispkit.executable.openSystem.menu', 'explorerEntry', '用系统方式运行', pathWhen(p => /\.exe$/i.test(p)), ctx => { void systemOpen(ctx.root || '', ctxAbsPath(ctx)) })
      menu('wispkit.executable.openViewer.menu', 'explorerEntry', '查看 PE 结构', pathWhen(p => /\.exe$/i.test(p)), ctx => { openPathInViewer(api, ctx.root || '', ctxAbsPath(ctx), FORMATS.find(f => f.id === 'wispkit.executable')) })
      menu('wispkit.folder.wispkitView.menu', 'explorerEntry', '展示（.WispkitView）', ctx => ctx.kind === 'dir' && Boolean(readPathsFromCtx(ctx)[0] || ctx.root), ctx => {
        const target = readPathsFromCtx(ctx)[0] || ctx.root || ''
        if (target) void openWispkitView(api, ctx.root || '', toAbs(ctx.root || '', target))
      })
      menu('wispkit.folder.subtree.menu', 'explorerEntry', '浏览子树', ctx => ctx.kind === 'dir' && Boolean(readPathsFromCtx(ctx)[0] || ctx.root), ctx => {
        const target = readPathsFromCtx(ctx)[0] || ctx.root || ''
        if (target) void openSubtree(api, ctx.root || '', target)
      })
      menu('wispkit.folder.openTerminal.menu', 'explorerEntry', '在内置终端中打开', ctx => Boolean(readPathsFromCtx(ctx)[0] || ctx.root) && Boolean(activeApi && typeof activeApi.openTerminal === 'function'), ctx => {
        const target = readPathsFromCtx(ctx)[0] || ''
        const abs = ctx.kind === 'dir' ? (target ? toAbs(ctx.root || '', target) : (ctx.root || '')) : dirname(toAbs(ctx.root || '', target))
        openBuiltInTerminal(ctx.root || '', abs)
      })
      menu('wispkit.folder.addToResourceTree.menu', 'explorerEntry', '添加到自定义资源管理', ctx => ctx.kind === 'dir' && readPathsFromCtx(ctx).length > 0, ctx => {
        for (const p of readPathsFromCtx(ctx)) void addFolderToResourceTree(ctx.root || '', toAbs(ctx.root || '', p))
      })
      menu('wispkit.explorer.blank.refresh.menu', 'explorerBlank', '刷新 Wispkit 资源管理', () => true, () => { emitResourcesChanged() })

      // 标签右键菜单
      menu('wispkit.tab.openGraph3d.menu', 'tab', '3D 可视化浏览', pathWhen(p => SOURCE_RE.test(p)), ctx => { void openGraph3dFromPath(api, ctx.root || '', ctxAbsPath(ctx)) })
      if (editableSupported) {
        menu('wispkit.tab.openWith.menu', 'tab', '用 Wispkit 打开', pathWhen(p => Boolean(formatForPath(p, false))), ctx => {
          const format = formatForPath(ctxPath(ctx), false)
          if (format) api.openDocument(ctxPath(ctx), { providerId: format.id })
        })
        menu('wispkit.tab.reopenAsText.menu', 'tab', '用 DSH 文本编辑器打开', pathWhen(p => Boolean(formatForPath(p, false))), async ctx => {
          if (typeof api.openTextDocument === 'function') { try { await api.openTextDocument(ctxPath(ctx)) } catch (e) { /* ignore */ } }
        })
      }
      menu('wispkit.tab.openDefault.menu', 'tab', '按默认方式打开', pathWhen(p => /\.(lnk|exe)$/i.test(p)), ctx => { void systemOpen(ctx.root || '', ctxAbsPath(ctx)) })
      menu('wispkit.tab.shellLink.openTarget.menu', 'tab', '在 Wispkit 里打开目标', pathWhen(p => /\.lnk$/i.test(p)), ctx => { void openLinkTarget(api, ctx.root || '', ctxAbsPath(ctx)) })
      menu('wispkit.tab.executable.openSystem.menu', 'tab', '用系统方式运行', pathWhen(p => /\.exe$/i.test(p)), ctx => { void systemOpen(ctx.root || '', ctxAbsPath(ctx)) })
    },
  }
}

return buildPlugin()
