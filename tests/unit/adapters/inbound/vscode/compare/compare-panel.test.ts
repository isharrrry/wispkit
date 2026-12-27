import { describe, expect, it } from 'vitest';
import { createPosixPathOps } from '../../../../../../src/application/shared/path-ops.js';
import { ComparePanelService } from '../../../../../../src/adapters/inbound/vscode/compare/compare-panel.js';
import type { ComparePanelHost } from '../../../../../../src/adapters/inbound/vscode/compare/compare-panel.js';
import type { SubtreeFileSystem, SubtreeFileStat } from '../../../../../../src/application/subtree/index.js';

const pathOps = createPosixPathOps();

function fakeFs(): SubtreeFileSystem {
	const copies: Array<{ source: string; destination: string; overwrite: boolean }> = [];
	return {
		readDirectory: async path => {
			if (path === '/left') {
				return [
					{ name: 'a.txt', isDirectory: false },
					{ name: 'sub', isDirectory: true },
				];
			}
			if (path === '/left/sub') {
				return [{ name: 'deep.md', isDirectory: false }];
			}
			return [];
		},
		stat: async path => {
			const stat: SubtreeFileStat = {
				size: 0,
				mtime: 1,
				ctime: 1,
				isDirectory: path === '/left' || path === '/left/sub' || path === '/right',
			};
			return path.includes('missing') ? undefined : stat;
		},
		isDirectory: async path => path === '/left' || path === '/left/sub' || path === '/right',
		workspaceFolderFor: async () => '/ws',
		copy: async (source, destination, overwrite) => void copies.push({ source, destination, overwrite }),
		delete: async () => undefined,
		rename: async () => undefined,
		createDirectory: async () => undefined,
		writeFile: async () => undefined,
	};
}

function makeHost(overrides: Partial<ComparePanelHost> = {}): { host: ComparePanelHost; messages: Record<string, unknown>[]; io: { commands: unknown[][]; diffs: string[][] } } {
	const messages: Record<string, unknown>[] = [];
	const commands: unknown[][] = [];
	const diffs: string[][] = [];
	const host: ComparePanelHost = {
		fs: fakeFs(),
		pathOps,
		platform: 'linux',
		home: '/home/tester',
		owner: 'tester',
		defaults: {
			left: { path: '/left', label: '左', kind: 'desktop' },
			right: { path: '/right', label: '右', kind: 'recent' },
		},
		columns: ['name', 'size', 'mtime'],
		source: undefined,
		workspaceFolderLikes: () => [],
		tempDirectory: '/tmp',
		env: {},
		postMessage: async message => void messages.push(message),
		getCommands: async () => ['copyFilePath'],
		executeCommand: async (command, ...args) => void commands.push([command, ...args]),
		diff: async (left, right, title) => void diffs.push([left, right, title]),
		fileUriToFsPath: uri => (uri.startsWith('file://') ? uri.slice('file://'.length) : undefined),
		showInputBox: async () => undefined,
		showQuickPick: async () => undefined,
		pickDirectory: async () => undefined,
		showWarning: async () => undefined,
		showInformation: () => undefined,
		createTerminal: () => ({ show: () => undefined }),
		openWithSystem: async () => undefined,
		launchSystemTerminal: async () => ({ ok: true }),
		writeClipboardText: async () => undefined,
		findExplorerDropTarget: async () => '',
		copyPathsToSystemClipboard: async () => false,
		dropTargetScriptPath: '/drop.ps1',
		isRemote: false,
		...overrides,
	};
	return { host, messages, io: { commands, diffs } };
}

