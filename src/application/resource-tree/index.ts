// 资源树业务包唯一对外出口：只导出模型、纯逻辑、端口、DTO、错误与用例。

export { ResourceTreeError } from './errors.js';

export {
	MAX_CHILDREN,
	MAX_DEPTH,
	MAX_NAME_LENGTH,
	MAX_NODES,
	RESOURCE_TREE_VERSION,
	addFolder,
	addGroup,
	cleanName,
	cloneStore,
	countNodes,
	countStoreNodes,
	createDeterministicIdGenerator,
	createStore,
	findNode,
	flattenContainers,
	folderNameFromPath,
	isContainer,
	isDescendant,
	isFolder,
	isRecord,
	moveNode,
	moveSibling,
	normalizeStore,
	parseStoreJson,
	removeNode,
	renameNode,
	serializeStore,
	setIdGenerator,
} from './model.js';
export type {
	ContainerEntry,
	FoundResourceNode,
	MutationResult,
	ParseResult,
	ResourceFolderNode,
	ResourceGroupNode,
	ResourceNodeType,
	ResourceTreeNode,
	ResourceTreeStore,
} from './model.js';

export {
	displayStoredPath,
	getPathOps,
	isInside,
	pathKey,
	resolveStoredPath,
	samePath,
	setPathOps,
	tokenForFolder,
	toStoredPath,
} from './paths.js';
export type { WorkspaceFolderLike } from './paths.js';

export { FolderStateCache } from './folder-state-cache.js';
export type { FolderStateCacheOptions, FolderStateLookup } from './folder-state-cache.js';

export {
	isUriLike,
	normalizeExplorerSelection,
	planExplorerFolderAdd,
	uriPath,
} from './explorer-selection.js';
export type {
	ExplorerAddOptions,
	ExplorerAddPlan,
	ExplorerFolderItem,
	UriClassification,
	UriLike,
} from './explorer-selection.js';

export { WARNING_PREVIEW_LIMIT, planImport, warningPreview } from './transfer.js';
export type { ImportPlan } from './transfer.js';

export {
	DEFAULT_STORAGE_RELATIVE,
	classifyExternalChange,
	createMonotonicTempNameFactory,
	decodeStoreText,
	includeWorkspaceFolderInStorageDescription,
	resolveStoragePath,
	setTempNameFactory,
	storageTempSuffix,
	temporarySiblingPath,
	writeFileAtomically,
} from './storage-core.js';
export type { AtomicWriteOperations, StoragePathResolution } from './storage-core.js';

export { CommitResourceTree, ProbeFolderStates } from './use-cases.js';
export type { CommitOutcome } from './use-cases.js';

export type { LoadResult, StorageResolution } from './dto.js';
export type {
	CachedFolderState,
	Clock,
	ExternalChangeKind,
	FolderStateProbe,
	IdGenerator,
	OverwriteConfirm,
	ResourceTreeRepository,
	SystemTerminalLauncher,
	SystemTerminalOutcome,
	TempNameFactory,
} from './ports.js';
