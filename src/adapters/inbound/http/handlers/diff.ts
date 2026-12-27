import { createTwoFilesPatch } from 'diff';
import { resolveAllowedPath } from '../middleware/path-guard.js';
import { jsonResponse, type HttpContext, type HttpResponse } from '../types.js';

/** 两文件行级差异（unified diff），供 compare / shell 展示。 */
export async function handleDiff(ctx: HttpContext, left: string, right: string): Promise<HttpResponse> {
	const leftPath = await resolveAllowedPath(ctx.runtime, ctx.realRoot, left);
	const rightPath = await resolveAllowedPath(ctx.runtime, ctx.realRoot, right);
	const leftText = await ctx.runtime.fileSystem.readText(leftPath);
	const rightText = await ctx.runtime.fileSystem.readText(rightPath);
	const patch = createTwoFilesPatch(leftPath, rightPath, leftText, rightText, '', '', { context: 3 });
	return jsonResponse(200, { left: leftPath, right: rightPath, diff: patch });
}
