import * as assert from 'assert';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { planSystemOpen, psQuote, runSystemOpen, windowsStartProcessCommand, type SystemOpenPlan } from '../../../../src/adapters/outbound/system/shell-link-open.js';

/** 等子进程留下痕迹：`runSystemOpen` 只保证启动，不保证目标跑完。 */
async function waitForFile(target: string, timeoutMs = 5000): Promise<boolean> {
	const deadline = Date.now() + timeoutMs;
	while (Date.now() < deadline) {
		if (fs.existsSync(target)) {
			return true;
		}
		await new Promise(resolve => setTimeout(resolve, 50));
	}
	return fs.existsSync(target);
}

describe('shellLink/open', () => {
	it('PowerShell 单引号里的单引号双写转义', () => {
		assert.strictEqual(psQuote("C:\\it's\\a.txt"), "C:\\it''s\\a.txt");
	});

	it('给了工作目录才拼 -WorkingDirectory', () => {
		assert.strictEqual(
			windowsStartProcessCommand('C:\\a\\b.exe', 'C:\\a'),
			"Start-Process -FilePath 'C:\\a\\b.exe' -WorkingDirectory 'C:\\a'",
		);
		assert.strictEqual(
			windowsStartProcessCommand('C:\\a\\b.lnk', undefined),
			"Start-Process -FilePath 'C:\\a\\b.lnk'",
		);
	});

	describe('Windows', () => {
		it('.exe 显式钉住工作目录为文件所在目录', () => {
			const plan = planSystemOpen('C:\\tools\\app.exe', 'win32', { workingDirectory: 'C:\\tools' });
			assert.strictEqual(plan.command, 'powershell.exe');
			assert.deepStrictEqual(plan.args.slice(0, 3), ['-NoProfile', '-NonInteractive', '-Command']);
			assert.match(plan.args[3]!, /-WorkingDirectory 'C:\\tools'$/);
			assert.strictEqual(plan.overridesWorkingDirectory, true);
			assert.strictEqual(plan.cwd, 'C:\\tools');
		});

		it('.lnk 不覆盖工作目录，交给快捷方式自己记录的值', () => {
			const plan = planSystemOpen('D:\\links\\note.lnk', 'win32');
			assert.doesNotMatch(plan.args[3]!, /WorkingDirectory/);
			assert.strictEqual(plan.overridesWorkingDirectory, false);
		});
	});

	describe('其它平台', () => {
		it('macOS 用 open', () => {
			const plan = planSystemOpen('/tmp/a.txt', 'darwin');
			assert.strictEqual(plan.command, 'open');
			assert.deepStrictEqual(plan.args, ['/tmp/a.txt']);
			assert.strictEqual(plan.cwd, '/tmp');
		});

		it('Linux 用 xdg-open', () => {
			const plan = planSystemOpen('/tmp/a.txt', 'linux');
			assert.strictEqual(plan.command, 'xdg-open');
		});

		it('工作目录参数仍然体现在 cwd 上', () => {
			const plan = planSystemOpen('/tmp/dir/a.txt', 'linux', { workingDirectory: '/tmp/dir' });
			assert.strictEqual(plan.cwd, '/tmp/dir');
			assert.strictEqual(plan.overridesWorkingDirectory, true);
		});
	});

	describe('runSystemOpen', () => {
		it('真的把目标命令跑起来并留下痕迹', async () => {
			const marker = path.join(os.tmpdir(), `wispkit-open-${process.pid}-${Date.now()}.txt`);
			const plan: SystemOpenPlan = {
				command: process.execPath,
				args: ['-e', `require('node:fs').writeFileSync(${JSON.stringify(marker)}, 'ok')`],
				cwd: os.tmpdir(),
				overridesWorkingDirectory: false,
			};
			try {
				await runSystemOpen(plan);
				assert.strictEqual(await waitForFile(marker), true, '子进程应当真的执行了目标命令');
			} finally {
				fs.rmSync(marker, { force: true });
			}
		});

		it('不用 detached 启动：Windows 上 detached 会让 Start-Process 静默失败', () => {
			const source = fs.readFileSync(path.join(import.meta.dirname, '..', '..', '..', '..', 'src', 'adapters', 'outbound', 'system', 'shell-link-open.ts'), 'utf8');
			const start = source.indexOf('export async function runSystemOpen');
			assert.ok(start >= 0, '找不到 runSystemOpen');
			const body = source.slice(start, source.indexOf('resolve()', start) + 1);
			assert.doesNotMatch(body, /detached\s*:/, 'runSystemOpen 不允许 detach 子进程');
			assert.match(body, /unref\(\)/, '仍然要让子进程不阻塞宿主退出');
		});
	});
});
