import { randomBytes } from 'node:crypto';
import * as vscode from 'vscode';
import type { ReadOnlyMode } from './readonly/state.js';

type Draft = { content: string; hash: string };
type Reply = { id: number; draft?: Draft; error?: string; ok?: boolean };
type Op = 'save' | 'revert' | 'snapshot' | 'restore';

/** The iframe gets a private MessagePort targeted at the exact listener origin.
 * Incoming window events from the embedded page are never forwarded as commands. */
export function treeFrameScript(nonce: string, key: string): string {
	return `<script nonce="${nonce}">(() => {
		const api = acquireVsCodeApi(), frame = document.querySelector('iframe');
		const {port1,port2} = new MessageChannel();
		port1.onmessage = ({data}) => api.postMessage({key:'${key}',data});
		window.addEventListener('message', event => {
			// VS Code's same-origin preload calls contentWindow.postMessage.
			if (event.origin !== window.origin || event.source === frame.contentWindow || event.data?.key !== '${key}') return;
			port1.postMessage(event.data.request);
		});
		frame.addEventListener('load', () => frame.contentWindow.postMessage({key:'${key}'}, new URL(frame.src).origin, [port2]), {once:true});
	})();</script>`;
}

function validateDraft(value: Draft | undefined): Draft {
	if (!value || typeof value.content !== 'string' || typeof value.hash !== 'string' || !value.hash) {
		throw Error('TreeMD: invalid document snapshot');
	}
	return value;
}

export class TreeDocument implements vscode.CustomDocument {
	readonly key = randomBytes(24).toString('hex');
	private panel?: vscode.WebviewPanel;
	private listener?: vscode.Disposable;
	private seq = 0;
	private pending = new Map<number, (reply: Reply) => void>();
	private dirty = false;
	private nativeOperation = false;

	constructor(readonly uri: vscode.Uri, private readonly change: () => void, private readonly mode: ReadOnlyMode, private backup?: Draft) {}

	attach(panel: vscode.WebviewPanel): void {
		this.panel = panel;
		this.listener = panel.webview.onDidReceiveMessage(message => {
			if (message?.key !== this.key || !message.data || !vscode.workspace.isTrusted) { return; }
			const data = message.data;
			if (Number.isSafeInteger(data.id)) {
				this.pending.get(data.id)?.(data);
			} else if (data.type === 'ready' && this.backup) {
				const draft = this.backup;
				this.backup = undefined;
				void this.request('restore', draft).catch(error => vscode.window.showErrorMessage(String(error)));
			} else if (data.type === 'dirty' && typeof data.dirty === 'boolean') {
				const changed = this.dirty;
				this.dirty = data.dirty;
				if (this.dirty) { this.change(); }
				// In-page undo or reload can return to the clean revision.
				else if (changed && !this.nativeOperation && panel.active) { void this.saveActive(); }
			} else if (data.type === 'requestSave' && panel.active) {
				void this.saveActive();
			}
		});
	}

	private async saveActive(): Promise<void> {
		const input = vscode.window.tabGroups.activeTabGroup.activeTab?.input;
		if (input instanceof vscode.TabInputCustom && input.viewType === 'wispkit.treemd' && input.uri.toString() === this.uri.toString()) {
			try { await vscode.commands.executeCommand('workbench.action.files.save'); }
			catch (error) { void vscode.window.showErrorMessage(String(error)); }
		}
	}

	private request(op: Op, draft?: Draft): Promise<Reply> {
		const webview = this.panel?.webview;
		if (!webview || !vscode.workspace.isTrusted || (op === 'save' && this.mode.enabled)) {
			return Promise.reject(Error('TreeMD: editor unavailable or read-only'));
		}
		const id = ++this.seq;
		return new Promise((resolve, reject) => {
			const fail = () => this.pending.get(id)?.({ id, error: 'TreeMD: no response from editor' });
			const timer = setTimeout(fail, 30_000);
			this.pending.set(id, reply => {
				clearTimeout(timer);
				this.pending.delete(id);
				if (reply.ok === true || (op === 'snapshot' && reply.draft)) { resolve(reply); }
				else { reject(Error(reply.error || 'TreeMD: operation failed')); }
			});
			void webview.postMessage({ key: this.key, request: { op, id, draft } }).then(sent => { if (!sent) { fail(); } }, fail);
		});
	}

	async perform(op: 'save' | 'revert'): Promise<void> {
		if (this.nativeOperation) { throw Error('TreeMD: save already in progress'); }
		this.nativeOperation = true;
		try { await this.request(op); } finally { this.nativeOperation = false; }
	}

	async snapshot(): Promise<Draft> { return validateDraft((await this.request('snapshot')).draft); }

	dispose(): void {
		this.listener?.dispose();
		this.panel = undefined;
		for (const [id, done] of this.pending) { done({ id, error: 'TreeMD: editor closed' }); }
	}
}

export function registerTreeEditor(show: (doc: TreeDocument, panel: vscode.WebviewPanel) => Promise<void>, mode: ReadOnlyMode): vscode.Disposable {
	const change = new vscode.EventEmitter<vscode.CustomDocumentContentChangeEvent<TreeDocument>>();
	const provider: vscode.CustomEditorProvider<TreeDocument> = {
		onDidChangeCustomDocument: change.event,
		async openCustomDocument(uri, { backupId }) {
			const draft = backupId && vscode.workspace.isTrusted && !mode.enabled
				? validateDraft(JSON.parse(Buffer.from(await vscode.workspace.fs.readFile(vscode.Uri.parse(backupId))).toString('utf8'))) : undefined;
			const document = new TreeDocument(uri, () => change.fire({ document }), mode, draft);
			return document;
		},
		resolveCustomEditor: show,
		saveCustomDocument: doc => doc.perform('save'),
		revertCustomDocument: doc => doc.perform('revert'),
		async saveCustomDocumentAs(doc, destination) {
			if (mode.enabled || !vscode.workspace.isTrusted || destination.scheme !== 'file') { throw Error('TreeMD: read-only'); }
			if (doc.uri.toString() === destination.toString()) { return doc.perform('save'); }
			const draft = await doc.snapshot();
			await vscode.workspace.fs.writeFile(destination, Buffer.from(draft.content));
		},
		async backupCustomDocument(doc, { destination }, cancellation) {
			const draft = await doc.snapshot();
			if (cancellation.isCancellationRequested) { throw new vscode.CancellationError(); }
			await vscode.workspace.fs.writeFile(destination, Buffer.from(JSON.stringify(draft)));
			return { id: destination.toString(), delete: () => { void vscode.workspace.fs.delete(destination).then(undefined, () => {}); } };
		},
	};
	return vscode.Disposable.from(change, vscode.window.registerCustomEditorProvider('wispkit.treemd', provider,
		{ webviewOptions: { retainContextWhenHidden: true }, supportsMultipleEditorsPerDocument: false }));
}
