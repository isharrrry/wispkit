/**
 * wispkit-dsh Host 半入口。
 *
 * 复用独立本地 Web 的全部视图路由与消息桥，挂载在 DSH webServer 的 `/wispkit` 前缀下；
 * 具体实现由 esbuild 打进 `host/core.js`（见 packages/wispkit-dsh/scripts/build.mjs）。
 */
import { registerRoutes } from './host/core.js'

export const name = 'wispkit-dsh'
export const inject = ['webServer']

/** @param {import('@deepseek-ai/cordis').Context} ctx */
export function apply(ctx) {
  registerRoutes(ctx)
}
