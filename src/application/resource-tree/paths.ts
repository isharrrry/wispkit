import { createPosixPathOps, type PathOps } from '../shared/path-ops.js';

/**
 * 资源树里的路径统一用「工作区占位符 + POSIX 分隔符」保存：
 *
 *   ${workspaceFolder}/src
 *   ${workspaceFolder:docs}/assets
 *   D:/external/shared
 *
 * 这样同一份 JSON 换到另一台机器 / 另一个工作区目录时，工作区内的文件夹
 * 仍然能解析；工作区外的绝对路径保持原样（换机器自然失效，但不会误指到别处）。
 *
 * 平台语义（win32 / posix）由注入的 `PathOps` 决定；默认纯 POSIX，Node 宿主
 * 经 `setPathOps` 注入 win32 / posix 实现（composition / 旧 shim 负责）。
 */

export interface WorkspaceFolderLike {
	readonly name: string;
	readonly fsPath: string;
}

const TOKEN_PATTERN = /^\$\{workspaceFolder(?::([^}]*))?\}(?:\/(.*))?$/;

let activePathOps: PathOps = createPosixPathOps();

export function setPathOps(ops: PathOps): void {
	activePathOps = ops;
}

export function getPathOps(): PathOps {
	return activePathOps;
}

function toPosix(value: string): string {
	return value.replace(/\\/g, '/');
}

function isWindows(): boolean {
	return activePathOps.sep === '\\';
}

function normalizeForCompare(value: string): string {
	const resolved = activePathOps.resolve(value).replace(/\\/g, '/').replace(/\/+$/, '');
	return isWindows() ? resolved.toLowerCase() : resolved;
}

export function isInside(parent: string, candidate: string): boolean {
	const relative = activePathOps.relative(parent, candidate);
	return relative === '' || (!relative.startsWith('..') && !activePathOps.isAbsolute(relative));
}

export function samePath(left: string, right: string): boolean {
	return normalizeForCompare(left) === normalizeForCompare(right);
}

function findWorkspaceFolder(
	fsPath: string,
	folders: readonly WorkspaceFolderLike[],
): { folder: WorkspaceFolderLike; index: number } | undefined {
	let best: { folder: WorkspaceFolderLike; index: number } | undefined;
	for (const [index, folder] of folders.entries()) {
		if (!folder.fsPath || !isInside(folder.fsPath, fsPath)) {
			continue;
		}
		if (!best || folder.fsPath.length > best.folder.fsPath.length) {
			best = { folder, index };
		}
	}
	return best;
}

export function tokenForFolder(folder: WorkspaceFolderLike, index: number): string {
	if (index === 0) {
		return '${workspaceFolder}';
	}
	const name = folder.name && !folder.name.includes('}') ? folder.name : String(index);
	return `\${workspaceFolder:${name}}`;
}

/** 磁盘绝对路径 → JSON 里保存的路径（尽量用工作区占位符）。 */
export function toStoredPath(fsPath: string, folders: readonly WorkspaceFolderLike[]): string {
	const resolved = activePathOps.resolve(fsPath);
	const match = findWorkspaceFolder(resolved, folders);
	if (!match) {
		return toPosix(resolved);
	}
	const relative = activePathOps.relative(match.folder.fsPath, resolved);
	const token = tokenForFolder(match.folder, match.index);
	if (!relative) {
		return token;
	}
	return `${token}/${toPosix(relative)}`;
}

/** JSON 路径 → 磁盘绝对路径；占位符解析不了时返回 undefined（不要静默指向错误目录）。 */
export function resolveStoredPath(stored: string, folders: readonly WorkspaceFolderLike[]): string | undefined {
	const value = stored.trim();
	if (!value) {
		return undefined;
	}
	const token = TOKEN_PATTERN.exec(value);
	if (token) {
		const selector = (token[1] ?? '').trim();
		let folder: WorkspaceFolderLike | undefined;
		if (!selector) {
			folder = folders[0];
		} else if (/^\d+$/.test(selector)) {
			folder = folders[Number(selector)];
		} else {
			folder = folders.find(item => item.name === selector)
				?? folders.find(item => item.name.toLowerCase() === selector.toLowerCase());
		}
		if (!folder) {
			return undefined;
		}
		const rest = (token[2] ?? '').replace(/\//g, activePathOps.sep);
		const resolved = rest ? activePathOps.resolve(folder.fsPath, rest) : activePathOps.resolve(folder.fsPath);
		if (!isInside(folder.fsPath, resolved)) {
			return undefined;
		}
		return resolved;
	}
	if (activePathOps.isAbsolute(value)) {
		return activePathOps.normalize(value);
	}
	// 没有占位符的相对路径：按第一个工作区解析，方便手工编辑 JSON。
	const first = folders[0];
	if (!first) {
		return undefined;
	}
	return activePathOps.resolve(first.fsPath, value);
}

/** 给 TreeItem 的 tooltip / description 用的人类可读路径。 */
export function displayStoredPath(stored: string, folders: readonly WorkspaceFolderLike[]): string {
	const resolved = resolveStoredPath(stored, folders);
	return resolved ?? stored;
}

/** 用于判断两个节点是否指向同一真实文件夹（Windows 大小写不敏感）。 */
export function pathKey(stored: string, folders: readonly WorkspaceFolderLike[]): string {
	const resolved = resolveStoredPath(stored, folders);
	return normalizeForCompare(resolved ?? stored);
}
