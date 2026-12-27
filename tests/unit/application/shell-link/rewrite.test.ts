import { describe, expect, it } from 'vitest';
import {
	buildShortcutRewriteScript,
	diffShortcutEdits,
	hasShortcutEdits,
	psLiteral,
} from '../../../../src/application/shell-link/index.js';

describe('application/shell-link：rewrite', () => {
	it('psLiteral 用单引号，内部单引号双写', () => {
		expect(psLiteral('C:\\a')).toBe("'C:\\a'");
		expect(psLiteral("C:\\it's")).toBe("'C:\\it''s'");
	});

	it('buildShortcutRewriteScript 只写回提供的字段', () => {
		const script = buildShortcutRewriteScript('C:\\a\\b.lnk', { targetPath: 'C:\\c\\d.exe' });
		expect(script).toContain("CreateShortcut('C:\\a\\b.lnk')");
		expect(script).toContain("$shortcut.TargetPath = 'C:\\c\\d.exe'");
		expect(script).not.toContain('Arguments');
		expect(script).toContain('$shortcut.Save()');
	});

	it('buildShortcutRewriteScript 先设 ErrorActionPreference 且四个字段都写', () => {
		const script = buildShortcutRewriteScript('C:\\a.lnk', {
			targetPath: 'C:\\t.exe',
			arguments: '--flag',
			workingDirectory: 'C:\\t',
			description: '备注',
		});
		expect(script.startsWith("$ErrorActionPreference = 'Stop'")).toBe(true);
		for (const needle of ['TargetPath', 'Arguments', 'WorkingDirectory', 'Description']) {
			expect(script).toContain(needle);
		}
	});

	it('hasShortcutEdits：空对象不算改动', () => {
		expect(hasShortcutEdits({})).toBe(false);
		expect(hasShortcutEdits({ arguments: '' })).toBe(true);
	});

	it('diffShortcutEdits 只返回变了的字段', () => {
		const current = { targetPath: 'C:\\a.exe', arguments: '--old', workingDirectory: 'C:\\work', description: '旧备注' };
		expect(diffShortcutEdits({ ...current }, current)).toEqual({});
		expect(diffShortcutEdits({ ...current, arguments: '--new' }, current)).toEqual({ arguments: '--new' });
		expect(diffShortcutEdits({ targetPath: '', arguments: '', workingDirectory: '', description: '' }, {})).toEqual({});
		expect(diffShortcutEdits({ ...current, description: '' }, current)).toEqual({ description: '' });
	});
});
