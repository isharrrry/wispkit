import { describe, expect, it, vi } from 'vitest';
import { createPosixPathOps } from '../../../../../../src/application/shared/path-ops.js';
import { SubtreePanelService } from '../../../../../../src/adapters/inbound/vscode/subtree/subtree-panel.js';
import type { SubtreePanelHost } from '../../../../../../src/adapters/inbound/vscode/subtree/subtree-panel.js';
import type { SubtreeFileSystem, SubtreeFileStat } from '../../../../../../src/application/subtree/index.js';

const pathOps = createPosixPathOps();

function fakeFs(): SubtreeFileSystem {
	const stat = (path: string): Promise<SubtreeFileStat | undefined> => Promise.resolve(
		path.includes('missing') ? undefined : { size: path.endsWith('sub') ? 0 : 10, mtime: 1, ctime: 1, isDirectory: path.endsWith('sub') },
	);
	const copies: Array<{ source: string; destination: string; overwrite: boolean }> = [];
	return {
		readDirectory: async path => (path === '/demo' ? [{ name: 'a.txt', isDirectory: false }, { name: 'sub', isDirectory: true }] : []),
		stat,
		isDirectory: async path => path.endsWith('sub'),
		workspaceFolderFor: async () => '/ws',
		copy: async (source, destination, overwrite) => void copies.push({ source, destination, overwrite }),
		delete: async () => undefined,
		rename: async () => undefined,
		createDirectory: async () => undefined,
		writeFile: async () => undefined,
	};
}

function makeHost(overrides: Partial<SubtreePanelHost> = {}): { host: SubtreePanelHost; messages: Record<string, unknown>[] } {
	const messages: Record<string, unknown>[] = [];
	const host: SubtreePanelHost = {
		fs: fakeFs(),
		pathOps,
		platform: 'linux',
		rootPath: '/demo',
		rootName: 'demo',
		owner: 'tester',
		columns: ['name', 'size'],
		tools: [{ label: 'copy', command: 'cp', args: ['${file}'], shell: 'silent' }],
		fileIcons: { extractFileIcons: async () => new Map() },
		postMessage: async message => void messages.push(message),
		getCommands: async () => ['copyFilePath'],
		executeCommand: async () => undefined,
		showInputBox: async () => undefined,
		showQuickPick: async () => undefined,
		pickDirectory: async () => undefined,
		showWarning: () => undefined,
		showInformation: () => undefined,
		createTerminal: () => ({ show: () => undefined, sendText: () => undefined }),
		activeTerminal: () => undefined,
		openWithSystem: async () => undefined,
		launchSystemTerminal: async () => ({ ok: true }),
		writeClipboardText: async () => undefined,
		findExplorerDropTarget: async () => '',
		copyPathsToSystemClipboard: async () => false,
		dropTargetScriptPath: '/drop-target.ps1',
		isRemote: false,
		runToolSilent: async () => ({ ok: true, stdout: '', stderr: '' }),
		runToolExternal: () => undefined,
		...overrides,
	};
	return { host, messages };
}

