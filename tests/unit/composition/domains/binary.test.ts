import { describe, expect, it, vi } from 'vitest';

vi.mock('vscode', () => {
	const disposable = { dispose: vi.fn() };
	return {
		window: { registerCustomEditorProvider: vi.fn(() => disposable) },
		EventEmitter: class {
			public readonly event = {};
		},
		Disposable: { from: vi.fn(() => disposable) },
		commands: {
			registerCommand: vi.fn(() => disposable),
			executeCommand: vi.fn(async () => undefined),
		},
		Uri: {
			file: (path: string) => ({ fsPath: path, path, scheme: 'file' }),
			joinPath: (...parts: unknown[]) => {
				void parts;
				return { toString: () => 'joined' };
			},
		},
		FileType: { Directory: 2, File: 1 },
		workspace: { fs: {}, workspaceFolders: undefined },
	};
});

import * as vscode from 'vscode';
import { buildBinaryDomain } from '../../../../src/composition/domains/binary.js';
import type { ShellLinkSettings } from '../../../../src/application/shell-link/index.js';

const SETTINGS: ShellLinkSettings = {
	openBehavior: 'system',
	folderTarget: 'subtree',
	allowEdit: true,
	executableOpenBehavior: 'system',
};

describe('composition/domains/binary：域工厂装配', () => {
	it('返回 registerEditor 与 registerCommands 两个装配入口', () => {
		const domain = buildBinaryDomain({ platform: 'win32', settings: SETTINGS });
		expect(typeof domain.registerEditor).toBe('function');
		expect(typeof domain.registerCommands).toBe('function');
	});

	it('registerEditor 用 vscode 登记 CustomEditorProvider', () => {
		const domain = buildBinaryDomain({ platform: 'win32', settings: SETTINGS });
		const disposable = domain.registerEditor({} as vscode.ExtensionContext, 'wispkit.shellLink', 'lnk');
		expect(vscode.window.registerCustomEditorProvider).toHaveBeenCalledOnce();
		expect(disposable).toBeTruthy();
	});

	it('registerCommands 登记六个入口命令', () => {
		const domain = buildBinaryDomain({ platform: 'win32', settings: SETTINGS });
		domain.registerCommands({} as vscode.ExtensionContext);
		expect(vscode.commands.registerCommand).toHaveBeenCalledTimes(6);
	});
});
