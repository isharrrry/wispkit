import type { PathOps } from '../../shared/path-ops.js';

/**
 * 判断 `candidate` 是否落在 `rootPath` 之内（含 `rootPath` 自身）。
 *
 * 前端传来的路径不可信：这一层挡住 `../` 逃逸与绝对路径，避免把面板外的东西读进来。
 * 路径语义由注入的 `PathOps` 决定（Windows / POSIX 差异在宿主侧）。
 */
export function isInsideSubtree(rootPath: string, candidate: string, pathOps: PathOps): boolean {
	const relative = pathOps.relative(rootPath, candidate);
	return relative === '' || (!relative.startsWith('..') && !pathOps.isAbsolute(relative));
}
