import { describe, expect, it } from 'vitest';
import {
	NodeSystemOpener,
	planSystemOpen,
	psQuote,
	windowsStartProcessCommand,
	type SystemOpenPlan,
} from '../../../../../src/adapters/outbound/system/shell-link-open.js';

describe('shell-link-open 出站适配器', () => {
	it('psQuote 把单引号双写', () => {
		expect(psQuote("C:\\it's\\a.txt")).toBe("C:\\it''s\\a.txt");
	});

	it('windowsStartProcessCommand 只有给了工作目录才拼 -WorkingDirectory', () => {
		expect(windowsStartProcessCommand('C:\\a\\b.exe', 'C:\\a')).toBe("Start-Process -FilePath 'C:\\a\\b.exe' -WorkingDirectory 'C:\\a'");
		expect(windowsStartProcessCommand('C:\\a\\b.lnk', undefined)).toBe("Start-Process -FilePath 'C:\\a\\b.lnk'");
	});

	it('planSystemOpen：Windows 走 powershell + Start-Process', () => {
		const plan = planSystemOpen('C:\\tools\\app.exe', 'win32', { workingDirectory: 'C:\\tools' });
		expect(plan.command).toBe('powershell.exe');
		expect(plan.args.slice(0, 3)).toEqual(['-NoProfile', '-NonInteractive', '-Command']);
		expect(plan.args[3]).toContain('-WorkingDirectory \'C:\\tools\'');
		expect(plan.overridesWorkingDirectory).toBe(true);
		expect(plan.cwd).toBe('C:\\tools');
	});

	it('planSystemOpen：.lnk 不覆盖工作目录', () => {
		const plan = planSystemOpen('D:\\links\\note.lnk', 'win32');
		expect(plan.args[3]).not.toContain('WorkingDirectory');
		expect(plan.overridesWorkingDirectory).toBe(false);
	});

	it('planSystemOpen：macOS 用 open、Linux 用 xdg-open', () => {
		expect(planSystemOpen('/tmp/a.txt', 'darwin').command).toBe('open');
		expect(planSystemOpen('/tmp/a.txt', 'linux').command).toBe('xdg-open');
	});

	it('planSystemOpen：工作目录参数体现在 cwd 上', () => {
		const plan = planSystemOpen('/tmp/dir/a.txt', 'linux', { workingDirectory: '/tmp/dir' });
		expect(plan.cwd).toBe('/tmp/dir');
		expect(plan.overridesWorkingDirectory).toBe(true);
	});

	it('NodeSystemOpener 按注入平台生成计划并交给 run（.lnk 不带工作目录）', async () => {
		const plans: SystemOpenPlan[] = [];
		const opener = new NodeSystemOpener('win32', async (plan) => {
			plans.push(plan);
		});
		await opener.openWithSystem('C:\\a\\b.lnk');
		expect(plans).toHaveLength(1);
		expect(plans[0]!.command).toBe('powershell.exe');
		expect(plans[0]!.args[3]).toBe("Start-Process -FilePath 'C:\\a\\b.lnk'");
	});

	it('NodeSystemOpener 对 .exe 钉住工作目录', async () => {
		const plans: SystemOpenPlan[] = [];
		const opener = new NodeSystemOpener('win32', async (plan) => {
			plans.push(plan);
		});
		await opener.openWithSystem('C:\\a\\b.exe', { workingDirectory: 'C:\\a' });
		expect(plans[0]!.args[3]).toContain('-WorkingDirectory \'C:\\a\'');
		expect(plans[0]!.overridesWorkingDirectory).toBe(true);
	});
});
