/**
 * wispkit-dsh 客户端贡献（factory 函数体，由 scripts/build.mjs 包进
 * window.__ModuleLoader__.load({ id:'wispkit-dsh', factory(require){ ... } })）。
 *
 * apiVersion 2：registerTool（3D 工具页）+ registerCommand（命令面板打开 3D）
 * + registerSidebarPanel（Wispkit 侧栏面板，列出允许根内 .md/.mmd）
 * + registerMenu（文件树条目右键「用 Wispkit 打开 3D 图」）。
 * 只用共享 React（require('react')），不打包第二份 React，不访问 window.__IDE_CODE__。
 */
const React = require('react')
const { createElement: h, useState, useEffect } = React

const INPUT_STYLE = {
  flex: 1,
  padding: '6px 8px',
  borderRadius: '6px',
  border: '1px solid var(--dsw-alias-border-l2, #444)',
  background: 'var(--dsw-alias-bg-module, #252525)',
  color: 'inherit',
  fontSize: '13px',
}
const BUTTON_STYLE = {
  padding: '6px 12px',
  borderRadius: '6px',
  border: '1px solid var(--dsw-alias-border-l2, #444)',
  background: 'var(--dsw-alias-state-business-primary, #4c8bf5)',
  color: '#fff',
  cursor: 'pointer',
  fontSize: '13px',
}
const SOURCE_RE = /\.(md|markdown|mmd|mermaid)$/i

function basename(filePath) {
  const parts = String(filePath || '').split(/[\\/]/).filter(Boolean)
  return parts[parts.length - 1] || String(filePath || '')
}

/** 从命令/菜单 ctx 里解析出（尽力而为的）绝对文件路径。 */
function fileFromCtx(ctx) {
  const root = ctx && typeof ctx.root === 'string' ? ctx.root : ''
  const p = (ctx && typeof ctx.activePath === 'string' && ctx.activePath)
    || (ctx && typeof ctx.path === 'string' && ctx.path)
    || ''
  if (!p || !SOURCE_RE.test(p)) return undefined
  if (/^[A-Za-z]:[\\/]/.test(p) || p.startsWith('/') || p.startsWith('\\\\')) return p
  return root ? root.replace(/[\\/]+$/, '') + '/' + p : undefined
}

function Graph3dTool(props) {
  const { toolId, closeTool } = props
  const [file, setFile] = useState(typeof props.file === 'string' ? props.file : '')
  const [reload, setReload] = useState(0)
  const [theme, setTheme] = useState('dark')

  // 外部（面板/命令/菜单）openTool 传入新 file 时同步并重载。
  useEffect(() => {
    if (typeof props.file === 'string' && props.file !== '' && props.file !== file) {
      setFile(props.file)
      setReload((n) => n + 1)
    }
  }, [props.file])

  // iframe 内 graph3d.js 的「刷新」经 acquireVsCodeApi 桩 postMessage 到父页 → 重载 iframe。
  useEffect(() => {
    const onMessage = (event) => {
      const message = event.data
      if (message && typeof message === 'object' && message.type === 'wispkit.graph3d.refresh') {
        setReload((n) => n + 1)
      }
    }
    window.addEventListener('message', onMessage)
    return () => window.removeEventListener('message', onMessage)
  }, [])

  const src = file
    ? `/wispkit/page?file=${encodeURIComponent(file)}&theme=${theme}&r=${String(reload)}`
    : ''

  return h(
    'div',
    { className: 'wispkit-dsh-root', 'data-tool-id': toolId, style: { display: 'flex', flexDirection: 'column', height: '100%', minHeight: '480px', background: 'var(--dsw-alias-bg-module-platform, #1e1e1e)', color: 'var(--dsw-alias-label-primary, #e6e6e6)' } },
    h('div', { style: { display: 'flex', gap: '8px', alignItems: 'center', padding: '8px', borderBottom: '1px solid var(--dsw-alias-border-l2, #333)' } },
      h('input', {
        type: 'text',
        value: file,
        placeholder: '输入 .md / .mmd 的绝对路径后回车',
        style: INPUT_STYLE,
        onChange: (event) => setFile(event.target.value),
        onKeyDown: (event) => { if (event.key === 'Enter') setReload((n) => n + 1) },
      }),
      h('button', { type: 'button', style: BUTTON_STYLE, onClick: () => setReload((n) => n + 1) }, '打开 / 刷新'),
      h('button', { type: 'button', style: { ...BUTTON_STYLE, background: 'transparent', color: 'inherit' }, onClick: () => setTheme((t) => (t === 'dark' ? 'light' : 'dark')) }, theme === 'dark' ? '浅色' : '深色'),
      h('button', { type: 'button', style: { ...BUTTON_STYLE, background: 'transparent', color: 'inherit' }, onClick: () => closeTool() }, '关闭'),
    ),
    file
      ? h('iframe', { src, title: 'Wispkit 3D', style: { flex: 1, minHeight: '400px', border: 0, width: '100%' } })
      : h('div', { style: { padding: '16px', fontSize: '13px' } },
          '输入一个 .md 或 .mmd 文件的绝对路径后点「打开」，或从左侧 Wispkit 面板选择文件。文件必须位于 WISPKIT_ROOTS 白名单内。'),
  )
}

