import { PathNotAllowedError } from './errors.js';
import type { Clipboard, FileSystem, ProcessRunner, SystemOpener, SystemTerminalRunner } from './ports.js';
import type { PathOps } from '../shared/path-ops.js';
import type { ShortcutWriter } from '../shell-link/index.js';
import type { ListStorage } from '../storage/index.js';
import { isInside, parseViewKind, viewKindForPath, type ViewKind } from './model.js';
import type { ViewDescriptor } from './dto.js';

/** 独立工具运行时依赖集合（供 HTTP / CLI 入站适配器注入使用，组合根负责装配）。 */
export interface StandaloneRuntime {
	readonly fileSystem: FileSystem;
	readonly processRunner: ProcessRunner;
	readonly systemOpener: SystemOpener;
	readonly clipboard: Clipboard;
	readonly systemTerminal?: SystemTerminalRunner;
	readonly shortcutWriter: ShortcutWriter;
	readonly pathOps: PathOps;
	readonly resolveView: ResolveView;
	readonly guardPath: GuardPath;
	readonly listStorage: ListStorage;
}

/**
 * 解析一个文件/目录应打开的视图。`requestedView`（`--view`）优先，其次目录 → subtree，
 * 最后按扩展名路由。
 */
export class ResolveView {
	public execute(requestedView: string | undefined, filePath: string, isDirectory: boolean): ViewKind {
		const explicit = parseViewKind(requestedView);
		if (explicit) {
			return explicit;
		}
		if (isDirectory) {
			return 'subtree';
		}
		return viewKindForPath(filePath);
	}

	public describe(requestedView: string | undefined, filePath: string, isDirectory: boolean, title: string): ViewDescriptor {
		return {
			kind: this.execute(requestedView, filePath, isDirectory),
			filePath,
			title,
			isDirectory,
		};
	}
}

/**
 * 路径白名单守卫：`candidate` 必须先由宿主适配器 `realpath`，这里只做纯字符串的
 * `root` 内判定，命中返回原路径、越界抛 `PathNotAllowedError`。
 */
export class GuardPath {
	public constructor(private readonly pathOps: PathOps) {}

	public execute(root: string, candidate: string): string {
		if (!isInside(root, candidate, this.pathOps)) {
			throw new PathNotAllowedError(`路径不在允许的根目录范围内：${candidate}`);
		}
		return candidate;
	}
}

/** 读取文本并截断（供只读预览复用）。核心不做 IO，只声明规则。 */
export interface ReadTextResult {
	readonly text: string;
	readonly truncated: boolean;
	readonly totalBytes: number;
}

export class ReadTextPrefix {
	public constructor(private readonly fileSystem: FileSystem) {}

	public async execute(filePath: string, maxBytes: number): Promise<ReadTextResult> {
		const bytes = await this.fileSystem.readFile(filePath);
		const truncated = bytes.length > maxBytes;
		const slice = bytes.subarray(0, maxBytes);
		return {
			text: new TextDecoder('utf-8', { fatal: false }).decode(slice),
			truncated,
			totalBytes: bytes.length,
		};
	}
}
