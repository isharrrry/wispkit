import { randomBytes } from 'node:crypto';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseRendererOutput, type XamlRenderer, type XamlRenderResult } from '../../../../application/xaml/index.js';
import { resolveAllowedPath } from '../middleware/path-guard.js';
import { prefixed, type HttpContext } from '../types.js';
import { ensureSafeDirectory, ensureSafeTargetFile } from './safe-dir.js';

function moduleDir(): string {
	try {
		return path.dirname(fileURLToPath(import.meta.url));
	} catch {
		return '';
	}
}

/** 查找 .NET XAML 渲染器：环境变量优先；其后是宿主目录旁（DSH 插件自带 xaml-render/）与 cwd 相对的仓库位置。 */
export function findXamlRenderer(): string | undefined {
	const fromEnv = process.env.WISPKIT_XAML_RENDERER;
	if (typeof fromEnv === 'string' && fromEnv.trim() !== '' && fs.existsSync(fromEnv.trim())) {
		return fromEnv.trim();
	}
	const here = moduleDir();
	const candidates = [
		...(here ? [
			path.resolve(here, '..', 'xaml-render', 'XamlRender.exe'),
			path.resolve(here, '..', 'tools', 'xaml-render', 'bin', 'Release', 'net10.0-windows', 'XamlRender.exe'),
			path.resolve(here, '..', '..', 'tools', 'xaml-render', 'bin', 'Release', 'net10.0-windows', 'XamlRender.exe'),
		] : []),
		path.join(process.cwd(), 'tools', 'xaml-render', 'bin', 'Release', 'net10.0-windows', 'XamlRender.exe'),
		path.join('tools', 'xaml-render', 'bin', 'Release', 'net10.0-windows', 'XamlRender.exe'),
	];
	for (const candidate of candidates) {
		if (fs.existsSync(candidate)) {
			return candidate;
		}
	}
	return undefined;
}

/** 经 ProcessRunner 端口启动 .NET 渲染器并解析 stdout 结果。 */
export function runXamlRenderer(ctx: HttpContext, executable: string, xamlPath: string, pngPath: string): Promise<XamlRenderResult> {
	const renderer: XamlRenderer = {
		async render(request) {
			const args = ['render', request.xamlPath, request.pngPath, '--json'];
			for (const assembly of request.extraAssemblies) {
				args.push('--assembly', assembly);
			}
			const outcome = await ctx.runtime.processRunner.exec(executable, args, { timeoutMs: 60_000 });
			const parsed = parseRendererOutput(outcome.stdout);
			if (outcome.ok) {
				return parsed;
			}
			const stderrLine = outcome.stderr.split(/\r?\n/).map(line => line.trim()).find(line => line.length > 0);
			const reasons = [outcome.error, stderrLine, parsed.error].filter((part): part is string => Boolean(part));
			return { ok: false, error: reasons.join(' | '), errorType: parsed.errorType };
		},
	};
	return renderer.render({ xamlPath, pngPath, extraAssemblies: [] });
}

export interface XamlRenderOutcome {
	readonly result: XamlRenderResult;
	readonly ok: boolean;
	readonly imageSrc?: string;
	readonly root?: string;
	readonly width?: number;
	readonly height?: number;
	readonly mode?: string;
}

export interface RenderXamlOptions {
	/** 源文件路径（用于放临时目录与决定 .xaml / .xaml.cs 语言无关；文本内容由 code 提供）。 */
	readonly filePath: string;
	readonly code: string;
}

/** 把给定 XAML 文本渲染成 PNG（放在 realRoot 的 .wispkit/xaml-render 下并返回可访问 URL）。 */
export async function renderXamlText(ctx: HttpContext, options: RenderXamlOptions): Promise<XamlRenderOutcome> {
	const missing: XamlRenderOutcome = {
		result: { ok: false, error: '渲染器未运行（非 Windows 或未找到 XamlRender.exe）', errorType: 'RendererMissing' },
		ok: false,
	};
	if (ctx.config.platform !== 'win32') {
		return missing;
	}
	const executable = findXamlRenderer();
	if (!executable) {
		return missing;
	}
	// PNG 必须落在白名单 root 内；`.wispkit` / `xaml-render` 也不能是符号链接或 junction。
	let storageDir: string | undefined;
	try {
		storageDir = await ensureSafeDirectory(ctx, ['.wispkit', 'xaml-render'], true);
	} catch (error) {
		return {
			result: { ok: false, error: error instanceof Error ? error.message : String(error), errorType: 'UnsafePath' },
			ok: false,
		};
	}
	if (!storageDir) {
		return {
			result: { ok: false, error: '无法准备 XAML 渲染目录', errorType: 'UnsafePath' },
			ok: false,
		};
	}
	await pruneOldXamlTemps(ctx, storageDir);
	const key = randomBytes(8).toString('hex');
	const xamlPath = path.join(storageDir, `preview-${key}.xaml`);
	const pngPath = path.join(storageDir, `preview-${key}.png`);
	try {
		await ensureSafeTargetFile(ctx, xamlPath);
		await ensureSafeTargetFile(ctx, pngPath);
	} catch (error) {
		return {
			result: { ok: false, error: error instanceof Error ? error.message : String(error), errorType: 'UnsafePath' },
			ok: false,
		};
	}
	await ctx.runtime.fileSystem.writeFile(xamlPath, new TextEncoder().encode(options.code));
	let rendered: XamlRenderResult;
	try {
		rendered = await runXamlRenderer(ctx, executable, xamlPath, pngPath);
	} finally {
		await ctx.runtime.fileSystem.delete(xamlPath, false).catch(() => {});
	}
	const result: XamlRenderResult = {
		...rendered,
		error: rendered.error ?? '渲染失败',
		errorType: rendered.errorType,
	};
	if (!rendered.ok) {
		await ctx.runtime.fileSystem.delete(pngPath, false).catch(() => {});
		return { result, ok: false };
	}
	// 确保 PNG 位于允许根内（符号链接等异常直接按失败处理）。
	try {
		await resolveAllowedPath(ctx.runtime, ctx.roots, pngPath);
	} catch (error) {
		return {
			result: { ok: false, error: error instanceof Error ? error.message : String(error), errorType: rendered.errorType },
			ok: false,
		};
	}
	return {
		result,
		ok: true,
		imageSrc: prefixed(ctx, `/file?path=${encodeURIComponent(pngPath)}`),
		root: rendered.root,
		width: rendered.width,
		height: rendered.height,
		mode: rendered.mode,
	};
}

/** 清理超过 6 小时的旧 XAML 预览临时文件（当前 PNG 会保留供页面加载）。 */
async function pruneOldXamlTemps(ctx: HttpContext, directory: string): Promise<void> {
	try {
		const entries = await ctx.runtime.fileSystem.readDirectory(directory);
		const cutoff = Date.now() - 6 * 60 * 60 * 1000;
		for (const entry of entries) {
			if (!/^preview-[0-9a-f]+\.(xaml|png)$/.test(entry.name) || entry.mtimeMs >= cutoff) {
				continue;
			}
			await ctx.runtime.fileSystem.delete(entry.path, false).catch(() => {});
		}
	} catch {
		/* 清理失败不影响渲染 */
	}
}
