/**
 * 路径操作的窄端口。
 *
 * 业务核心不直接依赖 `node:path`：Windows / POSIX 的语义差异由注入的 `PathOps` 决定。
 * 纯 POSIX 实现放在这里（可被浏览器 / 测试直接使用）；Node 的 win32 / posix 实现位于
 * `src/adapters/outbound/system/node-path-ops.ts`，由 composition / 宿主选择注入。
 */

export interface PathOps {
	/** 路径分隔符：POSIX 为 `/`，Windows 为 `\`。 */
	readonly sep: string;
	dirname(path: string): string;
	basename(path: string, suffix?: string): string;
	extname(path: string): string;
	join(...parts: string[]): string;
	resolve(...parts: string[]): string;
	relative(from: string, to: string): string;
	normalize(path: string): string;
	isAbsolute(path: string): boolean;
}

const POSIX_SEP = '/';

function normalizePosix(value: string): string {
	if (value.length === 0) {
		return '.';
	}
	const absolute = value.startsWith(POSIX_SEP);
	const trailingSlash = value.length > 1 && value.endsWith(POSIX_SEP);
	const stack: string[] = [];
	for (const segment of value.split(POSIX_SEP)) {
		if (segment.length === 0 || segment === '.') {
			continue;
		}
		if (segment === '..') {
			const top = stack[stack.length - 1];
			if (top !== undefined && top !== '..') {
				stack.pop();
			} else if (!absolute) {
				stack.push('..');
			}
			continue;
		}
		stack.push(segment);
	}
	let result = stack.join(POSIX_SEP);
	if (absolute) {
		result = `${POSIX_SEP}${result}`;
	}
	if (result.length === 0) {
		result = absolute ? POSIX_SEP : '.';
	}
	if (trailingSlash && !result.endsWith(POSIX_SEP)) {
		result = `${result}${POSIX_SEP}`;
	}
	return result;
}

function dirnamePosix(value: string): string {
	if (value.length === 0) {
		return '.';
	}
	let end = value.length;
	while (end > 1 && value.charAt(end - 1) === POSIX_SEP) {
		end -= 1;
	}
	let slash = -1;
	for (let index = end - 1; index >= 0; index -= 1) {
		if (value.charAt(index) === POSIX_SEP) {
			slash = index;
			break;
		}
	}
	if (slash < 0) {
		return '.';
	}
	if (slash === 0) {
		return POSIX_SEP;
	}
	let dirEnd = slash;
	while (dirEnd > 1 && value.charAt(dirEnd - 1) === POSIX_SEP) {
		dirEnd -= 1;
	}
	return value.slice(0, dirEnd);
}

function basenamePosix(value: string, suffix?: string): string {
	let end = value.length;
	while (end > 1 && value.charAt(end - 1) === POSIX_SEP) {
		end -= 1;
	}
	if (end === 1 && value.charAt(0) === POSIX_SEP) {
		return '';
	}
	const start = value.lastIndexOf(POSIX_SEP, end - 1) + 1;
	let base = value.slice(start, end);
	if (suffix !== undefined && suffix.length > 0 && base.length > suffix.length && base.endsWith(suffix)) {
		base = base.slice(0, base.length - suffix.length);
	}
	return base;
}

function extnamePosix(value: string): string {
	const base = basenamePosix(value);
	if (base === '.' || base === '..') {
		return '';
	}
	const dot = base.lastIndexOf('.');
	if (dot <= 0) {
		return '';
	}
	return base.slice(dot);
}

function joinPosix(...parts: string[]): string {
	const nonEmpty = parts.filter(part => part.length > 0);
	if (nonEmpty.length === 0) {
		return '.';
	}
	return normalizePosix(nonEmpty.join(POSIX_SEP));
}

function resolvePosix(cwd: string, ...parts: string[]): string {
	let resolved = '';
	let absolute = false;
	for (let index = parts.length - 1; index >= 0; index -= 1) {
		const part = parts[index] ?? '';
		if (part.length === 0) {
			continue;
		}
		resolved = resolved.length > 0 ? `${part}${POSIX_SEP}${resolved}` : part;
		if (part.startsWith(POSIX_SEP)) {
			absolute = true;
			break;
		}
	}
	if (!absolute) {
		const base = normalizePosix(cwd);
		resolved = resolved.length > 0 ? `${base}${POSIX_SEP}${resolved}` : base;
	}
	return normalizePosix(resolved);
}

function relativePosix(cwd: string, from: string, to: string): string {
	const fromParts = resolvePosix(cwd, from).split(POSIX_SEP).filter(part => part.length > 0);
	const toParts = resolvePosix(cwd, to).split(POSIX_SEP).filter(part => part.length > 0);
	let common = 0;
	while (common < fromParts.length && common < toParts.length && fromParts[common] === toParts[common]) {
		common += 1;
	}
	const result: string[] = [];
	for (let index = common; index < fromParts.length; index += 1) {
		result.push('..');
	}
	for (let index = common; index < toParts.length; index += 1) {
		result.push(toParts[index] ?? '');
	}
	return result.join(POSIX_SEP);
}

function isAbsolutePosix(value: string): boolean {
	return value.startsWith(POSIX_SEP);
}

/**
 * 纯 POSIX 语义的 `PathOps`。`cwd` 只影响 `resolve` / `relative` 对相对路径的锚点
 * （浏览器 / 非 Node 宿主没有 `process.cwd()`），默认 `/`。
 */
export function createPosixPathOps(cwd: string = POSIX_SEP): PathOps {
	const resolvedCwd = normalizePosix(cwd);
	return {
		sep: POSIX_SEP,
		dirname: dirnamePosix,
		basename: basenamePosix,
		extname: extnamePosix,
		join: joinPosix,
		resolve: (...parts: string[]) => resolvePosix(resolvedCwd, ...parts),
		relative: (from: string, to: string) => relativePosix(resolvedCwd, from, to),
		normalize: normalizePosix,
		isAbsolute: isAbsolutePosix,
	};
}
