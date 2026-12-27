/**
 * wispkit-dsh「3D 图浏览」Host 半入口。
 *
 * 只读：注册 /wispkit/asset（静态资源）、/wispkit/page（图页面）、
 * /wispkit/api（health / parse）三条同源路由，全部走 ctx.webServer.register。
 * 不引入运行时 npm 依赖，仅用 Node 内置 fs/path/url。
 */
import { registerRoutes } from './host/graph3d.js'

export const name = 'wispkit-dsh'
export const inject = ['webServer']

/** @param {import('@deepseek-ai/cordis').Context} ctx */
export function apply(ctx) {
  registerRoutes(ctx)
}
