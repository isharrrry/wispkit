/**
 * wispkit-dsh Host 路由与安全边界。
 *
 * 安全模型：只读、白名单。允许读取的文件必须是 .md/.markdown/.mmd/.mermaid
 * 或这些文件相对引用的图片；且 realpath 后必须落在「允许根」内。允许根来自
 * 环境变量 WISPKIT_ROOTS（分号分隔多个）；未设置时回退到插件自带 demo，
 * 绝不暴露任意绝对路径读取。
 */
import { readFile, readdir, realpath, stat } from 'node:fs/promises'
import { basename, dirname, extname, join, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  graphSourceKind,
  extractElementsForSource,
  attachNodeImages,
  renderGraph3dPage,
  setLocale,
  generateNonce,
} from './pure.js'

const HOST_DIR = dirname(fileURLToPath(import.meta.url))
const PLUGIN_ROOT = dirname(HOST_DIR)
const MEDIA_DIR = join(PLUGIN_ROOT, 'media')
const FIXTURES_DIR = join(PLUGIN_ROOT, 'demo')

const SOURCE_EXTENSIONS = new Set(['.md', '.markdown', '.mmd', '.mermaid'])
const ASSET_WHITELIST = new Map([
  ['graph3d.js', 'text/javascript; charset=utf-8'],
  ['graph3d.css', 'text/css; charset=utf-8'],
])

/** target 是否位于 root 内（含等于）。 */
export function isInside(root, target) {
  if (target === root) return true
  const rel = target.slice(root.length)
  return (rel.startsWith(sep) || rel.startsWith('/')) && !rel.includes('..')
}

/** 允许根白名单：WISPKIT_ROOTS（分号分隔）或插件自带 demo。 */
export function allowedRoots(env = process.env) {
  const raw = String(env.WISPKIT_ROOTS || env.WISPKIT_ROOT || '').trim()
  if (!raw) return [FIXTURES_DIR]
  return raw.split(/[;\r\n]+/).map((item) => item.trim()).filter(Boolean)
}

function httpError(message, status) {
  return Object.assign(new Error(message), { status })
}

async function canonicalize(fsPath) {
  return await realpath(resolve(fsPath))
}

/** 校验并返回 canonical 路径；不在允许根内抛 403，不存在抛 404。 */
export async function assertAllowedPath(fsPath, roots = allowedRoots()) {
  if (typeof fsPath !== 'string' || fsPath.trim() === '') {
    throw httpError('path is required', 400)
  }
  let canonical
  try {
    canonical = await canonicalize(fsPath)
  } catch {
    throw httpError('file not found', 404)
  }
  for (const root of roots) {
    let canonicalRoot
    try {
      canonicalRoot = await canonicalize(root)
    } catch {
      continue
    }
    if (isInside(canonicalRoot, canonical)) return canonical
  }
  throw httpError('path is outside allowed roots', 403)
}

function isSourcePath(filePath) {
  return SOURCE_EXTENSIONS.has(extname(filePath).toLowerCase())
}

function dshCsp(nonce) {
  return [
    "default-src 'none'",
    "img-src 'self' data:",
    "media-src 'self' data:",
    `script-src 'self' 'nonce-${nonce}'`,
    "style-src 'self' 'unsafe-inline'",
    "font-src 'self' data:",
    "connect-src 'self'",
  ].join('; ')
}

/** 给 attachNodeImages 的文件系统注入：图片同样受根白名单约束。 */
function imageIOFor(baseDir, roots) {
  return {
    baseDir,
    async stat(fsPath) {
      try {
        const canonical = await assertAllowedPath(fsPath, roots)
        const info = await stat(canonical)
        return info.isFile() ? { size: info.size } : undefined
      } catch {
        return undefined
      }
    },
    async read(fsPath) {
      try {
        const canonical = await assertAllowedPath(fsPath, roots)
        return await readFile(canonical)
      } catch {
        return undefined
      }
    },
  }
}

/** 枚举允许根内的 .md/.markdown/.mmd/.mermaid 文件（深度/数量受限）。 */
export async function listSourceFiles(roots = allowedRoots(), maxDepth = 4, maxFiles = 200) {
  const out = []
  const walk = async (dir, depth) => {
    if (out.length >= maxFiles || depth > maxDepth) return
    let entries
    try {
      entries = await readdir(dir, { withFileTypes: true })
    } catch {
      return
    }
    for (const entry of entries) {
      if (out.length >= maxFiles) return
      const full = join(dir, entry.name)
      if (entry.isDirectory()) {
        if (entry.name.startsWith('.') || entry.name === 'node_modules') continue
        await walk(full, depth + 1)
      } else if (entry.isFile() && SOURCE_EXTENSIONS.has(extname(entry.name).toLowerCase())) {
        out.push(full)
      }
    }
  }
  for (const root of roots) {
    let canonicalRoot
    try {
      // 防御性校验：root 必须 realpath 后落在允许根内（拒绝根外/符号链接逃逸），且必须是目录
      canonicalRoot = await assertAllowedPath(root)
      const info = await stat(canonicalRoot)
      if (!info.isDirectory()) continue
    } catch {
      continue
    }
    await walk(canonicalRoot, 0)
  }
  return out.slice(0, maxFiles)
}

