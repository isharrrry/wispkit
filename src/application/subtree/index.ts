/**
 * 子树浏览业务包唯一出口。
 *
 * 除用例 / DTO / 错误 / 端口外，把宿主与 ui 层要复用的纯模型（列、排序、工具配置、
 * WispkitView 清单、文件操作纯逻辑、拖入解析、资源管理器命令表）作为受控公开出口
 * 暴露，供适配器与浏览器 ui 复用。这是为浏览器共享的破例（EX-02 同款口径），
 * 不代表允许其它业务包深导入本包 `model/` 内部文件。
 */
export { ReadSubtreeLevel, PlanToolInvocations, buildSubtreeRows, MAX_ENTRIES } from './use-cases.js';
export { SubtreeError } from './errors.js';
export type { PlannedTool, SubtreeLevelResult, SubtreeRow } from './dto.js';
export type {
	DirectoryEntry,
	FileIconCandidate,
	FileIconExtractor,
	SubtreeFileStat,
	SubtreeFileSystem,
} from './ports.js';
export { isInsideSubtree } from './model/path.js';

export * from './model/types.js';
export * from './model/columns.js';
export * from './model/sort.js';
export * from './model/config.js';
export * from './model/wispkit-view.js';
export * from './model/file-actions.js';
export * from './model/drop.js';
export * from './model/explorer-commands.js';
