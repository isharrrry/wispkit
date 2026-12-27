import * as vscode from 'vscode';
import * as crypto from 'node:crypto';
import { t } from '../../../../application/shared/i18n/index.js';
import type { RenderXamlPreview, XamlRenderResult } from '../../../../application/xaml/index.js';
import { strictContentSecurityPolicy } from '../../../../ui/webview/csp.js';
import { escapeHtml } from '../../../../ui/shared/html.js';
import type { XamlViewConfig } from '../../../../ui/xaml/page.js';
import { renderXamlPage } from '../../../../ui/xaml/page.js';
import { generateNonce } from '../webview/nonce.js';
import { LINKED_XAML_MISSING, XamlRenderSession } from './render-session.js';

export const XAML_VIEW_TYPE = 'wispkit.xaml';

export { LINKED_XAML_MISSING };

/** 渲染器随扩展分发：tools/xaml-render 的 Release 产物（framework-dependent，几百 KB）。 */
export function rendererExecutable(extensionUri: vscode.Uri): string {
	return vscode.Uri.joinPath(extensionUri, 'tools', 'xaml-render', 'bin', 'Release', 'net10.0-windows', 'XamlRender.exe').fsPath;
}

/** 关联的 XAML：`.xaml.cs` 渲染同名 `.xaml`，其他文件渲染自己。 */
export function linkedXamlUri(documentUri: vscode.Uri): vscode.Uri {
	const name = documentUri.path.split('/').pop() ?? '';
	if (!name.toLowerCase().endsWith('.xaml.cs')) {
		return documentUri;
	}
	// 去掉结尾的 `.cs`，留下 `Foo.xaml`
	return vscode.Uri.joinPath(documentUri, '..', name.slice(0, -3));
}

async function fileExists(uri: vscode.Uri): Promise<boolean> {
	try {
		await vscode.workspace.fs.stat(uri);
		return true;
	} catch {
		return false;
	}
}

async function readDirectory(uri: vscode.Uri): Promise<[string, vscode.FileType][]> {
	try {
		return await vscode.workspace.fs.readDirectory(uri);
	} catch {
		return [];
	}
}

/** 某目录下 `bin/(Release|Debug)/<tfm>/*.dll` —— 就是该项目的编译产物。 */
async function binAssemblies(directory: vscode.Uri): Promise<string[]> {
	const found: string[] = [];
	for (const configuration of ['Release', 'Debug']) {
		const configurationRoot = vscode.Uri.joinPath(directory, 'bin', configuration);
		for (const [framework, type] of await readDirectory(configurationRoot)) {
			if (type !== vscode.FileType.Directory) {
				continue;
			}
			const frameworkRoot = vscode.Uri.joinPath(configurationRoot, framework);
			for (const [file, fileType] of await readDirectory(frameworkRoot)) {
				if (fileType === vscode.FileType.File && file.toLowerCase().endsWith('.dll')) {
					found.push(vscode.Uri.joinPath(frameworkRoot, file).fsPath);
				}
			}
		}
	}
	return found;
}

/**
 * `x:Class` 指向的类型必须先在进程里，渲染器才能把内容填上去。
 * 从 xaml 所在目录逐级向上找 bin（最多 4 层），拿到项目自己的 dll。
 */
export async function discoverAssemblies(documentUri: vscode.Uri, maxDepth = 4): Promise<string[]> {
	let directory = vscode.Uri.joinPath(documentUri, '..');

	for (let depth = 0; depth < maxDepth; depth++) {
		const found = await binAssemblies(directory);
		if (found.length > 0) {
			return found.slice(0, 40);
		}
		const parent = vscode.Uri.joinPath(directory, '..');
		if (parent.toString() === directory.toString()) {
			break;
		}
		directory = parent;
	}
	return [];
}

export interface XamlEditorDependencies {
	readonly renderPreview: RenderXamlPreview;
	readonly readConfig: () => XamlViewConfig;
}

interface Rendered {
	readonly result: XamlRenderResult;
	readonly imageSrc?: string;
}

export class XamlEditorProvider implements vscode.CustomTextEditorProvider {

	public register(): vscode.Disposable {
		return vscode.window.registerCustomEditorProvider(
			XAML_VIEW_TYPE,
			this,
			{
				webviewOptions: { retainContextWhenHidden: true },
				supportsMultipleEditorsPerDocument: true,
			},
		);
	}

	public constructor(
		private readonly context: vscode.ExtensionContext,
		private readonly deps: XamlEditorDependencies,
	) { }