/** 解析文件为 GraphElement[]（含图片 data URL）。纯逻辑，可单测。 */
export async function parseGraph(file, roots = allowedRoots()) {
  const canonical = await assertAllowedPath(file, roots)
  if (!isSourcePath(canonical)) {
    throw httpError('only .md/.markdown/.mmd/.mermaid are supported', 400)
  }
  const kind = graphSourceKind(canonical)
  const text = await readFile(canonical, 'utf8')
  const name = basename(canonical, extname(canonical))
  const elements = await attachNodeImages(
    extractElementsForSource(kind, text, name),
    imageIOFor(dirname(canonical), roots),
  )
  return { fileName: basename(canonical), filePath: canonical, kind, elements }
}

/** 渲染完整图页面 HTML（含 acquireVsCodeApi 桩与主题 class）。 */
export async function renderGraph3dHtml(file, theme = 'dark', roots = allowedRoots()) {
  setLocale('zh-cn')
  const { fileName, filePath, elements } = await parseGraph(file, roots)
  const nonce = generateNonce()
  const html = renderGraph3dPage({
    title: `3D：${fileName}`,
    csp: dshCsp(nonce),
    nonce,
    runtimeScript: '/wispkit/asset/graph3d.js',
    runtimeStyle: '/wispkit/asset/graph3d.css',
    payload: { fileName, filePath, elements },
  })
  const bridge = `<script nonce="${nonce}">window.acquireVsCodeApi=function(){return{postMessage:function(m){try{window.parent.postMessage(m,'*')}catch(e){}}}};window.__WISPKIT_DSH__=${JSON.stringify({ file: filePath })};</script>`
  const bodyClass = theme === 'light' ? 'vscode-light' : 'vscode-dark'
  return html.replace('</head>', bridge + '</head>').replace('<body>', `<body class="${bodyClass}">`)
}

function json(status, value) {
  return new Response(JSON.stringify(value), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
  })
}

function text(status, body, type) {
  return new Response(body, { status, headers: { 'content-type': type, 'cache-control': 'no-store' } })
}

/** 把三条路由挂到 webServer 生命周期上。 */
export function registerRoutes(ctx) {
  ctx.effect(() => ctx.webServer.register({
    kind: 'prefix',
    path: '/wispkit/asset',
    resource: async (request) => {
      try {
        const url = new URL(request.url)
        const name = decodeURIComponent(url.pathname.slice('/wispkit/asset/'.length))
        if (name !== basename(name) || !ASSET_WHITELIST.has(name)) {
          return text(404, 'asset not found', 'text/plain; charset=utf-8')
        }
        const body = await readFile(join(MEDIA_DIR, name))
        return text(200, body, ASSET_WHITELIST.get(name))
      } catch (error) {
        return text(500, `asset error: ${error instanceof Error ? error.message : String(error)}`, 'text/plain; charset=utf-8')
      }
    },
  }), 'wispkit-dsh: asset')

  ctx.effect(() => ctx.webServer.register({
    kind: 'prefix',
    path: '/wispkit/page',
    resource: async (request) => {
      try {
        const url = new URL(request.url)
        const file = url.searchParams.get('file') || ''
        const theme = url.searchParams.get('theme') || 'dark'
        const html = await renderGraph3dHtml(file, theme)
        return text(200, html, 'text/html; charset=utf-8')
      } catch (error) {
        return json(error.status || 500, { ok: false, error: error instanceof Error ? error.message : String(error) })
      }
    },
  }), 'wispkit-dsh: page')

  ctx.effect(() => ctx.webServer.register({
    kind: 'prefix',
    path: '/wispkit/api',
    resource: async (request) => {
      try {
        const url = new URL(request.url)
        const op = url.pathname.slice('/wispkit/api/'.length)
        if (op === 'health') {
          return json(200, { ok: true, name: 'wispkit-dsh', roots: allowedRoots() })
        }
        if (op === 'parse') {
          const file = url.searchParams.get('file') || ''
          const result = await parseGraph(file)
          return json(200, { ok: true, ...result })
        }
        if (op === 'list') {
          const root = url.searchParams.get('root') || ''
          if (root) {
            // 校验 root 必须 realpath 后落在允许根内（根外 403 / 不存在 404 / 非目录 400）
            try {
              const canonical = await assertAllowedPath(root)
              const info = await stat(canonical)
              if (!info.isDirectory()) return json(400, { ok: false, error: 'root is not a directory' })
            } catch (error) {
              return json(error.status || 500, { ok: false, error: error instanceof Error ? error.message : String(error) })
            }
          }
          const files = await listSourceFiles(root ? [root] : allowedRoots())
          return json(200, { ok: true, roots: allowedRoots(), files })
        }
        return json(404, { ok: false, error: `unknown api: ${op}` })
      } catch (error) {
        return json(error.status || 500, { ok: false, error: error instanceof Error ? error.message : String(error) })
      }
    },
  }), 'wispkit-dsh: api')
}
