import type { XamlRenderResult } from './dto.js';
import { XamlRenderError } from './errors.js';
import type { XamlRenderer, XamlRenderRequest } from './xaml-renderer.js';

/** 渲染 XAML 预览：校验输入后委托出站渲染端口。 */
export class RenderXamlPreview {
	public constructor(private readonly renderer: XamlRenderer) {}

	public async execute(request: XamlRenderRequest): Promise<XamlRenderResult> {
		if (!request.xamlPath.trim()) {
			throw new XamlRenderError('XAML 源文件路径为空');
		}
		if (!request.pngPath.trim()) {
			throw new XamlRenderError('渲染输出 PNG 路径为空');
		}
		return this.renderer.render(request);
	}
}