function WispkitPanel(props) {
  const { panelId, root, openTool } = props
  const [files, setFiles] = useState([])
  const [roots, setRoots] = useState([])
  const [error, setError] = useState('')
  const [reloadKey, setReloadKey] = useState(0)

  useEffect(() => {
    let cancelled = false
    fetch('/wispkit/api/list')
      .then((r) => r.json())
      .then((data) => {
        if (cancelled) return
        setFiles(Array.isArray(data.files) ? data.files : [])
        setRoots(Array.isArray(data.roots) ? data.roots : [])
        setError('')
      })
      .catch((e) => { if (!cancelled) setError(String(e && e.message ? e.message : e)) })
    return () => { cancelled = true }
  }, [reloadKey])

  return h('div', { className: 'wispkit-dsh-panel', 'data-panel-id': panelId, style: { padding: '12px', fontSize: '13px' } },
    h('h3', { style: { margin: '0 0 8px' } }, 'Wispkit 3D'),
    h('p', { style: { margin: '0 0 8px', opacity: 0.8 } }, 'Markdown / Mermaid 的 3D 图浏览'),
    h('p', { style: { margin: '0 0 4px', fontSize: '12px', opacity: 0.7 } },
      '允许根：' + (roots.length ? roots.join('; ') : '（默认 demo）')),
    root ? h('p', { style: { margin: '0 0 8px', fontSize: '12px', opacity: 0.7 } }, '工作区：' + root) : null,
    error ? h('div', { style: { color: '#e06c6c', margin: '0 0 8px' } }, '列表加载失败：' + error) : null,
    h('button', { type: 'button', style: { ...BUTTON_STYLE, marginBottom: '8px' }, onClick: () => setReloadKey((n) => n + 1) }, '刷新列表'),
    files.length === 0
      ? h('div', { style: { opacity: 0.7 } }, '允许根内没有 .md/.mmd 文件')
      : h('ul', { style: { listStyle: 'none', padding: 0, margin: 0 } },
          files.map((f) => h('li', { key: f },
            h('button', {
              type: 'button',
              style: { display: 'block', width: '100%', textAlign: 'left', padding: '6px 8px', border: 0, background: 'transparent', color: 'inherit', cursor: 'pointer', borderRadius: '4px' },
              onClick: () => openTool('wispkit.graph3d', { file: f }),
            }, basename(f)),
          )),
        ),
  )
}

return {
  inject: ['ideCode'],
  apply(ctx) {
    const api = ctx.ideCode

    ctx.effect(() => api.registerTool({
      id: 'wispkit.graph3d',
      title: 'Wispkit 3D 图',
      icon: 'layout',
      description: 'Markdown / Mermaid 的 3D 图浏览',
      render: Graph3dTool,
    }))

    ctx.effect(() => api.registerCommand({
      id: 'wispkit.openGraph3d',
      title: '打开 Wispkit 3D 图',
      group: 'extension',
      aliases: ['3d', 'wispkit', 'graph3d'],
      run: (cmdCtx) => {
        const file = fileFromCtx(cmdCtx)
        api.openTool('wispkit.graph3d', file ? { file } : {})
      },
    }))

    ctx.effect(() => api.registerSidebarPanel({
      id: 'wispkit.panel',
      title: 'Wispkit',
      icon: 'layout',
      description: 'Wispkit 3D 图浏览',
      render: WispkitPanel,
    }))

    ctx.effect(() => api.registerMenu({
      id: 'wispkit.openGraph3d.menu',
      location: 'explorerEntry',
      title: '用 Wispkit 打开 3D 图',
      icon: 'layout',
      when: (menuCtx) => {
        const p = menuCtx && (menuCtx.path || menuCtx.activePath)
        return typeof p === 'string' && SOURCE_RE.test(p)
      },
      run: (menuCtx) => {
        const file = fileFromCtx(menuCtx)
        api.openTool('wispkit.graph3d', file ? { file } : {})
      },
    }))
  },
}
