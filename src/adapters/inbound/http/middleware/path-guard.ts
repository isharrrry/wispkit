import { FileAccessError, PathNotAllowedError, type StandaloneRuntime } from '../../../../application/standalone/index.js';

function normalizeRoots(roots: string | readonly string[]): readonly string[] {
	const list = typeof roots === 'string' ? [roots] : roots;
	return list.filter((root): root is string => typeof root === 'string' && root.length > 0);
}

function inside(root: string, candidate: string, runtime: StandaloneRuntime): boolean {
	try {
		runtime.guardPath.execute(root, candidate);
		return true;
	} catch (error) {
		if (error instanceof PathNotAllowedError) {
			return false;
		}
		throw error;
	}
}

/**
 * 读路径：realpath 候选（要求存在），再对允许根集合做白名单判定。命中任一允许根即通过；
 * 全部越界抛 `PathNotAllowedError`。
 */
export async function resolveAllowedPath(
	runtime: StandaloneRuntime,
	roots: string | readonly string[],
	candidate: string,
): Promise<string> {
	let resolved: string;
	try {
		resolved = await runtime.fileSystem.realpath(candidate);
	} catch (error) {
		const reason = error instanceof Error ? error.message : String(error);
		throw new FileAccessError(`无法访问路径：${candidate}（${reason}）`);
	}
	const allowed = normalizeRoots(roots);
	for (const root of allowed) {
		if (inside(root, resolved, runtime)) {
			return resolved;
		}
	}
	throw new PathNotAllowedError(`路径不在允许的根目录范围内：${candidate}`);
}

/**
 * 写路径：realpath 父目录并判定白名单，返回 `{ dir, name }` 供调用方在允许目录内落地。
 * 目标文件本身可以尚不存在。
 */
export async function resolveAllowedParentPath(
	runtime: StandaloneRuntime,
	roots: string | readonly string[],
	candidate: string,
): Promise<{ dir: string; name: string }> {
	const parent = runtime.pathOps.dirname(candidate);
	const name = runtime.pathOps.basename(candidate);
	let realParent: string;
	try {
		realParent = await runtime.fileSystem.realpath(parent);
	} catch (error) {
		const reason = error instanceof Error ? error.message : String(error);
		throw new FileAccessError(`无法访问父目录：${parent}（${reason}）`);
	}
	const allowed = normalizeRoots(roots);
	for (const root of allowed) {
		if (inside(root, realParent, runtime)) {
			return { dir: realParent, name };
		}
	}
	throw new PathNotAllowedError(`路径不在允许的根目录范围内：${parent}`);
}
