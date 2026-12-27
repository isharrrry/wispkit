import type { XamlRenderResult } from './dto.js';

/** 一次渲染请求的输入。程序集列表随文档变化，故放在请求里而非渲染器构造时。 */
export interface XamlRenderRequest {
	readonly xamlPath: string;
	readonly pngPath: string;
	readonly extraAssemblies: readonly string[];
}

/** 出站端口：把 `.xaml` 渲染成 PNG。任何失败都返回 `{ok:false}`，不抛异常。 */
export interface XamlRenderer {
	render(request: XamlRenderRequest): Promise<XamlRenderResult>;
}
