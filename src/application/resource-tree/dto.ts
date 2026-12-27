import type { ResourceTreeStore } from './model.js';

/** 从存储文件读取的结果（与旧 storage.ts 的 LoadResult 同构）。 */
export interface LoadResult {
	readonly exists: boolean;
	readonly store: ResourceTreeStore;
	readonly warnings: readonly string[];
	readonly error?: string;
}

/** 当前存储位置解析结果（纯路径，不含宿主 Uri）。 */
export interface StorageResolution {
	readonly path?: string;
	readonly error?: string;
	readonly usedDefault?: boolean;
}
