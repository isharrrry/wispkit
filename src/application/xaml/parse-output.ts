import type { XamlRenderResult } from './dto.js';

/**
 * 取 .NET 渲染器 **stdout 最后一行可解析的结果 JSON**。
 *
 * 渲染器可能先打印构建日志、NuGet 警告或 `dotnet` 的横幅，所以不能只看最后一行是不是 JSON，
 * 也不能只看第一行 —— 从末尾往前找第一个**带 `ok` 字段**的对象；无关的 JSON（如版本信息）
 * 会被跳过，避免误把日志当结果。
 *
 * 这是渲染器输出契约的纯解析（stdout → `XamlRenderResult`），供出站 .NET 渲染器与独立 Web
 * 宿主复用；不 import `vscode` / `node:*`。
 */
export function parseRendererOutput(stdout: string): XamlRenderResult {
	const lines = stdout.split(/\r?\n/);

	for (let index = lines.length - 1; index >= 0; index--) {
		const raw = lines[index];
		if (raw === undefined) {
			continue;
		}
		const line = raw.trim();
		if (!line.startsWith('{')) {
			continue;
		}

		let parsed: unknown;
		try {
			parsed = JSON.parse(line);
		} catch {
			continue;
		}

		const result = normalizeResult(parsed);
		if (result) {
			return result;
		}
	}

	return { ok: false, error: '渲染器没有输出可解析的结果 JSON（stdout 里找不到带 ok 字段的对象）' };
}

function normalizeResult(value: unknown): XamlRenderResult | undefined {
	if (!value || typeof value !== 'object' || Array.isArray(value)) {
		return undefined;
	}

	const record = value as Record<string, unknown>;
	if (typeof record.ok !== 'boolean') {
		// 不是结果 JSON（例如渲染器打印的版本信息），继续往前找
		return undefined;
	}

	if (!record.ok) {
		const error = typeof record.error === 'string' && record.error.trim()
			? record.error.trim()
			: '渲染失败，但渲染器没有给出原因';
		return {
			ok: false,
			error,
			errorType: typeof record.errorType === 'string' && record.errorType ? record.errorType : undefined,
		};
	}

	if (typeof record.png !== 'string' || !record.png) {
		return { ok: false, error: '渲染器报告成功，但没有给出 PNG 路径' };
	}

	return {
		ok: true,
		pngPath: record.png,
		width: typeof record.width === 'number' ? record.width : undefined,
		height: typeof record.height === 'number' ? record.height : undefined,
		root: typeof record.root === 'string' ? record.root : undefined,
		mode: typeof record.mode === 'string' ? record.mode : undefined,
	};
}