	public async resolveCustomTextEditor(
		document: vscode.TextDocument,
		webviewPanel: vscode.WebviewPanel,
		_token: vscode.CancellationToken,
	): Promise<void> {
		const webview = webviewPanel.webview;
		const storageDirectory = vscode.Uri.joinPath(this.context.storageUri ?? this.context.globalStorageUri, 'xaml-render');
		await vscode.workspace.fs.createDirectory(storageDirectory);

		webview.options = {
			enableScripts: true,
			enableForms: false,
			localResourceRoots: [
				this.context.extensionUri,
				// PNG 写在这个目录里：不进 localResourceRoots 的话 webview 会拒载，右侧一片空白
				storageDirectory,
				...collectDocumentRoots(document.uri),
			],
		};

		const nonce = generateNonce();
		const documentKey = crypto.createHash('sha1').update(document.uri.toString()).digest('hex').slice(0, 16);

		/** 编辑区里的语言决定高亮规则。 */
		const language: 'xaml' | 'csharp' = document.uri.path.toLowerCase().endsWith('.xaml.cs') ? 'csharp' : 'xaml';
		const linkedUri = linkedXamlUri(document.uri);
		const rendersLinked = linkedUri.toString() !== document.uri.toString();
		const renderTargetName = rendersLinked ? (linkedUri.path.split('/').pop() ?? undefined) : undefined;

		const session = new XamlRenderSession(
			{
				preview: this.deps.renderPreview,
				fileExists: path => fileExists(vscode.Uri.file(path)),
				discoverAssemblies: path => discoverAssemblies(vscode.Uri.file(path)),
				writeFile: async (path, bytes) => {
					await vscode.workspace.fs.writeFile(vscode.Uri.file(path), bytes);
				},
			},
			{
				executable: rendererExecutable(this.context.extensionUri),
				documentPath: document.uri.fsPath,
				linkedPath: linkedUri.fsPath,
				rendersLinked,
				documentPngPath: vscode.Uri.joinPath(storageDirectory, `${documentKey}.png`).fsPath,
				previewXamlPath: vscode.Uri.joinPath(storageDirectory, `preview-${documentKey}.xaml`).fsPath,
				previewPngPath: vscode.Uri.joinPath(storageDirectory, `preview-${documentKey}.png`).fsPath,
			},
		);

		const toRendered = (result: XamlRenderResult): Rendered => ({
			result,
			imageSrc: result.ok ? webview.asWebviewUri(vscode.Uri.file(result.pngPath ?? '')).toString() : undefined,
		});

		/** 关联 XAML 缺失时覆盖默认那套「x:Class 常见原因」提示。 */
		const missingHint = t('这个视图渲染的是与它同名的 <code>.xaml</code>（<code>{name}</code>）。当前找不到该文件，所以右侧没有可渲染的内容；左侧代码不受影响，照常可以编辑与保存。', { name: escapeHtml(renderTargetName ?? '') });

		const paint = (rendered: Rendered): void => {
			webview.html = renderXamlPage({
				title: document.uri.path.split('/').pop() ?? 'XAML',
				csp: strictContentSecurityPolicy(webview.cspSource, nonce),
				nonce,
				runtimeScript: webview.asWebviewUri(vscode.Uri.joinPath(this.context.extensionUri, 'out', 'web', 'xaml.js')).toString(),
				runtimeStyle: webview.asWebviewUri(vscode.Uri.joinPath(this.context.extensionUri, 'out', 'web', 'xaml.css')).toString(),
				code: document.getText(),
				language,
				imageSrc: rendered.imageSrc,
				result: rendered.result,
				renderTargetName,
				errorHint: rendered.result.errorType === LINKED_XAML_MISSING ? missingHint : undefined,
				config: this.deps.readConfig(),
			});
		};

		/** 全文替换 + 落盘。返回可展示的原因，绝不抛给 webview。 */
		const saveText = async (text: string): Promise<{ ok: boolean; error?: string }> => {
			try {
				const current = document.getText();
				const edit = new vscode.WorkspaceEdit();
				edit.replace(
					document.uri,
					new vscode.Range(document.positionAt(0), document.positionAt(current.length)),
					text,
				);
				if (!(await vscode.workspace.applyEdit(edit))) {
					return { ok: false, error: t('编辑被拒绝（文件可能是只读的）') };
				}
				return (await document.save()) ? { ok: true } : { ok: false, error: t('保存未完成') };
			} catch (error) {
				return { ok: false, error: error instanceof Error ? error.message : String(error) };
			}
		};

		paint(toRendered(await session.renderDocument()));

		const messageSubscription = webview.onDidReceiveMessage(async message => {
			if (message?.type === 'wispkit.saveText') {
				const outcome = await saveText(String(message.text ?? ''));
				void webview.postMessage({ type: 'wispkit.saveResult', requestId: message.requestId, ...outcome });
				return;
			}

			if (message?.type === 'wispkit.renderXaml') {
				const rendered = toRendered(await session.renderText(String(message.text ?? '')));
				void webview.postMessage({
					type: 'wispkit.xamlRendered',
					requestId: message.requestId,
					ok: rendered.result.ok,
					imageSrc: rendered.imageSrc,
					error: rendered.result.error,
					errorType: rendered.result.errorType,
					root: rendered.result.root,
					width: rendered.result.width,
					height: rendered.result.height,
					mode: rendered.result.mode,
				});
			}
		});

		let timer: ReturnType<typeof setTimeout> | undefined;
		const changeSubscription = vscode.workspace.onDidChangeTextDocument(event => {
			const changed = event.document.uri.toString();
			// `.xaml.cs` 视图还要跟随同名 .xaml 的变化
			if (changed !== document.uri.toString() && changed !== linkedUri.toString()) {
				return;
			}
			if (timer) {
				clearTimeout(timer);
			}
			timer = setTimeout(() => {
				void session.renderDocument().then(result => paint(toRendered(result)));
			}, 300);
		});

		webviewPanel.onDidDispose(() => {
			if (timer) {
				clearTimeout(timer);
			}
			messageSubscription.dispose();
			changeSubscription.dispose();
		});
	}
}

function collectDocumentRoots(documentUri: vscode.Uri): vscode.Uri[] {
	const roots: vscode.Uri[] = [];
	try {
		roots.push(vscode.Uri.joinPath(documentUri, '..'));
	} catch {
		// untitled: 之类没有父目录的文档
	}
	return roots;
}
