import { isImagePath, isVideoPath } from '../shared/media/formats.js';
import type { PathOps } from '../shared/path-ops.js';

/**
 * 独立本地 Web / CLI 工具的视图种类。按文件扩展名路由，`--view` 可显式覆盖；
 * `graph3d` / `subtree` / `compare` / `storage` 是命令或目录触发的视图，不参与扩展名自动路由。
 */
export type ViewKind =
	| 'treemd' | 'drawcode' | 'flowscope' | 'convert'
	| 'markdown'
	| 'mermaid'
	| 'image'
	| 'video'
	| 'html'
	| 'xaml'
	| 'readonly'
	| 'binary'
	| 'graph3d'
	| 'subtree'
	| 'compare'
	| 'storage';

export const VIEW_KINDS: readonly ViewKind[] = [
	'treemd', 'drawcode', 'flowscope', 'convert',
	'markdown',
	'mermaid',
	'image',
	'video',
	'html',
	'xaml',
	'readonly',
	'binary',
	'graph3d',
	'subtree',
	'compare',
	'storage',
];

/** 文件名的**小写**扩展名（含点，例如 `.md`）；没有扩展名返回空串。 */
export function lowerExtension(filePath: string): string {
	const normalized = filePath.replace(/\\/g, '/');
	const base = normalized.split('/').pop() ?? normalized;
	const dot = base.lastIndexOf('.');
	return dot > 0 ? base.slice(dot).toLowerCase() : '';
}

/** `.lnk` / `.exe` 的二进制种类；其它返回 undefined。 */
export function binaryKindForPath(filePath: string): 'lnk' | 'pe' | undefined {
	const extension = lowerExtension(filePath);
	if (extension === '.lnk') {
		return 'lnk';
	}
	if (extension === '.exe') {
		return 'pe';
	}
	return undefined;
}

/** 文件 → 默认视图种类（目录与 `--view` 显式覆盖在用例层处理）。 */
export function viewKindForPath(filePath: string): ViewKind {
	const extension = lowerExtension(filePath);
	if (filePath.toLowerCase().endsWith('.tree.md')) {
		return 'treemd';
	}
	if (['.dll', '.so', '.out', '.a', '.o'].includes(extension)) {
		return 'drawcode';
	}
	if (['.csv', '.tsv', '.parquet', '.mat', '.mf4'].includes(extension)) {
		return 'flowscope';
	}
	if (extension === '.md' || extension === '.markdown') {
		return 'markdown';
	}
	if (extension === '.mmd' || extension === '.mermaid') {
		return 'mermaid';
	}
	if (extension === '.html' || extension === '.htm') {
		return 'html';
	}
	if (extension === '.xaml' || filePath.toLowerCase().endsWith('.xaml.cs')) {
		return 'xaml';
	}
	if (extension === '.lnk' || extension === '.exe') {
		return 'binary';
	}
	if (isVideoPath(filePath)) {
		return 'video';
	}
	if (isImagePath(filePath)) {
		return 'image';
	}
	return 'readonly';
}

/** 请求的 `--view` 名 → 视图种类；非法值返回 undefined。 */
export function parseViewKind(value: string | undefined): ViewKind | undefined {
	if (typeof value !== 'string' || value.length === 0) {
		return undefined;
	}
	return (VIEW_KINDS as readonly string[]).includes(value) ? (value as ViewKind) : undefined;
}

/** `candidate` 是否落在 `root` 之内（含根本身）。纯字符串判定，realpath 由宿主适配器先做。 */
export function isInside(root: string, candidate: string, pathOps: PathOps): boolean {
	const relative = pathOps.relative(root, candidate);
	return relative === '' || (!relative.startsWith('..') && !pathOps.isAbsolute(relative));
}
