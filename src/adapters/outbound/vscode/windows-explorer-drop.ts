import { execFile } from 'node:child_process';

/**
 * 「拖出到系统」的 Windows 宿主桥：定位光标下资源管理器窗口的当前目录，以及把文件列表
 * 放进系统剪贴板（CF_HDROP）。只在本机 Windows 上有效；失败一律尽力而为，不抛错。
 *
 * 原实现位于旧根 `src/subtreeProvider.ts`，这里搬到出站适配器供 compare / subtree 两个
 * 入站面板的组合根注入（入站不直接 import 出站，由 composition 装配）。
 */

function runPowerShell(args: readonly string[], timeout: number): Promise<{ ok: boolean; stdout: string }> {
	return new Promise(resolve => {
		execFile('powershell.exe', [...args], { timeout, windowsHide: true, maxBuffer: 1024 * 1024 }, (error, stdout) => {
			resolve({ ok: !error, stdout: String(stdout ?? '') });
		});
	});
}

/** 光标下的资源管理器窗口当前目录；不是资源管理器 / 拿不到目录时返回空串。 */
export async function findExplorerDropTarget(scriptPath: string): Promise<string> {
	try {
		const result = await runPowerShell(['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', scriptPath], 8000);
		if (!result.ok) {
			return '';
		}
		const line = result.stdout.trim().split(/\r?\n/).filter(Boolean).pop() ?? '{}';
		const parsed = JSON.parse(line) as { ok?: unknown; folder?: unknown };
		return parsed?.ok === true && typeof parsed.folder === 'string' ? parsed.folder : '';
	} catch {
		return '';
	}
}

/** 把文件列表放进 Windows 剪贴板（CF_HDROP），资源管理器里可直接 Ctrl+V。 */
export async function copyPathsToSystemClipboard(paths: readonly string[]): Promise<boolean> {
	const encoded = Buffer.from(JSON.stringify(paths), 'utf8').toString('base64');
	const script = [
		'Add-Type -AssemblyName System.Windows.Forms',
		`$json=[Text.Encoding]::UTF8.GetString([Convert]::FromBase64String('${encoded}'))`,
		'$items=ConvertFrom-Json $json',
		'$list=New-Object System.Collections.Specialized.StringCollection',
		'foreach($p in $items){[void]$list.Add([string]$p)}',
		'[System.Windows.Forms.Clipboard]::SetFileDropList($list)',
	].join('; ');
	// 剪贴板偶尔被其他进程占用（OpenClipboard failed），重试几次即可
	for (let attempt = 0; attempt < 3; attempt += 1) {
		const result = await runPowerShell(['-NoProfile', '-STA', '-ExecutionPolicy', 'Bypass', '-Command', script], 10000);
		if (result.ok) {
			return true;
		}
		await new Promise(resolve => setTimeout(resolve, 150));
	}
	return false;
}