describe('subtree 入站：read / sort / command / tool / fileAction', () => {
	it('read：读一层目录并回传 level 消息', async () => {
		const { host, messages } = makeHost();
		const service = new SubtreePanelService(host);
		await service.handleMessage({ type: 'wispkit.subtree.read', path: '/demo', requestId: 'r1' });
		const level = messages.find(m => m.type === 'wispkit.subtree.level')!;
		expect(level.requestId).toBe('r1');
		expect((level.rows as unknown[]).length).toBe(2);
	});

	it('read：路径在根之外时回传空行与可见错误', async () => {
		const { host, messages } = makeHost();
		const service = new SubtreePanelService(host);
		await service.handleMessage({ type: 'wispkit.subtree.read', path: '/other', requestId: 'r2' });
		const level = messages.find(m => m.type === 'wispkit.subtree.level')!;
		expect(level.rows).toEqual([]);
		expect(level.error).toMatch(/不在当前子树范围内/);
	});

	it('sort：非法列回传错误状态', async () => {
		const { host, messages } = makeHost();
		const service = new SubtreePanelService(host);
		await service.handleMessage({ type: 'wispkit.subtree.sort', key: 'bogus', direction: 'asc', paths: [] });
		expect(messages.find(m => m.type === 'wispkit.subtree.status')?.message).toMatch(/排序请求无效/);
	});

	it('command：命令不可用回传错误', async () => {
		const { host, messages } = makeHost();
		const service = new SubtreePanelService(host);
		await service.handleMessage({ type: 'wispkit.subtree.command', command: 'nope', paths: ['/demo/a.txt'] });
		expect(messages.find(m => m.type === 'wispkit.subtree.status')?.message).toMatch(/不可用/);
	});

	it('tool：目标条目不存在回传错误（PlanToolInvocations 抛 SubtreeError）', async () => {
		const { host, messages } = makeHost();
		const service = new SubtreePanelService(host);
		await service.handleMessage({ type: 'wispkit.subtree.tool', index: 0, paths: ['/demo/missing.txt'] });
		expect(messages.find(m => m.type === 'wispkit.subtree.status')?.message).toMatch(/找不到条目/);
	});

	it('fileAction：剪切后粘贴会复制到目标目录', async () => {
		const { host, messages } = makeHost();
		const service = new SubtreePanelService(host);
		await service.handleMessage({ type: 'wispkit.subtree.fileAction', action: 'wispkit.subtree.cut', paths: ['/demo/a.txt'] });
		await service.handleMessage({ type: 'wispkit.subtree.fileAction', action: 'wispkit.subtree.paste', paths: ['/demo/sub'] });
		expect(messages.some(m => m.type === 'wispkit.subtree.status' && String(m.message).includes('已移动'))).toBe(true);
	});

	it('open：经 executeCommand 打开条目', async () => {
		const opened: unknown[][] = [];
		const { host } = makeHost({ executeCommand: async (command, ...args) => void opened.push([command, ...args]) });
		const service = new SubtreePanelService(host);
		await service.handleMessage({ type: 'wispkit.subtree.open', path: '/demo/a.txt' });
		expect(opened[0]?.[0]).toBe('vscode.open');
	});

	it('convert：文件与文件夹都走转换工作台，不允许跨出子树', async () => {
		const executeCommand = vi.fn(async () => undefined);
		const { host } = makeHost({ executeCommand });
		const service = new SubtreePanelService(host);
		for (const path of ['/demo/doc.md', '/demo/sub', '/outside/book.yaml', '/demo/../outside/docx']) {
			await service.handleMessage({ type: 'wispkit.subtree.open', path, view: 'convert' });
		}
		expect(executeCommand.mock.calls).toEqual([['wispkit.convert', '/demo/doc.md'], ['wispkit.convert', '/demo/sub']]);
	});

	it('tool silent：以 command/args/cwd 调用 runToolSilent 并回传首行完成状态', async () => {
		const silent = vi.fn(async () => ({ ok: true, stdout: 'done\nsecond', stderr: '' }));
		const { host, messages } = makeHost({ runToolSilent: silent });
		const service = new SubtreePanelService(host);
		await service.handleMessage({ type: 'wispkit.subtree.tool', index: 0, paths: ['/demo/a.txt'] });
		expect(silent).toHaveBeenCalledWith('cp', ['/demo/a.txt'], '/demo');
		expect(messages.some(m => m.type === 'wispkit.subtree.status' && String(m.message).includes('done'))).toBe(true);
	});

	it('tool silent：失败回传错误状态并弹 warning', async () => {
		const silent = vi.fn(async () => ({ ok: false, stdout: '', stderr: 'boom\nmore', message: 'exit 1' }));
		const warnings: string[] = [];
		const { host, messages } = makeHost({
			runToolSilent: silent,
			showWarning: message => void warnings.push(message),
		});
		const service = new SubtreePanelService(host);
		await service.handleMessage({ type: 'wispkit.subtree.tool', index: 0, paths: ['/demo/a.txt'] });
		expect(messages.some(m => m.type === 'wispkit.subtree.status' && String(m.message).includes('boom'))).toBe(true);
		expect(warnings.some(w => w.includes('boom'))).toBe(true);
	});

	it('tool external：以 formatCommandLine 启动 detached 系统终端', async () => {
		const external = vi.fn();
		const { host, messages } = makeHost({
			tools: [{ label: 'open', command: 'code', args: ['${file}'], shell: 'external' }],
			runToolExternal: external,
		});
		const service = new SubtreePanelService(host);
		await service.handleMessage({ type: 'wispkit.subtree.tool', index: 0, paths: ['/demo/a.txt'] });
		expect(external).toHaveBeenCalledWith('code /demo/a.txt', '/demo');
		expect(messages.some(m => m.type === 'wispkit.subtree.status' && String(m.message).includes('系统终端'))).toBe(true);
	});
});
