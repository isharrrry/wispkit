import { resolveAllowedPath } from '../middleware/path-guard.js';
import { jsonResponse, type HttpContext, type HttpResponse } from '../types.js';

/** shell 文件树的目录列举：`GET /api/tree?path=<dir>`。 */
export async function handleTree(ctx: HttpContext, directoryPath: string): Promise<HttpResponse> {
	const allowed = await resolveAllowedPath(ctx.runtime, ctx.realRoot, directoryPath);
	const entries = await ctx.runtime.fileSystem.readDirectory(allowed);
	const rows = entries
		.map(entry => ({
			name: entry.name,
			path: entry.path,
			isDirectory: entry.isDirectory,
			size: entry.size,
			mtimeMs: entry.mtimeMs,
		}))
		.sort((a, b) => {
			if (a.isDirectory !== b.isDirectory) {
				return a.isDirectory ? -1 : 1;
			}
			return a.name.localeCompare(b.name, 'zh-Hans-CN');
		});
	return jsonResponse(200, { path: allowed, entries: rows });
}
