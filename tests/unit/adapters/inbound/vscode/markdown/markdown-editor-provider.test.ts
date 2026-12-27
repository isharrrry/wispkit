import { describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => {
	class WorkspaceEdit {
		public replace(): void {
			// 测试桩：不真正改动文档
		}
	}
	class Range {
		public constructor(
			public readonly start: unknown,
			public readonly end: unknown,
		) {}
	}
	return {
		window: {
			registerCustomEditorProvider: vi.fn(() => ({ dispose: vi.fn() })),
			showInformationMessage: vi.fn(),
			showWarningMessage: vi.fn(),
		},
		workspace: {
			onDidChangeTextDocument: vi.fn(() => ({ dispose: vi.fn() })),
			onDidChangeConfiguration: vi.fn(() => ({ dispose: vi.fn() })),
			workspaceFolders: [] as unknown[],
			applyEdit: vi.fn(async () => true),
		},
		extensions: { all: [] as unknown[] },
		Uri: {
			joinPath: vi.fn(() => ({ toString: () => 'wv://joined' })),
			parse: vi.fn((value: unknown) => ({ toString: () => String(value) })),
			file: vi.fn((value: unknown) => ({ toString: () => `file://${String(value)}` })),
		},
		WorkspaceEdit,
		Range,
	};
});

vi.mock('vscode', () => mocks);

import { MarkdownEditorProvider } from '../../../../../../src/adapters/inbound/vscode/markdown/markdown-editor-provider.js';
import { RenderMarkdown } from '../../../../../../src/application/markdown/index.js';
import type { MarkdownRenderer, RenderResult } from '../../../../../../src/application/markdown/index.js';
import type { MediaActionResult, MediaRequest } from '../../../../../../src/adapters/inbound/vscode/markdown/media-actions.js';
import type * as vscode from 'vscode';

interface FakeWebview {
	readonly options: Record<string, unknown>;
	html: string;
	readonly cspSource: string;
	asWebviewUri(uri: unknown): { toString(): string };
	postMessage(message: unknown): void;
	onDidReceiveMessage(listener: (message: unknown) => void | Promise<void>): { dispose(): void };
}

function makeWebview(): FakeWebview & { readonly handler: (message: unknown) => void | Promise<void> } {
	let handler: (message: unknown) => void | Promise<void> = () => undefined;
	const webview: FakeWebview & { handler: (message: unknown) => void | Promise<void> } = {
		options: {},
		html: '',
		cspSource: 'csp-source',
		asWebviewUri: () => ({ toString: () => 'wv://resource' }),
		postMessage: () => undefined,
		onDidReceiveMessage: (listener) => {
			handler = listener;
			return { dispose: () => undefined };
		},
		handler: (message: unknown) => handler(message),
	};
	return webview;
}

interface FakeMemento {
	get: () => undefined;
	update: (key: unknown, value: unknown) => Promise<unknown>;
}

/**
 * 仅实现 MarkdownEditorProvider 实际用到的 ExtensionContext 成员。
 * 这是测试夹具边界：对象故意不完整，进入生产代码前断言为 vscode.ExtensionContext。
 */
function makeContext(globalState: FakeMemento = { get: () => undefined, update: async () => undefined }): vscode.ExtensionContext {
	return {
		globalState,
		extensionUri: { toString: () => 'file:///ext' },
		storageUri: { toString: () => 'file:///storage' },
		globalStorageUri: { toString: () => 'file:///global-storage' },
		subscriptions: { push: () => undefined },
	} as unknown as vscode.ExtensionContext;
}

/** 仅实现 resolveCustomTextEditor 实际用到的 WebviewPanel 成员。 */
function makePanel(webview: FakeWebview): vscode.WebviewPanel {
	return { webview, onDidDispose: () => ({ dispose: () => undefined }) } as unknown as vscode.WebviewPanel;
}

/** 仅实现 provider 读取文本与定位所需的 TextDocument 成员。 */
function makeDocument(): vscode.TextDocument {
	return {
		uri: { path: '/d:/ws/doc.md', scheme: 'file', toString: () => 'file:///d%3A/ws/doc.md' },
		getText: () => '# hi',
		positionAt: (offset: number) => ({ line: 0, character: offset }),
	} as unknown as vscode.TextDocument;
}

function makeDeps(): {
	renderMarkdown: RenderMarkdown;
	readViewConfig: () => { tocEnabled: boolean; tocDepth: number };
	readTypography: () => Record<string, never>;
	runMediaAction: (document: unknown, request: MediaRequest, context: unknown) => Promise<MediaActionResult>;
	renderer: { render: (text: string, input?: unknown) => Promise<RenderResult>; calls: { text: string; input?: unknown }[] };
} {
	const calls: { text: string; input?: unknown }[] = [];
	const renderer: MarkdownRenderer = {
		render: (text, input) => {
			calls.push({ text, input });
			return Promise.resolve({ html: `<rendered>${text}</rendered>` });
		},
	};
	return {
		renderMarkdown: new RenderMarkdown(renderer),
		readViewConfig: () => ({ tocEnabled: true, tocDepth: 6 }),
		readTypography: () => ({}),
		runMediaAction: async () => ({ ok: true, message: '已保存' }),
		renderer: { render: renderer.render, calls },
	};
}

