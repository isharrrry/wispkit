import * as path from 'node:path';
import * as vscode from 'vscode';
import { t } from '../../../application/shared/i18n/index.js';
import { viewKindForPath } from '../../../application/standalone/index.js';
import { escapeHtml } from '../../../ui/shared/html.js';
import { generateNonce } from './webview/nonce.js';
import type { ReadOnlyMode } from './readonly/state.js';
import { registerTreeEditor, treeFrameScript, type TreeDocument } from './tree-editor.js';

const editors = ['treemd', 'drawcode', 'flowscope'] as const;
type Editor = typeof editors[number];
type Integration = Editor | 'convert';
type OpenIntegration = (options: {
	view: Integration; filePath: string; root: string; readOnly: boolean; baseDir: string;
}) => Promise<{ url: string; dispose(): void }>;

export function integrationViewFor(filePath: string): Editor | undefined {
	const kind = viewKindForPath(filePath);
	return editors.find(view => view === kind);
}

export function activeResource(): vscode.Uri | undefined {
	const input = vscode.window.tabGroups.activeTabGroup.activeTab?.input;
	return input instanceof vscode.TabInputCustom ? input.uri : vscode.window.activeTextEditor?.document.uri;
}

/** VS Code updates the body classes on theme changes, including high contrast. */
function flowThemeScript(nonce: string): string {
	return `<script nonce="${nonce}">(() => {
		const frame = document.querySelector('iframe');
		const sync = () => {
			const light = document.body.matches('.vscode-light, .vscode-high-contrast-light');
			frame.contentWindow?.postMessage({ type: 'wispkit.theme', mode: light ? 'light' : 'dark' }, new URL(frame.src).origin);
		};
		new MutationObserver(sync).observe(document.body, { attributes: true, attributeFilter: ['class'] });
		frame.addEventListener('load', sync);
		sync();
	})();</script>`;
}

/** Only the session origin may be framed. Only editable TreeMD gets an editor bridge. */
function frameHtml(url: string, view: Integration, tree?: TreeDocument): string {
	const nonce = generateNonce();
	const address = new URL(url);
	const origin = escapeHtml(address.origin);
	if (tree) { address.hash = `vscode=${tree.key}`; }
	if (view === 'flowscope') {
		const kind = vscode.window.activeColorTheme.kind;
		address.searchParams.set('theme', kind === vscode.ColorThemeKind.Light || kind === vscode.ColorThemeKind.HighContrastLight ? 'light' : 'dark');
	}
	return `<!doctype html><html><head><meta charset="utf-8">
		<meta http-equiv="Content-Security-Policy" content="default-src 'none'; frame-src ${origin}; style-src 'nonce-${nonce}'; script-src 'nonce-${nonce}';">
		<style nonce="${nonce}">html,body,iframe{display:block;border:0;padding:0;margin:0;width:100%;height:100%;overflow:hidden}</style>
		</head><body><iframe title="Wispkit ${view}" src="${escapeHtml(address.href)}" referrerpolicy="no-referrer"
		sandbox="allow-same-origin allow-scripts allow-forms allow-downloads allow-modals"></iframe>
		${tree ? treeFrameScript(nonce, tree.key) : view === 'flowscope' ? flowThemeScript(nonce) : ''}</body></html>`;
}

/** Keep files on disk: neither the extension nor the webview reads an entire dataset. */
export function registerIntegrations(context: vscode.ExtensionContext, mode: ReadOnlyMode, open: OpenIntegration): vscode.Disposable {
	const sessions = new Set<vscode.Disposable>();
	const baseDir = context.asAbsolutePath('out/integrations');
	async function show(view: Integration, uri: vscode.Uri, panel: vscode.WebviewPanel, tree?: TreeDocument): Promise<void> {
		let disposed = false;
		let session: Awaited<ReturnType<OpenIntegration>> | undefined;
		const cleanup = new vscode.Disposable(() => {
			disposed = true;
			sessions.delete(cleanup);
			tree?.dispose();
			session?.dispose();
		});
		sessions.add(cleanup);
		panel.onDidDispose(() => cleanup.dispose());
		panel.webview.options = { enableScripts: true, enableForms: true, localResourceRoots: [] };
		try {
			if (uri.scheme !== 'file' || (view !== 'convert' && integrationViewFor(uri.path) !== view)) {
				throw new Error(t('Wispkit 没有适用于该文件类型的视图。'));
			}
			const dirty = vscode.workspace.textDocuments.some(doc => doc.isDirty && doc.uri.toString() === uri.toString());
			if (dirty) {
				throw new Error(`${path.basename(uri.fsPath)}: ${t('未保存')}`);
			}
			const stat = await vscode.workspace.fs.stat(uri);
			const readOnly = mode.enabled || !vscode.workspace.isTrusted || stat.permissions === vscode.FilePermission.Readonly;
			if (view === 'convert' && readOnly) {
				throw new Error(t('编辑被拒绝（文件可能是只读的）'));
			}
			const root = vscode.workspace.getWorkspaceFolder(uri)?.uri.fsPath
				?? (stat.type & vscode.FileType.Directory ? uri.fsPath : path.dirname(uri.fsPath));
			if (disposed) { return; }
			session = await open({ view, filePath: uri.fsPath, root, readOnly, baseDir });
			if (disposed) { session.dispose(); return; }
			const url = vscode.env.remoteName ? (await vscode.env.asExternalUri(vscode.Uri.parse(session.url))).toString(true) : session.url;
			if (disposed) { return; }
			if (!readOnly) { tree?.attach(panel); }
			panel.webview.html = frameHtml(url, view, readOnly ? undefined : tree);
		} catch (error) {
			if (disposed) { return; }
			cleanup.dispose();
			const detail = error instanceof Error ? error.message : String(error);
			panel.webview.html = `<!doctype html><meta http-equiv="Content-Security-Policy" content="default-src 'none'"><p>${escapeHtml(t('打开失败：{detail}', { detail }))}</p>`;
		}
	}

	return vscode.Disposable.from(
		registerTreeEditor((doc, panel) => show('treemd', doc.uri, panel, doc), mode),
		...editors.filter(view => view !== 'treemd').map(view => vscode.window.registerCustomEditorProvider(`wispkit.${view}`, {
			openCustomDocument: (uri: vscode.Uri) => ({ uri, dispose() { /* panel owns the session */ } }),
			resolveCustomEditor: (document: vscode.CustomDocument, panel: vscode.WebviewPanel) => show(view, document.uri, panel),
		}, { webviewOptions: { retainContextWhenHidden: true } })),
		vscode.commands.registerCommand('wispkit.convert', async (resource?: vscode.Uri) => {
			const uri = resource ?? activeResource() ?? (await vscode.window.showOpenDialog({ canSelectMany: false }))?.[0];
			if (!uri) { return; }
			const panel = vscode.window.createWebviewPanel('wispkit.convert', `Wispkit · ${path.basename(uri.fsPath)}`,
				vscode.ViewColumn.Active, { retainContextWhenHidden: true });
			await show('convert', uri, panel);
		}),
		new vscode.Disposable(() => { for (const session of sessions) { session.dispose(); } }),
	);
}
