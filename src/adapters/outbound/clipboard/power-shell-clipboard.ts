import { encodeUtf16LeBase64 } from '../../../application/shared/bytes.js';
import { ClipboardError } from '../../../application/standalone/index.js';
import type { Clipboard, ProcessRunner } from '../../../application/standalone/index.js';

/**
 * Windows 剪贴板写入：`Set-Clipboard`。非 Windows 平台抛 `ClipboardError`，
 * 由调用方降级到"复制失败"提示；核心不直接依赖 PowerShell。
 */
export class PowerShellClipboard implements Clipboard {
	public constructor(private readonly processRunner: ProcessRunner, private readonly platform: NodeJS.Platform) {}

	public async writeText(text: string): Promise<void> {
		if (this.platform !== 'win32') {
			throw new ClipboardError('当前平台不支持写剪贴板');
		}
		const script = `Set-Clipboard -Value ([Text.Encoding]::UTF8.GetString([Convert]::FromBase64String('${encodeUtf16LeBase64(
			text,
		)}')))`;
		const result = await this.processRunner.exec(
			'powershell.exe',
			['-NoProfile', '-NonInteractive', '-EncodedCommand', encodeUtf16LeBase64(script)],
			{ timeoutMs: 10_000 },
		);
		if (!result.ok) {
			throw new ClipboardError(result.error ?? result.stderr.trim() ?? '写剪贴板失败');
		}
	}
}
