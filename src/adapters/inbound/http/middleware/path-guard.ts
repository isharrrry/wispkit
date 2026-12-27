import { FileAccessError, type StandaloneRuntime } from '../../../../application/standalone/index.js';

/**
 * 读路径：realpath 候选（要求存在），再做 root 白名单判定。越界抛 `PathNotAllowedError`。
 */
export async function resolveAllowedPath(runtime: StandaloneRuntime, realRoot: string, candidate: string): Promise<string> {
	let resolved: string;
	try {
		resolved = await runtime.fileSystem.realpath(candidate);
	} catch (error) {
		const reason = error instanceof Error ? error.message : String(error);
		throw new FileAccessError(`无法访问路径：${candidate}（${reason}）`);
	}
	return runtime.guardPath.execute(realRoot, resolved);
}

/**
 * 写路径：realpath 父目录并判定白名单，返回 `{ dir, name }` 供调用方在允许目录内落地。
 * 目标文件本身可以尚不存在。
 */
export async function resolveAllowedParentPath(
	runtime: StandaloneRuntime,
	realRoot: string,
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
	const allowedParent = runtime.guardPath.execute(realRoot, realParent);
	return { dir: allowedParent, name };
}
