import type { PathOps } from '../shared/path-ops.js';

/**
 * 3D 气泡图片读取的端口。
 *
 * 核心只面向这个接口：`baseDir` 是 Markdown / Mermaid 源文件所在目录（相对链接
 * 基于它解析），`pathOps` 提供平台语义的路径操作，`stat` / `read` 是异步文件 IO。
 * VS Code 实现在 `adapters/outbound/vscode/graph3d-node-image-reader.ts`，其它宿主
 * （独立 Web / DSH）可提供各自的实现。
 */
export interface NodeImageReader {
	/** Markdown 文件所在目录；相对路径基于它解析。 */
	readonly baseDir: string;
	/** 平台路径语义（win32 / posix），用于解析相对路径、盘符、`file:` URI。 */
	readonly pathOps: PathOps;
	/** 文件大小；不存在 / 不是普通文件时返回 undefined。 */
	stat(fsPath: string): Promise<{ readonly size: number } | undefined>;
	/** 读取整个文件；失败时返回 undefined。 */
	read(fsPath: string): Promise<Uint8Array | undefined>;
	/** 覆盖默认上限，主要给测试用。 */
	readonly maxBytes?: number;
}
