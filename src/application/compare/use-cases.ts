import { t } from '../shared/i18n/index.js';
import {
	displayStoredPath,
	resolveStoredPath,
} from '../resource-tree/index.js';
import type {
	ResourceTreeNode,
	ResourceTreeStore,
	WorkspaceFolderLike,
} from '../resource-tree/index.js';
import type { CompareRoot } from './defaults.js';
import type { CompareLocation, CompareLocationGroup, CompareLocationKind } from './dto.js';

/** 资源树只读视图：对比浏览需要它的文件夹列表做下拉候选。 */
export interface CompareLocationSource {
	getStore(): ResourceTreeStore;
	folderLikes(): WorkspaceFolderLike[];
}

export interface BuildLocationsInput {
	readonly left: CompareRoot;
	readonly right: CompareRoot;
	readonly home: string;
	readonly workspaceFolders: readonly WorkspaceFolderLike[];
	readonly store?: ResourceTreeStore;
	readonly folderLikes?: readonly WorkspaceFolderLike[];
	readonly tempDirectory?: string;
}

function normalizeKey(fsPath: string): string {
	if (!fsPath) {
		return '';
	}
	return fsPath.replace(/[\\/]+$/, '').toLowerCase();
}

function folderLocations(
	nodes: readonly ResourceTreeNode[],
	trail: readonly string[],
	likes: readonly WorkspaceFolderLike[],
	out: CompareLocation[],
): void {
	for (const node of nodes) {
		if (node.type === 'folder') {
			const resolved = resolveStoredPath(node.path, likes);
			out.push({
				label: [...trail, node.name].join(' / '),
				path: resolved ?? '',
				description: resolved ?? t('{path}（无法解析工作区占位符）', { path: displayStoredPath(node.path, likes) }),
				kind: 'resourceTree',
			});
			folderLocations(node.children, [...trail, node.name], likes, out);
		} else {
			// 虚拟组不对应磁盘目录，只出现在 label 前缀里。
			folderLocations(node.children, [...trail, node.name], likes, out);
		}
	}
}

export function buildLocationGroups(input: BuildLocationsInput): CompareLocationGroup[] {
	const groups: CompareLocationGroup[] = [];
	const common: CompareLocation[] = [];
	const seen = new Set<string>();

	const addCommon = (label: string, fsPath: string, kind: CompareLocationKind = 'common'): void => {
		const key = normalizeKey(fsPath);
		if (!fsPath || seen.has(key)) {
			return;
		}
		seen.add(key);
		common.push({ label, path: fsPath, description: fsPath, kind });
	};

	addCommon(input.left.label, input.left.path);
	addCommon(input.right.label, input.right.path);
	addCommon(t('主目录'), input.home);
	addCommon(t('临时目录'), input.tempDirectory ?? '');
	if (common.length > 0) {
		groups.push({ title: t('常用位置'), locations: common });
	}

	if (input.workspaceFolders.length > 0) {
		groups.push({
			title: t('工作区'),
			locations: input.workspaceFolders.map(folder => ({
				label: folder.name || folder.fsPath,
				path: folder.fsPath,
				description: folder.fsPath,
				kind: 'workspace' as const,
			})),
		});
	}

	if (input.store) {
		const locations: CompareLocation[] = [];
		folderLocations(
			input.store.roots,
			[],
			input.folderLikes ?? input.workspaceFolders,
			locations,
		);
		if (locations.length > 0) {
			groups.push({ title: t('自定义资源管理'), locations });
		}
	}

	return groups;
}
