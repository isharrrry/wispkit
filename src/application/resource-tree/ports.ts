import type { SystemTerminalKind } from '../shared/system-terminal.js';
import type { LoadResult, StorageResolution } from './dto.js';
import type { ResourceTreeStore } from './model.js';

export type { IdGenerator } from './model.js';

/** 可注入时钟（缓存 TTL、临时文件后缀等需要确定性测试的场景）。 */
export interface Clock {
	now(): number;
}

/** 同目录临时文件名后缀；同一进程内不得重复。 */
export interface TempNameFactory {
	next(): string;
}

/** 磁盘上某个路径的文件夹状态。 */
export type CachedFolderState = 'directory' | 'file' | 'missing' | 'broken-link';

/** 外部修改分类（与 storage-core 的 classifyExternalChange 输出一致）。 */
export type ExternalChangeKind = 'none' | 'created' | 'deleted' | 'modified';

/** 文件夹状态探测端口：适配器把 workspace.fs.stat 映射为 CachedFolderState。 */
export interface FolderStateProbe {
	stat(fsPath: string): Promise<CachedFolderState>;
}

/** 系统终端启动结果。 */
export type SystemTerminalOutcome =
	| { readonly ok: true }
	| { readonly ok: false; readonly message: string };

/** 系统终端启动端口。 */
export interface SystemTerminalLauncher {
	launch(kind: SystemTerminalKind, folderPath: string): Promise<SystemTerminalOutcome>;
}

/**
 * 资源树持久化端口：抽象掉「存储文件在哪里、怎么读写」。
 *
 * 实现负责自己解析当前配置指向的存储位置（`resolve`）并针对该位置读写；
 * `read` / `write` 不携带 uri 参数，由实现内部跟踪目标，使用例层与宿主解耦。
 */
export interface ResourceTreeRepository {
	resolve(): StorageResolution;
	read(): Promise<LoadResult>;
	write(store: ResourceTreeStore): Promise<void>;
}

/** 写入前检测到外部修改时的确认端口（非模态 / 模态对话框由适配器实现）。 */
export interface OverwriteConfirm {
	confirm(change: { readonly kind: ExternalChangeKind; readonly detail: string }): Promise<boolean>;
}
