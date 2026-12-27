import { execFile } from 'node:child_process';
import type { ProcessOptions, ProcessResult, ProcessRunner } from '../../../application/standalone/index.js';

const DEFAULT_TIMEOUT_MS = 30_000;
const DEFAULT_MAX_BUFFER = 4 * 1024 * 1024;

/**
 * `ProcessRunner` 端口的 Node 实现。参数化 `execFile`，禁止 shell 字符串拼接；
 * 超时与输出上限由 `ProcessOptions` 控制。
 */
export class NodeProcessRunner implements ProcessRunner {
	public exec(command: string, args: readonly string[], options: ProcessOptions = {}): Promise<ProcessResult> {
		return new Promise<ProcessResult>(resolve => {
			execFile(
				command,
				[...args],
				{
					timeout: options.timeoutMs ?? DEFAULT_TIMEOUT_MS,
					maxBuffer: options.maxBuffer ?? DEFAULT_MAX_BUFFER,
					windowsHide: options.windowsHide ?? true,
				},
				(error, stdout, stderr) => {
					if (error) {
						resolve({
							ok: false,
							code: typeof error.code === 'number' ? error.code : null,
							stdout: String(stdout ?? ''),
							stderr: String(stderr ?? ''),
							error: error.message,
						});
						return;
					}
					resolve({ ok: true, code: 0, stdout: String(stdout ?? ''), stderr: String(stderr ?? '') });
				},
			);
		});
	}
}
