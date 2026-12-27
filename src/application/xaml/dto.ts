/** XAML 渲染结果（出站端口与用例共用）。失败绝不抛异常，统一返回 `{ok:false}`。 */
export interface XamlRenderResult {
	readonly ok: boolean;
	readonly pngPath?: string;
	readonly width?: number;
	readonly height?: number;
	readonly root?: string;
	readonly mode?: string;
	readonly error?: string;
	readonly errorType?: string;
}
