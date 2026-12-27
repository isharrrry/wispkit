import { spawn } from 'node:child_process';
import { buildShortcutRewriteScript, type ShortcutEdits, type ShortcutWriter } from '../../../application/shell-link/index.js';
import { t } from '../../../application/shared/i18n/index.js';

/** 跑一段 PowerShell 脚本；任何非零退出码都收敛成带 stderr 摘要的 Error。 */
export function runPowerShell(script: string): Promise<void> {
	return new Promise<void>((resolve, reject) => {
		const child = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', script], { windowsHide: true });
		let stderr = '';
		child.stderr.on('data', chunk => {
			stderr += String(chunk);
		});
		child.once('error', reject);
		child.once('close', code => {
			if (code === 0) {
				resolve();
				return;
			}
			reject(new Error(stderr.trim() || t('powershell 退出码 {code}', { code })));
		});
	});
}

/**
 * 用 PowerShell + `WScript.Shell` 的 `CreateShortcut` 写回 `.lnk`。
 *
 * 只覆盖 `ShortcutEdits` 里出现过的字段，其余内容原样保留；错误消息与旧实现一致。
 */
export class PowerShellShortcutWriter implements ShortcutWriter {
	public constructor(private readonly runScript: (script: string) => Promise<void> = runPowerShell) {}

	public async rewrite(shortcutPath: string, edits: ShortcutEdits): Promise<void> {
		await this.runScript(buildShortcutRewriteScript(shortcutPath, edits));
	}
}