describe('compare 入站：read / navigate / open / fileAction / diff / drop', () => {
	it('read：读一层目录并回传 level 消息', async () => {
		const { host, messages } = makeHost();
		const service = new ComparePanelService(host);
		await service.handleMessage({ type: 'wispkit.compare.read', pane: 'left', path: '/left', requestId: 'r1' });
		const level = messages.find(message => message.type === 'wispkit.compare.level')!;
		expect(level.requestId).toBe('r1');
		expect((level.rows as unknown[]).length).toBe(2);
	});

	it('read：路径在根之外回传空行与可见错误', async () => {
		const { host, messages } = makeHost();
		const service = new ComparePanelService(host);
		await service.handleMessage({ type: 'wispkit.compare.read', pane: 'left', path: '/outside', requestId: 'r2' });
		const level = messages.find(message => message.type === 'wispkit.compare.level')!;
		expect(level.rows).toEqual([]);
		expect(level.error).toMatch(/不在当前浏览范围内/);
	});

	it('navigate：目录路径回传 root 并重读，文件路径走 vscode.open', async () => {
		const { host, messages, io } = makeHost();
		const service = new ComparePanelService(host);
		await service.handleMessage({ type: 'wispkit.compare.navigate', pane: 'left', input: '/left/sub' });
		expect(messages.some(message => message.type === 'wispkit.compare.root' && message.root === '/left/sub')).toBe(true);

		await service.handleMessage({ type: 'wispkit.compare.navigate', pane: 'left', input: '/left/a.txt' });
		expect(io.commands.some(args => args[0] === 'vscode.open' && args[1] === '/left/a.txt')).toBe(true);
	});

	it('navigate：非法输入回传错误状态', async () => {
		const { host, messages } = makeHost();
		const service = new ComparePanelService(host);
		await service.handleMessage({ type: 'wispkit.compare.navigate', pane: 'left', input: '%NOPE%' });
		expect(messages.some(message => message.type === 'wispkit.compare.status' && String(message.message).includes('NOPE'))).toBe(true);
	});

	it('open：经 executeCommand 打开条目', async () => {
		const { host, io } = makeHost();
		const service = new ComparePanelService(host);
		await service.handleMessage({ type: 'wispkit.compare.open', pane: 'left', path: '/left/a.txt' });
		expect(io.commands[0]?.[0]).toBe('vscode.open');
	});

	it('fileAction：剪切后粘贴会复制到目标目录并回传移动状态', async () => {
		const { host, messages } = makeHost();
		const service = new ComparePanelService(host);
		await service.handleMessage({ type: 'wispkit.compare.fileAction', pane: 'left', action: 'wispkit.subtree.cut', paths: ['/left/a.txt'] });
		await service.handleMessage({ type: 'wispkit.compare.fileAction', pane: 'left', action: 'wispkit.subtree.paste', paths: ['/left/sub'] });
		expect(messages.some(message => message.type === 'wispkit.compare.status' && String(message.message).includes('已移动'))).toBe(true);
	});

	it('fileAction：compare 经 diff 端口呈现两个文件', async () => {
		const { host, io } = makeHost();
		const service = new ComparePanelService(host);
		await service.handleMessage({ type: 'wispkit.compare.fileAction', pane: 'left', action: 'wispkit.subtree.compare', paths: ['/left/a.txt', '/left/b.txt'] });
		expect(io.diffs).toHaveLength(1);
		expect(io.diffs[0]?.[0]).toBe('/left/a.txt');
		expect(io.diffs[0]?.[1]).toBe('/left/b.txt');
	});

	it('fileAction：未知操作回传错误状态', async () => {
		const { host, messages } = makeHost();
		const service = new ComparePanelService(host);
		await service.handleMessage({ type: 'wispkit.compare.fileAction', pane: 'left', action: 'wispkit.subtree.bogus', paths: [] });
		expect(messages.some(message => message.type === 'wispkit.compare.status' && String(message.message).includes('未知操作'))).toBe(true);
	});

	it('drop：默认复制到目标目录并回传 dropResult', async () => {
		const { host, messages } = makeHost();
		const service = new ComparePanelService(host);
		await service.handleMessage({
			type: 'wispkit.compare.drop',
			pane: 'right',
			targetDir: '/right',
			paths: ['/left/a.txt'],
			internalDrag: true,
			moveRequested: false,
		});
		const result = messages.find(message => message.type === 'wispkit.compare.dropResult')!;
		expect(result).toBeTruthy();
		expect(result.pane).toBe('right');
		expect((result.message as string)).toMatch(/已复制/);
	});

	it('drop：目标不在浏览范围内回传错误', async () => {
		const { host, messages } = makeHost();
		const service = new ComparePanelService(host);
		await service.handleMessage({ type: 'wispkit.compare.drop', pane: 'right', targetDir: '/outside', paths: ['/left/a.txt'] });
		expect(messages.some(message => message.type === 'wispkit.compare.status' && String(message.message).includes('拖放目标不在'))).toBe(true);
	});

	it('locations：回传候选分组', async () => {
		const { host, messages } = makeHost();
		const service = new ComparePanelService(host);
		await service.handleMessage({ type: 'wispkit.compare.locations' });
		const locations = messages.find(message => message.type === 'wispkit.compare.locations')!;
		expect(locations).toBeTruthy();
		expect((locations.groups as unknown[]).length).toBeGreaterThan(0);
	});
});
