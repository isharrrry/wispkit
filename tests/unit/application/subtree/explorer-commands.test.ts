import { describe, expect, it } from 'vitest';
import {
	BUILTIN_EXPLORER_COMMANDS,
	COMMAND_GROUP_ORDER,
	NATIVE_FILE_COMMANDS,
	SYSTEM_TERMINAL_COMMAND_ID,
	collectExplorerCommands,
	filterAvailableCommands,
	groupCommands,
	isCommandApplicable,
	withSystemTerminalChildren,
} from '../../../../src/application/subtree/index.js';

describe('subtree explorerCommands：分组与适用性', () => {
	it('分组顺序对齐资源管理器（打开类在前，删除在最后）', () => {
		expect(COMMAND_GROUP_ORDER).toEqual(['navigate', 'path', 'clipboard', 'edit', 'compare', 'extension', 'other']);
		const edit = NATIVE_FILE_COMMANDS.filter(c => c.group === 'edit').map(c => c.id);
		expect(edit[edit.length - 1]).toBe('wispkit.subtree.delete');
	});

	it('自研命令都是 native 且用 wispkit 前缀', () => {
		for (const command of NATIVE_FILE_COMMANDS) {
			expect(command.kind).toBe('native');
			expect(command.id.startsWith('wispkit.subtree.')).toBe(true);
		}
	});

	it('内置白名单里不存在的命令被剔除；扩展命令不受影响', () => {
		const first = BUILTIN_EXPLORER_COMMANDS[0]!;
		expect(filterAvailableCommands(BUILTIN_EXPLORER_COMMANDS, new Set([first.id])).map(c => c.id)).toEqual([first.id]);

		const commands = collectExplorerCommands([{ id: 'demo.ext', packageJson: { contributes: { menus: { 'explorer/context': [{ command: 'demo.x' }] } } } }]);
		expect(filterAvailableCommands(commands, new Set()).some(c => c.id === 'demo.x')).toBe(true);
	});

	it('分组：固定顺序输出，空组不留标题，扩展分组标题用显示名', () => {
		const groups = groupCommands([
			{ id: 'b', label: 'B', kind: 'builtin', source: 'builtin', group: 'clipboard', icon: 'cut', appliesTo: 'any' },
			{ id: 'a', label: 'A', kind: 'builtin', source: 'builtin', group: 'navigate', icon: 'reveal', appliesTo: 'any' },
		]);
		expect(groups.map(g => g.group)).toEqual(['navigate', 'clipboard']);

		const ext = collectExplorerCommands([{ id: 'one', packageJson: { displayName: 'Ext One', contributes: { menus: { 'explorer/context': [{ command: 'one.a' }] } } } }])
			.filter(c => c.kind === 'extension');
		expect(groupCommands(ext).map(g => g.label)).toEqual(['Ext One']);
	});

	it('置灰规则：folders 未选中可用（作用于根），rename 恰好一个', () => {
		const newFile = NATIVE_FILE_COMMANDS.find(c => c.id === 'wispkit.subtree.newFile')!;
		const rename = NATIVE_FILE_COMMANDS.find(c => c.id === 'wispkit.subtree.rename')!;
		expect(isCommandApplicable(newFile, { count: 0, directoryCount: 0, unknown: false })).toBe(true);
		expect(isCommandApplicable(newFile, { count: 1, directoryCount: 0, unknown: false })).toBe(false);
		expect(isCommandApplicable(rename, { count: 2, directoryCount: 2, unknown: false })).toBe(false);
		expect(isCommandApplicable(rename, { count: 1, directoryCount: 1, unknown: true })).toBe(false);
	});

	it('系统终端打开按平台挂子项；平台没有终端时整条消失', () => {
		const children = withSystemTerminalChildren(NATIVE_FILE_COMMANDS, [
			{ kind: 'windows-cmd', label: '命令提示符 (cmd)', description: '在当前文件夹打开系统 cmd 窗口' },
			{ kind: 'windows-powershell', label: 'PowerShell', description: '在当前文件夹打开 PowerShell 窗口' },
		]).find(c => c.id === SYSTEM_TERMINAL_COMMAND_ID)!;
		expect(children.children?.map(c => c.id)).toEqual(['windows-cmd', 'windows-powershell']);
		expect(withSystemTerminalChildren(NATIVE_FILE_COMMANDS, []).some(c => c.id === SYSTEM_TERMINAL_COMMAND_ID)).toBe(false);
	});
});
