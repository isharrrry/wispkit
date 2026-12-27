import { t } from '../../application/shared/i18n/index.js';
import { folderNameFromPath } from '../../application/resource-tree/index.js';
import type { CachedFolderState, ResourceTreeNode } from '../../application/resource-tree/index.js';

/**
 * TreeItem 的呈现规则。
 *
 * 单独抽出来是为了能在测试里直接测：provider 本身依赖 vscode，
 * 而「警告文案 / 路径说明 / 点击命令」这几条是用户能直接看到的契约。
 */

/**
 * `unknown` 表示「异步 stat 还没回来」：首次展开时先按普通文件夹图标展示，
 * 补取完成后 provider 会再刷新一次；如果只显示 warning 会让首次渲染闪烁。
 */
export type FolderState = CachedFolderState | 'unresolved' | 'unknown';

/** 缓存查询结果 → 呈现状态；从未检查过的路径为 unknown。 */
export function folderStateFromCached(state: CachedFolderState | undefined): FolderState {
	return state ?? 'unknown';
}

/**
 * 判断文件夹状态。`lookup` 对存在的路径返回 directory / file / broken-link，
 * 对不存在的路径抛错（与 stat 抛错的语义一致）。
 */
export function folderStateFrom(
	fsPath: string | undefined,
	lookup: (candidate: string) => 'directory' | 'file' | 'broken-link',
): FolderState {
	const value = fsPath?.trim();
	if (!value) {
		return 'unresolved';
	}
	try {
		return lookup(value);
	} catch {
		return 'missing';
	}
}

/** 文件夹节点的 description：目录内显示相对路径，异常状态给警告文案。 */
export function folderDescription(name: string, state: FolderState, relative: string): string {
	if (state === 'missing') {
		return t('⚠ 文件夹不存在');
	}
	if (state === 'broken-link') {
		return t('⚠ 链接已断开');
	}
	if (state === 'file') {
		return t('⚠ 不是文件夹');
	}
	if (state === 'unresolved') {
		return t('⚠ 路径无法解析');
	}
	if (state === 'unknown') {
		return '';
	}
	return relative && relative !== name ? relative : '';
}

/** tooltip 里“当前是否可打开”的提示。 */
export function folderOpenHint(state: FolderState): string {
	if (state === 'unknown') {
		return t('正在检查文件夹状态…');
	}
	if (state === 'broken-link') {
		return t('⚠ 链接目标不存在，当前不可打开');
	}
	return state === 'directory' ? t('点击可在 Wispkit 子树浏览器中打开') : t('⚠ 当前不可打开');
}

/**
 * 单击节点的命令。
 */
export function clickCommandFor(node: ResourceTreeNode): { command: string; title: string } {
	return {
		command: 'wispkit.resourceTree.openFolder',
		title: node.type === 'folder' ? t('浏览文件夹') : t('虚拟组不能浏览'),
	};
}

/**
 * 「在终端中打开」的终端标签名。
 */
export function terminalNameFor(node: ResourceTreeNode): string {
	const name = node.name.trim();
	if (name) {
		return name;
	}
	return node.type === 'folder' ? folderNameFromPath(node.path) : t('终端');
}
