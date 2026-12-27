import { describe, expect, it } from 'vitest';
import { PowerShellShortcutWriter } from '../../../../../src/adapters/outbound/system/powershell-shortcut-writer.js';

describe('PowerShellShortcutWriter 出站适配器', () => {
	it('把 edits 转成 CreateShortcut 脚本并交给 runScript', async () => {
		const scripts: string[] = [];
		const writer = new PowerShellShortcutWriter(async (script) => {
			scripts.push(script);
		});
		await writer.rewrite('C:\\a\\b.lnk', { targetPath: 'C:\\c\\d.exe' });
		expect(scripts).toHaveLength(1);
		expect(scripts[0]).toContain("CreateShortcut('C:\\a\\b.lnk')");
		expect(scripts[0]).toContain("$shortcut.TargetPath = 'C:\\c\\d.exe'");
		expect(scripts[0]).not.toContain('Arguments');
		expect(scripts[0]).toContain('$shortcut.Save()');
	});

	it('只写回提供的字段', async () => {
		const scripts: string[] = [];
		const writer = new PowerShellShortcutWriter(async (script) => {
			scripts.push(script);
		});
		await writer.rewrite('C:\\a.lnk', { arguments: '--flag', description: '备注' });
		expect(scripts[0]).toContain("$shortcut.Arguments = '--flag'");
		expect(scripts[0]).toContain("$shortcut.Description = '备注'");
		expect(scripts[0]).not.toContain('TargetPath');
	});

	it('runScript 抛错原样传播', async () => {
		const writer = new PowerShellShortcutWriter(async () => {
			throw new Error('powershell boom');
		});
		await expect(writer.rewrite('C:\\a.lnk', { targetPath: 'C:\\t.exe' })).rejects.toThrow('powershell boom');
	});
});
