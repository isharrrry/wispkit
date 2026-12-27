import { describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
	executeCommand: vi.fn(async () => undefined),
	getCommands: vi.fn(async () => ['copyFilePath']),
	writeText: vi.fn(async () => undefined),
}));

vi.mock('vscode', () => ({
	commands: { executeCommand: mocks.executeCommand, getCommands: mocks.getCommands },
	env: { clipboard: { writeText: mocks.writeText } },
	Uri: { file: (path: string) => ({ fsPath: path, scheme: 'file' }) },
}));

import { VscodeCompareIo } from '../../../../../src/adapters/outbound/vscode/compare-vscode-io.js';

describe('outbound vscode compare-io', () => {
	it('diff 经 vscode.diff 呈现两个文件并带标题', async () => {
		const io = new VscodeCompareIo();
		await io.diff('/a.txt', '/b.txt', 'a ↔ b');
		expect(mocks.executeCommand).toHaveBeenCalledWith('vscode.diff', expect.anything(), expect.anything(), 'a ↔ b');
	});

	it('executeCommand 透传命令与参数', async () => {
		const io = new VscodeCompareIo();
		await io.executeCommand('vscode.open', '/a.txt');
		expect(mocks.executeCommand).toHaveBeenCalledWith('vscode.open', '/a.txt');
	});

	it('getCommands 返回内置命令列表', async () => {
		const io = new VscodeCompareIo();
		await expect(io.getCommands()).resolves.toEqual(['copyFilePath']);
	});

	it('writeClipboardText 写系统剪贴板', async () => {
		const io = new VscodeCompareIo();
		await io.writeClipboardText('/a.txt');
		expect(mocks.writeText).toHaveBeenCalledWith('/a.txt');
	});
});
