import { describe, expect, it, vi } from 'vitest';
import type { CustomReadonlyEditorProvider, CustomDocument, WebviewPanel, Uri } from 'vscode';
import { integrationViewFor, registerIntegrations } from '../../../../../src/adapters/inbound/vscode/integrations.js';
import { TreeDocument } from '../../../../../src/adapters/inbound/vscode/tree-editor.js';

const host = vi.hoisted(() => ({
	editors: new Map<string, CustomReadonlyEditorProvider<CustomDocument>>(),
	command: vi.fn(),
	panel: vi.fn(),
}));

vi.mock('vscode', () => {
	class Disposable {
		constructor(private cleanup?: () => void) {}
		dispose() { this.cleanup?.(); this.cleanup = undefined; }
		static from(...all: Disposable[]) { return new Disposable(() => all.forEach(d => d.dispose())); }
	}
	return {
		EventEmitter: class extends Disposable { event = vi.fn(); fire = vi.fn(); },
		Disposable, env: {}, FilePermission: { Readonly: 1 }, FileType: { Directory: 2 }, ViewColumn: { Active: -1 },
		workspace: {
			textDocuments: [], isTrusted: true, fs: { stat: async () => ({ type: 1 }) },
			getWorkspaceFolder: () => ({ uri: { fsPath: '/work' } }),
		},
		window: {
			registerCustomEditorProvider(id: string, provider: CustomReadonlyEditorProvider<CustomDocument>) {
				host.editors.set(id, provider);
				return new Disposable(() => host.editors.delete(id));
			},
			createWebviewPanel: host.panel,
		},
		commands: { registerCommand: (name: string, command: unknown) => {
			host.command(name, command);
			return new Disposable();
		} },
	};
});

function setup(readOnly = false) {
	const session = { url: 'http://127.0.0.1:1122/integrations/scope/', dispose: vi.fn() };
	const open = vi.fn(async () => session);
	const context = { asAbsolutePath: (name: string) => `/extension/${name}` };
	const registration = registerIntegrations(context as never, { enabled: readOnly } as never, open);
	const uri = { scheme: 'file', fsPath: '/work/plan.tree.md', path: '/work/plan.tree.md' } as Uri;
	const webview = { html: '', options: {}, onDidReceiveMessage: vi.fn() };
	let close: () => void = () => {};
	const panel = { webview, onDidDispose: (fn: () => void) => { close = fn; } } as unknown as WebviewPanel;
	host.panel.mockReturnValue(panel);
	const editor = host.editors.get('wispkit.treemd')!;
	const start = async () => editor.resolveCustomEditor(await editor.openCustomDocument(uri, {} as never, {} as never), panel, {} as never);
	return { start, uri, webview, open, session, registration, close: () => close() };
}

describe('VS Code integration sessions', () => {
	it('uses the compound suffix and does not claim plain Markdown', () => {
		expect(integrationViewFor('/work/TEST.TREE.MD')).toBe('treemd');
		expect(integrationViewFor('/work/test.md')).toBeUndefined();
		expect(integrationViewFor('/work/TEST.CSV')).toBe('flowscope');
		expect(integrationViewFor('/work/TEST.SO')).toBe('drawcode');
	});

	it('forwards the workspace boundary and only frames the scoped loopback session', async () => {
		const test = setup(true);
		await test.start();
		expect(test.open).toHaveBeenCalledWith({ view: 'treemd', readOnly: true, filePath: test.uri.fsPath, root: '/work', baseDir: '/extension/out/integrations' });
		expect(test.webview.html).toContain('frame-src http://127.0.0.1:1122;');
		expect(test.webview.html).not.toContain(test.uri.fsPath);
		expect(test.webview.options).toMatchObject({ localResourceRoots: [] });
		test.close();
		test.registration.dispose();
		expect(test.session.dispose).toHaveBeenCalledTimes(1);
	});

	it('disposes a late session if its tab closed while loading', async () => {
		const test = setup();
		test.open.mockImplementation(async () => { test.close(); return test.session; });
		await test.start();
		expect(test.webview.html).toBe('');
		expect(test.session.dispose).toHaveBeenCalledTimes(1);
		test.registration.dispose();
	});

	it('does not start the converter in read-only mode', async () => {
		const test = setup(true);
		const [name, command] = host.command.mock.calls.at(-1)!;
		expect(name).toBe('wispkit.convert');
		await command(test.uri);
		expect(test.open).not.toHaveBeenCalled();
		expect(test.webview.html).not.toContain('<iframe');
		test.registration.dispose();
	});

	it('TreeMD rejects foreign, stale and failed saves; disposing rejects pending work', async () => {
		const changed = vi.fn();
		const mode = { enabled: false };
		const doc = new TreeDocument({} as Uri, changed, mode as never);
		const messages = vi.fn();
		const postMessage = vi.fn(async () => true);
		doc.attach({ webview: { onDidReceiveMessage: messages, postMessage } } as never);
		const receive = messages.mock.calls[0]![0];
		receive({ key: 'wrong', data: { type: 'dirty', dirty: true } });
		expect(changed).not.toHaveBeenCalled();
		receive({ key: doc.key, data: { type: 'dirty', dirty: true } });
		expect(changed).toHaveBeenCalledOnce();
		const save = doc.perform('save');
		receive({ key: 'wrong', data: { id: 1, ok: true } });
		receive({ key: doc.key, data: { id: 2, ok: true } });
		receive({ key: doc.key, data: { id: 1, error: 'conflict' } });
		await expect(save).rejects.toThrow('conflict');
		mode.enabled = true;
		await expect(doc.perform('save')).rejects.toThrow('read-only');
		const revert = doc.perform('revert');
		doc.dispose();
		await expect(revert).rejects.toThrow('closed');
		expect(postMessage).toHaveBeenCalledTimes(2);
	});
});
