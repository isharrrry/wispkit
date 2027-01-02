import * as fs from 'node:fs/promises';
import { PathNotAllowedError } from '../../../../application/standalone/index.js';
import { resolveAllowedPath } from '../middleware/path-guard.js';
import type { HttpContext } from '../types.js';

/** 服务内部目录/文件路径校验失败（符号链接、junction 或越出允许根）。 */
export class UnsafePathError extends Error {
	public constructor(message: string) {
		super(message);
		this.name = 'UnsafePathError';
	}
}

/**
 * 逐级确认服务自用子目录（如 `.WispkitView` / `.wispkit/xaml-render`）不是符号链接或
 * junction，且 realpath 后仍在允许根内。`create=false` 时目录不存在返回 undefined。
 */
export async function ensureSafeDirectory(
	ctx: HttpContext,
	segments: readonly string[],
	create: boolean,
): Promise<string | undefined> {
	let current = ctx.realRoot;
	for (const segment of segments) {
		current = ctx.runtime.pathOps.join(current, segment);
		let stat;
		try {
			stat = await fs.lstat(current);
		} catch (error) {
			if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
				if (!create) {
					return undefined;
				}
				await ctx.runtime.fileSystem.createDirectory(current);
				stat = await fs.lstat(current);
			} else {
				throw error;
			}
		}
		if (stat.isSymbolicLink() || !stat.isDirectory()) {
			throw new UnsafePathError(`不安全的服务目录（符号链接或非目录）：${current}`);
		}
		let real: string;
		try {
			real = await ctx.runtime.fileSystem.realpath(current);
		} catch (error) {
			throw new UnsafePathError(`无法解析服务目录：${current}（${error instanceof Error ? error.message : String(error)}）`);
		}
		try {
			await resolveAllowedPath(ctx.runtime, ctx.roots, real);
		} catch (error) {
			if (error instanceof PathNotAllowedError) {
				throw new UnsafePathError(`服务目录越出允许根：${current}`);
			}
			throw error;
		}
	}
	return current;
}

/** 确认服务自用文件（可尚不存在）不是符号链接，且存在时的 realpath 仍在允许根内。 */
export async function ensureSafeTargetFile(ctx: HttpContext, filePath: string): Promise<void> {
	let stat;
	try {
		stat = await fs.lstat(filePath);
	} catch (error) {
		if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
			return;
		}
		throw error;
	}
	if (stat.isSymbolicLink() || !stat.isFile()) {
		throw new UnsafePathError(`不安全的服务文件（符号链接或非普通文件）：${filePath}`);
	}
	try {
		await resolveAllowedPath(ctx.runtime, ctx.roots, filePath);
	} catch (error) {
		if (error instanceof PathNotAllowedError) {
			throw new UnsafePathError(`服务文件越出允许根：${filePath}`);
		}
		throw error;
	}
}
