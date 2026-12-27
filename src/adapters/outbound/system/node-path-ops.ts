import * as nodePath from 'node:path';
import type { PathOps } from '../../../application/shared/path-ops.js';

/**
 * `PathOps` 的 Node 实现：直接委托 `node:path` 的 win32 / posix 变体。
 * 注入哪个实现由 composition / 宿主决定；默认实例按 `process.platform` 选择。
 */

function fromNodePath(implementation: typeof nodePath.posix): PathOps {
	return {
		sep: implementation.sep,
		dirname: value => implementation.dirname(value),
		basename: (value, suffix) => suffix === undefined
			? implementation.basename(value)
			: implementation.basename(value, suffix),
		extname: value => implementation.extname(value),
		join: (...parts) => implementation.join(...parts),
		resolve: (...parts) => implementation.resolve(...parts),
		relative: (from, to) => implementation.relative(from, to),
		normalize: value => implementation.normalize(value),
		isAbsolute: value => implementation.isAbsolute(value),
	};
}

export function createWin32PathOps(): PathOps {
	return fromNodePath(nodePath.win32);
}

export function createPosixPathOps(): PathOps {
	return fromNodePath(nodePath.posix);
}

export const win32PathOps: PathOps = createWin32PathOps();
export const posixPathOps: PathOps = createPosixPathOps();

/** win32 平台用 Windows 语义，其余平台用 POSIX 语义。 */
export function pathOpsForPlatform(platform: NodeJS.Platform): PathOps {
	return platform === 'win32' ? win32PathOps : posixPathOps;
}

/** 默认平台实例（Node 宿主直接使用；其它宿主可在 composition 注入别家实现）。 */
export const defaultPathOps: PathOps = pathOpsForPlatform(process.platform);
