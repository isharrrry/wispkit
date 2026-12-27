import { t } from '../../../../application/shared/i18n/index.js';
import type { RenderXamlPreview, XamlRenderResult } from '../../../../application/xaml/index.js';

/** 找不到关联 XAML 时的 errorType。 */
export const LINKED_XAML_MISSING = '找不到同名 XAML';

export interface XamlRenderSessionDependencies {
	readonly preview: RenderXamlPreview;
	readonly fileExists: (fsPath: string) => Promise<boolean>;
	readonly discoverAssemblies: (documentPath: string) => Promise<string[]>;
	readonly writeFile: (fsPath: string, bytes: Uint8Array) => Promise<void>;
}

export interface XamlRenderSessionConfig {
	readonly executable: string;
	readonly documentPath: string;
	readonly linkedPath: string;
	readonly rendersLinked: boolean;
	/** 渲染磁盘文档时输出 PNG 的路径。 */
	readonly documentPngPath: string;
	/** 渲染编辑区文本时先落盘到这个临时 XAML 路径。 */
	readonly previewXamlPath: string;
	/** 渲染编辑区文本时输出 PNG 的路径。 */
	readonly previewPngPath: string;
}

/**
 * 每个编辑器会话的渲染核心：把「渲染磁盘文档」与「渲染编辑区当前文本」两条路径
 * 都收口到 `RenderXamlPreview` 用例。不依赖 `vscode`，可注入 fake 端口单测。
 */
export class XamlRenderSession {
	public constructor(
		private readonly deps: XamlRenderSessionDependencies,
		private readonly config: XamlRenderSessionConfig,
	) {}

	public async renderDocument(): Promise<XamlRenderResult> {
		// 每次都重新判断：视图开着的时候用户可能把同名 .xaml 建出来
		if (this.config.rendersLinked && !(await this.deps.fileExists(this.config.linkedPath))) {
			return {
				ok: false,
				errorType: LINKED_XAML_MISSING,
				error: t('{path} 不存在。', { path: this.config.linkedPath }),
			};
		}
		return this.renderPath(this.config.linkedPath, this.config.documentPngPath);
	}

	public async renderText(text: string): Promise<XamlRenderResult> {
		// 编辑区装的是 C# 时，可渲染的只有磁盘上的同名 .xaml
		if (this.config.rendersLinked) {
			return this.renderDocument();
		}
		await this.deps.writeFile(this.config.previewXamlPath, new TextEncoder().encode(text));
		return this.renderPath(this.config.previewXamlPath, this.config.previewPngPath);
	}

	private async renderPath(xamlPath: string, pngPath: string): Promise<XamlRenderResult> {
		if (!(await this.deps.fileExists(this.config.executable))) {
			return {
				ok: false,
				errorType: 'RendererMissing',
				error: t('找不到 XAML 渲染器：{path}\n请在 Wispkit\\tools\\xaml-render 下执行 dotnet build -c Release。', { path: this.config.executable }),
			};
		}
		return this.deps.preview.execute({
			xamlPath,
			pngPath,
			extraAssemblies: await this.deps.discoverAssemblies(this.config.documentPath),
		});
	}
}
