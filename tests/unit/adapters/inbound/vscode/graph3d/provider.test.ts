import { beforeEach, describe, expect, it, vi } from 'vitest';

type Uri = import('vscode').Uri;

const mocks = vi.hoisted(() => {
	const handlers = new Map<string, (uri?: Uri) => Promise<void>>();
	const panel: {
		title: string;
		webview: { html: string; cspSource: string; asWebviewUri: (u: unknown) => { toString(): string }; onDidReceiveMessage: (cb: (m: unknown) => void) => { dispose(): void }; postMessage: (m: unknown) => void };
		onDidDispose: (cb: () => void) => { dispose(): void };
		reveal: () => void;
	} = {
		title: '',
		webview: {
			html: '',
			cspSource: 'csp:',
			asWebviewUri: (u: unknown) => ({ toString: () => 'webview:' + String((u as { path?: string }).path ?? 'x') }),
			onDidReceiveMessage: () => ({ dispose: () => {} }),
			postMessage: () => {},
		},
		onDidDispose: () => ({ dispose: () => {} }),
		reveal: () => {},
	};
	return {
		registerCommand: vi.fn((cmd: string, handler: (uri?: Uri) => Promise<void>) => {
			handlers.set(cmd, handler);
			return { dispose: vi.fn() };
		}),
		handlers,
		showInformationMessage: vi.fn(),
		showWarningMessage: vi.fn(),
		showErrorMessage: vi.fn(),
		createWebviewPanel: vi.fn(() => panel),
		panel,
		openTextDocument: vi.fn(),
	};
});

vi.mock('vscode', () => ({
	commands: { registerCommand: mocks.registerCommand },
	window: {
		showInformationMessage: mocks.showInformationMessage,
		showWarningMessage: mocks.showWarningMessage,
		showErrorMessage: mocks.showErrorMessage,
		createWebviewPanel: mocks.createWebviewPanel,
		activeTextEditor: undefined,
		tabGroups: { activeTabGroup: { activeTab: undefined } },
	},
	workspace: {
		openTextDocument: mocks.openTextDocument,
	},
	Uri: {
		file: (p: string) => ({ fsPath: p, scheme: 'file', path: p.replace(/\\/g, '/'), toString: () => `file:///${p.replace(/\\/g, '/')}` }),
		joinPath: (...parts: Array<{ path?: string }>) => ({ path: parts.map(p => p.path ?? '').join('/'), toString: () => parts.map(p => p.path ?? '').join('/') }),
	},
	ViewColumn: { Active: 1, Beside: 2 },
	ExtensionContext: class {},
}));

import { registerGraph3d } from '../../../../../../src/adapters/inbound/vscode/graph3d/provider.js';
import type { NodeImageReader } from '../../../../../../src/application/graph3d/index.js';

function fakeUri(fsPath: string): Uri {
	return { fsPath, scheme: 'file', path: fsPath.replace(/\\/g, '/'), toString: () => fsPath } as unknown as Uri;
}

function fakeContext(): import('vscode').ExtensionContext {
	return { extensionUri: { path: '/ext' } } as unknown as import('vscode').ExtensionContext;
}

function fakeReader(): { reader: NodeImageReader; stat: ReturnType<typeof vi.fn> } {
	const stat = vi.fn();
	return {
		stat,
		reader: {
			baseDir: 'D:\\docs',
			pathOps: {
				sep: '\\',
				dirname: (p: string) => p.slice(0, Math.max(p.lastIndexOf('\\'), 0)),
				basename: (p: string) => p.slice(p.lastIndexOf('\\') + 1),
				extname: (p: string) => p.slice(p.lastIndexOf('.')),
				join: (...parts: string[]) => parts.join('\\'),
				resolve: (...parts: string[]) => parts.join('\\'),
				relative: () => '',
				normalize: (p: string) => p,
				isAbsolute: (p: string) => /^[A-Za-z]:[\\/]/.test(p),
			},
			stat: async () => undefined,
			read: async () => undefined,
		},
	};
}

describe('registerGraph3d（VS Code 入站）', () => {
	beforeEach(() => {
		mocks.showInformationMessage.mockReset();
		mocks.showWarningMessage.mockReset();
		mocks.showErrorMessage.mockReset();
		mocks.createWebviewPanel.mockClear();
		mocks.openTextDocument.mockReset();
		mocks.handlers.clear();
		mocks.panel.webview.html = '';
	});

	it('注册 `wispkit.graph3d.open` 命令并返回 disposable', () => {
		const disposable = registerGraph3d(fakeContext(), () => fakeReader().reader);
		expect(mocks.registerCommand).toHaveBeenCalledWith('wispkit.graph3d.open', expect.any(Function));
		expect(typeof disposable.dispose).toBe('function');
	});

	it('不支持的文件类型走读源失败提示，不打开面板', async () => {
		registerGraph3d(fakeContext(), () => fakeReader().reader);
		const handler = mocks.handlers.get('wispkit.graph3d.open');
		expect(handler).toBeDefined();
		await handler?.(fakeUri('D:\\docs\\readme.txt'));
		expect(mocks.showInformationMessage).toHaveBeenCalled();
		expect(mocks.createWebviewPanel).not.toHaveBeenCalled();
	});

	it('打开 Markdown 走用例：读源、解析、开面板', async () => {
		mocks.openTextDocument.mockResolvedValue({ getText: () => 'graph TD\nA-->B' });
		registerGraph3d(fakeContext(), () => fakeReader().reader);
		const handler = mocks.handlers.get('wispkit.graph3d.open');
		await handler?.(fakeUri('D:\\docs\\example.md'));
		expect(mocks.openTextDocument).toHaveBeenCalled();
		expect(mocks.createWebviewPanel).toHaveBeenCalled();
		expect(mocks.panel.webview.html).toContain('wispkit-3d-data');
	});
});