describe('MarkdownEditorProvider 入站消息路径（fake panel/workspace/commands）', () => {
	it('resolve 时用注入的渲染用例构建页面', async () => {
		const webview = makeWebview();
		const document = makeDocument();
		const deps = makeDeps();
		const provider = new MarkdownEditorProvider(makeContext(), {
			renderMarkdown: deps.renderMarkdown,
			readViewConfig: deps.readViewConfig,
			readTypography: deps.readTypography,
			runMediaAction: deps.runMediaAction,
		});

		await provider.resolveCustomTextEditor(
			document,
			makePanel(webview),
			{} as vscode.CancellationToken,
		);

		expect(webview.html).toContain('<rendered># hi</rendered>');
		expect(webview.html).toContain('wispkit-shell');
		expect(deps.renderer.calls).toHaveLength(1);
		expect(deps.renderer.calls[0]).toMatchObject({ text: '# hi' });
	});

	it('wispkit.requestSource 回传当前文档文本', async () => {
		const webview = makeWebview();
		const document = makeDocument();
		const posted: unknown[] = [];
		webview.postMessage = (message: unknown) => { posted.push(message); };
		const deps = makeDeps();
		const provider = new MarkdownEditorProvider(makeContext(), {
			renderMarkdown: deps.renderMarkdown,
			readViewConfig: deps.readViewConfig,
			readTypography: deps.readTypography,
			runMediaAction: deps.runMediaAction,
		});

		await provider.resolveCustomTextEditor(document, makePanel(webview), {} as vscode.CancellationToken);
		await webview.handler({ type: 'wispkit.requestSource' });

		expect(posted).toContainEqual({ type: 'wispkit.source', text: '# hi' });
	});

	it('wispkit.render 回传渲染结果并带 requestId', async () => {
		const webview = makeWebview();
		const document = makeDocument();
		const posted: unknown[] = [];
		webview.postMessage = (message: unknown) => { posted.push(message); };
		const deps = makeDeps();
		const provider = new MarkdownEditorProvider(makeContext(), {
			renderMarkdown: deps.renderMarkdown,
			readViewConfig: deps.readViewConfig,
			readTypography: deps.readTypography,
			runMediaAction: deps.runMediaAction,
		});

		await provider.resolveCustomTextEditor(document, makePanel(webview), {} as vscode.CancellationToken);
		await webview.handler({ type: 'wispkit.render', text: '## x', requestId: 7 });

		expect(posted).toContainEqual({ type: 'wispkit.rendered', requestId: 7, html: '<rendered>## x</rendered>' });
	});

	it('wispkit.save 成功时回传 ok:true', async () => {
		const webview = makeWebview();
		const document = makeDocument();
		const posted: unknown[] = [];
		webview.postMessage = (message: unknown) => { posted.push(message); };
		const deps = makeDeps();
		const provider = new MarkdownEditorProvider(makeContext(), {
			renderMarkdown: deps.renderMarkdown,
			readViewConfig: deps.readViewConfig,
			readTypography: deps.readTypography,
			runMediaAction: deps.runMediaAction,
		});

		await provider.resolveCustomTextEditor(document, makePanel(webview), {} as vscode.CancellationToken);
		await webview.handler({ type: 'wispkit.save', text: 'new content', requestId: 3 });

		expect(mocks.workspace.applyEdit).toHaveBeenCalled();
		expect(posted).toContainEqual({ type: 'wispkit.saveResult', requestId: 3, ok: true });
	});

	it('wispkit.setTheme 落盘并广播', async () => {
		const webview = makeWebview();
		const document = makeDocument();
		const posted: unknown[] = [];
		webview.postMessage = (message: unknown) => { posted.push(message); };
		const deps = makeDeps();
		const updates: unknown[] = [];
		const provider = new MarkdownEditorProvider(makeContext({
			get: () => undefined,
			update: async (_key: unknown, value: unknown) => { updates.push(value); },
		}), {
			renderMarkdown: deps.renderMarkdown,
			readViewConfig: deps.readViewConfig,
			readTypography: deps.readTypography,
			runMediaAction: deps.runMediaAction,
		});

		await provider.resolveCustomTextEditor(document, makePanel(webview), {} as vscode.CancellationToken);
		await webview.handler({ type: 'wispkit.setTheme', mode: 'dark' });

		expect(updates).toContain('dark');
		expect(posted).toContainEqual({ type: 'wispkit.theme', mode: 'dark' });
	});

	it('wispkit.media 委派给注入的媒体动作并展示结果消息', async () => {
		const webview = makeWebview();
		const document = makeDocument();
		const deps = makeDeps();
		const runMediaAction = vi.fn(async () => ({ ok: true, message: '已保存到 /x.png' }));
		const provider = new MarkdownEditorProvider(makeContext(), {
			renderMarkdown: deps.renderMarkdown,
			readViewConfig: deps.readViewConfig,
			readTypography: deps.readTypography,
			runMediaAction,
		});

		await provider.resolveCustomTextEditor(document, makePanel(webview), {} as vscode.CancellationToken);
		await webview.handler({ type: 'wispkit.media', action: 'saveAs', kind: 'image', index: 0 });

		expect(runMediaAction).toHaveBeenCalledTimes(1);
		expect(mocks.window.showInformationMessage).toHaveBeenCalledWith('已保存到 /x.png');
	});
});
