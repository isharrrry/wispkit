import * as vscode from 'vscode';
import { t } from '../../../../application/shared/i18n/index.js';
import type { ShortcutEditForm } from '../../../../application/shell-link/index.js';
import { binaryContentSecurityPolicy } from '../../../../ui/webview/csp.js';
import { generateNonce } from '../webview/nonce.js';
import { BinaryPresenter, type BinaryPresenterDependencies } from './binary-presenter.js';
import type { BinaryKind } from './view-types.js';

function fileName(uri: vscode.Uri): string {
	const segments = uri.path.split('/').filter(Boolean);
	return segments[segments.length - 1] ?? uri.path;
}

function collectMediaResourceRoots(context: vscode.ExtensionContext, documentUri: vscode.Uri): vscode.Uri[] {
	const roots: vscode.Uri[] = [context.extensionUri];
	try {
		roots.push(vscode.Uri.joinPath(documentUri, '..'));
	} catch {
		// untitled: 等没有父目录的 scheme
	}
	for (const folder of vscode.workspace.workspaceFolders ?? []) {
		roots.push(folder.uri);
	}
	return roots;
}

/**
 * `.lnk` / `.exe` 的属性页。
 *
 * 走 `CustomEditorProvider` 而不是文本编辑器：这两种格式根本不是文本，让 VS Code
 * 先把它读成 TextDocument 只会得到乱码。默认打开方式**不是**这个视图 —— 视图登记的
 * `priority` 是 `option`，只有用户主动「打开方式」或配置里选了才进来。
 *
 * 本类只做 `vscode` 接线；读文件 / 解析 / 描述 / 渲染 / 保存 / 系统打开都在
 * `BinaryPresenter` 里，用注入的端口完成。
 */
export class BinaryEditorProvider implements vscode.CustomEditorProvider<vscode.CustomDocument> {
	private readonly presenter: BinaryPresenter;

	public constructor(
		private readonly context: vscode.ExtensionContext,
		private readonly kind: BinaryKind,
		deps: BinaryPresenterDependencies,
	) {
		this.presenter = new BinaryPresenter(deps);
	}

	private readonly onDidChangeEmitter = new vscode.EventEmitter<vscode.CustomDocumentEditEvent<vscode.CustomDocument>>();
	public readonly onDidChangeCustomDocument = this.onDidChangeEmitter.event;

	public openCustomDocument(uri: vscode.Uri): vscode.CustomDocument {
		return {
			uri,
			dispose: () => {
				// 只读视图（`lnk` 的编辑走自己的按钮，不经过 document 的脏标记）
			},
		};
	}

	public async resolveCustomEditor(document: vscode.CustomDocument, webviewPanel: vscode.WebviewPanel): Promise<void> {
		const webview = webviewPanel.webview;
		const nonce = generateNonce();
		const cspSource = webview.cspSource;

		webview.options = {
			enableScripts: true,
			enableForms: false,
			localResourceRoots: collectMediaResourceRoots(this.context, document.uri),
		};

		const runtimeScript = webview.asWebviewUri(
			vscode.Uri.joinPath(this.context.extensionUri, 'out', 'web', 'binary.js'),
		).toString();
		const runtimeStyle = webview.asWebviewUri(
			vscode.Uri.joinPath(this.context.extensionUri, 'out', 'web', 'binary.css'),
		).toString();

		const render = async (statusText?: string, statusLevel?: 'ok' | 'error' | 'info'): Promise<void> => {
			webview.html = await this.presenter.buildPage(this.kind, document.uri.fsPath, {
				title: fileName(document.uri),
				nonce,
				csp: binaryContentSecurityPolicy(cspSource, nonce),
				runtimeScript,
				runtimeStyle,
				statusText,
				statusLevel,
			});
		};

		await render();

		webview.onDidReceiveMessage(async message => {
			if (message?.type === 'wispkit.binary.openSystem') {
				await this.openWithSystem(document.uri);
				return;
			}
			if (message?.type === 'wispkit.binary.save' && message.fields && typeof message.fields === 'object') {
				const fields = message.fields as Record<string, unknown>;
				const form: ShortcutEditForm = {
					targetPath: typeof fields.targetPath === 'string' ? fields.targetPath : '',
					arguments: typeof fields.arguments === 'string' ? fields.arguments : '',
					workingDirectory: typeof fields.workingDirectory === 'string' ? fields.workingDirectory : '',
					description: typeof fields.description === 'string' ? fields.description : '',
				};
				try {
					const result = await this.presenter.saveShortcut(document.uri.fsPath, form);
					await render(result.text, result.level);
				} catch (error) {
					webview.postMessage({
						type: 'wispkit.binary.status',
						text: t('保存失败：{reason}', { reason: error instanceof Error ? error.message : String(error) }),
						level: 'error',
					});
				}
			}
		});
	}

	private async openWithSystem(uri: vscode.Uri): Promise<void> {
		try {
			await this.presenter.openWithSystem(uri.fsPath);
		} catch (error) {
			void vscode.window.showErrorMessage(t('无法用系统方式打开：{reason}', {
				reason: error instanceof Error ? error.message : String(error),
			}));
		}
	}

	public async saveCustomDocument(_document: vscode.CustomDocument): Promise<void> {
		// 二进制属性页不是可保存的文本：`.lnk` 的改动由页面自己的按钮写回。
	}

	public async saveCustomDocumentAs(document: vscode.CustomDocument, destination: vscode.Uri): Promise<void> {
		const bytes = await vscode.workspace.fs.readFile(document.uri);
		await vscode.workspace.fs.writeFile(destination, bytes);
		await vscode.commands.executeCommand('vscode.open', destination);
	}

	public async revertCustomDocument(_document: vscode.CustomDocument): Promise<void> {
		// 只读视图
	}

	public async backupCustomDocument(
		document: vscode.CustomDocument,
		context: vscode.CustomDocumentBackupContext,
	): Promise<vscode.CustomDocumentBackup> {
		return {
			id: context.destination.toString(),
			delete: () => {
				// 没有备份内容需要删除
			},
		};
	}
}

export function registerBinaryEditorProvider(
	context: vscode.ExtensionContext,
	viewType: string,
	kind: BinaryKind,
	deps: BinaryPresenterDependencies,
): vscode.Disposable {
	return vscode.window.registerCustomEditorProvider(
		viewType,
		new BinaryEditorProvider(context, kind, deps),
		{
			webviewOptions: { retainContextWhenHidden: true },
			supportsMultipleEditorsPerDocument: true,
		},
	);
}
