import { manifestPaths, parseManifest, resolveEntryPath } from '../../../../application/subtree/index.js';
import { resolveAllowedPath } from '../middleware/path-guard.js';
import { jsonResponse, type HttpContext, type HttpResponse } from '../types.js';

/**
 * 解析文件夹的 `.WispkitView/Wispkit.json`（或根上的 `Wispkit.json`），返回入口文件与
 * `openWith` viewType。只读、受允许根白名单约束；实际打开由客户端按 viewType 选择 provider。
 */
export async function handleWispkitView(ctx: HttpContext, folderPath: string): Promise<HttpResponse> {
	if (!folderPath) {
		return jsonResponse(400, { ok: false, error: '缺少 path' });
	}
	let allowedFolder: string;
	try {
		allowedFolder = await resolveAllowedPath(ctx.runtime, ctx.roots, folderPath);
		const stat = await ctx.runtime.fileSystem.stat(allowedFolder);
		if (!stat.isDirectory) {
			return jsonResponse(200, { ok: false, error: '目标不是文件夹' });
		}
	} catch (error) {
		return jsonResponse(200, { ok: false, error: error instanceof Error ? error.message : String(error) });
	}

	const candidates = manifestPaths(allowedFolder, ctx.runtime.pathOps);
	let manifestPath: string | undefined;
	for (const candidate of candidates) {
		try {
			const allowed = await resolveAllowedPath(ctx.runtime, ctx.roots, candidate);
			await ctx.runtime.fileSystem.stat(allowed);
			manifestPath = allowed;
			break;
		} catch {
			/* 不存在或 realpath 越界：继续下一个候选 */
		}
	}
	if (!manifestPath) {
		return jsonResponse(200, {
			ok: false,
			error: `在 ${allowedFolder} 里没找到 Wispkit.json（已查找：${candidates.join('；')}）`,
		});
	}

	let text: string;
	try {
		text = await ctx.runtime.fileSystem.readText(manifestPath);
	} catch (error) {
		return jsonResponse(200, { ok: false, error: `读不了 ${manifestPath}：${error instanceof Error ? error.message : String(error)}` });
	}
	const { manifest, error } = parseManifest(text);
	if (!manifest) {
		return jsonResponse(200, { ok: false, error: error ?? 'Wispkit.json 配置无效' });
	}
	const entryPath = resolveEntryPath(allowedFolder, manifest.entry, ctx.runtime.pathOps);
	if (!entryPath) {
		return jsonResponse(200, { ok: false, error: `entry「${manifest.entry}」不是文件夹内的相对路径` });
	}
	try {
		const allowedEntry = await resolveAllowedPath(ctx.runtime, ctx.roots, entryPath);
		await ctx.runtime.fileSystem.stat(allowedEntry);
		return jsonResponse(200, {
			ok: true,
			entryPath: allowedEntry,
			openWith: manifest.openWith,
			title: manifest.title,
			manifestPath,
		});
	} catch (error) {
		return jsonResponse(200, { ok: false, error: `入口文件不可用：${error instanceof Error ? error.message : String(error)}` });
	}
}
