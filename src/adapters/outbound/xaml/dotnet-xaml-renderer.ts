import { execFile } from 'node:child_process';
import { parseRendererOutput } from '../../../application/xaml/index.js';
import type { XamlRenderer, XamlRenderRequest, XamlRenderResult } from '../../../application/xaml/index.js';

export { parseRendererOutput };

/**
 * 调用外部 .NET 渲染器，把 `.xaml` 渲染成 PNG。
 *
 * 渲染器是**独立进程**（不在扩展里跑 CLR），契约冻结为：
 *   <renderer> render <in.xaml> <out.png> [--assembly <dll>]... [--width N] [--height N] [--class <T>] [--json]
 * stdout 的**最后一行**是单行 JSON 结果。可执行文件路径由调用方传入，这里不写死。
 *
 * 这一层只做"启动 + 解析"，不假设渲染器内部怎么实现 —— 这样渲染器换语言/换实现都不影响扩展。
 * 关键约定：**任何失败都返回 `{ok:false}`，绝不抛异常** —— 上层要把它渲染成错误面板。
 */

/** 要起 CLR、加载程序集、构建并渲染 WPF 视觉树，给足时间。 */
const TIMEOUT_MS = 60_000;
const MAX_BUFFER = 4 * 1024 * 1024;

/** 渲染器子进程失败的归一化错误。 */
export interface XamlExecError {
	readonly message: string;
	readonly code?: number | string | null;
	readonly killed?: boolean;
	readonly signal?: NodeJS.Signals | null;
}

/** 一次子进程执行的结果：失败不抛异常，统一放进 `error` 字段。 */
export interface XamlExecOutcome {
	readonly error: XamlExecError | null;
	readonly stdout: string;
	readonly stderr: string;
}

/** 可注入的子进程执行端口：默认走真实 `execFile`，测试可注入 fake。 */
export type XamlProcessRunner = (executable: string, args: readonly string[]) => Promise<XamlExecOutcome>;

const defaultRunner: XamlProcessRunner = (executable, args) => new Promise<XamlExecOutcome>(resolve => {
	execFile(
		executable,
		[...args],
		{ timeout: TIMEOUT_MS, maxBuffer: MAX_BUFFER, windowsHide: true },
		(error, stdout, stderr) => {
			resolve({
				error: error ? {
					message: error.message,
					code: error.code,
					killed: error.killed,
					signal: error.signal,
				} : null,
				stdout,
				stderr,
			});
		},
	);
});

function describeProcessFailure(error: XamlExecError, executable: string): string {
	if (error.killed || error.signal) {
		return `渲染超时（超过 ${TIMEOUT_MS / 1000} 秒）或进程被终止（signal=${error.signal ?? '未知'}）`;
	}
	if (error.code === 'ENOENT') {
		return `找不到渲染器可执行文件：${executable}`;
	}
	if (typeof error.code === 'number') {
		return `渲染器退出码 ${error.code}`;
	}
	return `启动渲染器失败：${error.message}`;
}

function firstNonEmptyLine(text: string): string | undefined {
	return text.split(/\r?\n/).map(line => line.trim()).find(line => line.length > 0);
}

/** 实现 `XamlRenderer` 端口的 .NET 出站适配器。 */
export class DotnetXamlRenderer implements XamlRenderer {
	private readonly run: XamlProcessRunner;

	public constructor(private readonly executable: string, run: XamlProcessRunner = defaultRunner) {
		this.run = run;
	}

	public render(request: XamlRenderRequest): Promise<XamlRenderResult> {
		const args = ['render', request.xamlPath, request.pngPath, '--json'];
		for (const assembly of request.extraAssemblies) {
			args.push('--assembly', assembly);
		}

		return this.run(this.executable, args).then(outcome => {
			const parsed = parseRendererOutput(outcome.stdout);

			// 进程正常退出：渲染器自己给的结果就是最终结论（成功或它自报的失败）
			if (!outcome.error) {
				return parsed;
			}

			const reasons = [
				describeProcessFailure(outcome.error, this.executable),
				firstNonEmptyLine(outcome.stderr),
				parsed.error,
			].filter((part): part is string => Boolean(part));

			return {
				ok: false,
				error: reasons.join(' | '),
				errorType: parsed.errorType,
			};
		});
	}
}
