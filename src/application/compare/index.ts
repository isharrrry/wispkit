/**
 * 对比浏览业务包唯一对外出口：默认位置 / 路径解析 / 拖放语义 / 位置分组这些纯逻辑，
 * 加类型与用例。宿主（VS Code / 未来独立宿主）经此包与 subtree / resource-tree 的公开出口
 * 组合出对比浏览面板。
 */

export {
	computeDefaultRoots,
	desktopCandidates,
	envValue,
	recentCandidates,
	resolveCompareInput,
} from './defaults.js';
export type {
	CompareRoot,
	CompareRootKind,
	DefaultRootsInput,
	DefaultRootsResult,
	PathInputError,
	PathInputResult,
	ResolveInputOptions,
	ResolvedPath,
} from './defaults.js';

export {
	COMPARE_DRAG_MIME,
	SUBTREE_DRAG_MIME,
	isMoveDropRequested,
	isSameOrInside,
	readDropPaths,
	refreshDirectories,
	samePath,
} from './transfer.js';

export type {
	CompareLocation,
	CompareLocationGroup,
	CompareLocationKind,
} from './dto.js';

export { buildLocationGroups } from './use-cases.js';
export type { BuildLocationsInput, CompareLocationSource } from './use-cases.js';
