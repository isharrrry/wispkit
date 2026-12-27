import { t } from '../shared/i18n/index.js';
import type { PathOps } from '../shared/path-ops.js';
import { formatCell } from './model/columns.js';
import type { ColumnId } from './model/columns.js';
import { resolveToolInvocation } from './model/config.js';
import type { SubtreeToolConfig } from './model/config.js';
import { DEFAULT_SORT, sortEntries } from './model/sort.js';
import type { SortState } from './model/sort.js';
import type { TreeEntry } from './model/types.js';
import type { PlannedTool, SubtreeLevelResult, SubtreeRow } from './dto.js';
import { SubtreeError } from './errors.js';
import type { SubtreeFileSystem } from './ports.js';

/** 一次最多返回多少个子项：目录上千条时一次性塞进 webview 会把界面拖死。 */
export const MAX_ENTRIES = 2000;

/**
 * 把原始条目按列 / 排序 / 属主转成给 webview 的行（纯函数）。
 *
 * 排序与格式化都在这里做：前端只有格式化后的文本，拿不到原始 size/mtime。
 */
export function buildSubtreeRows(
	entries: readonly TreeEntry[],
	columns: readonly ColumnId[],
	owner: string,
	sort: SortState,
	pathOps: PathOps,
): SubtreeRow[] {
	return sortEntries(entries, sort, owner).map(entry => {
		const cells: Record<string, string> = {};
		for (const column of columns) {
			cells[column] = formatCell(column, entry, { owner });
		}
		return {
			name: entry.name,
			path: entry.path,
			isDirectory: entry.isDirectory,
			parentPath: pathOps.dirname(entry.path),
			cells,
		};
	});
}

/** 读一层目录（懒加载）：经注入的 `SubtreeFileSystem` 读盘、逐条 stat、排序并格式化。 */
export class ReadSubtreeLevel {
	public constructor(
		private readonly fs: SubtreeFileSystem,
		private readonly pathOps: PathOps,
	) {}

	public async execute(
		folderPath: string,
		columns: readonly ColumnId[],
		owner: string,
		sort: SortState = DEFAULT_SORT,
	): Promise<SubtreeLevelResult> {
		let children;
		try {
			children = await this.fs.readDirectory(folderPath);
		} catch (error) {
			const detail = error instanceof Error ? error.message : String(error);
			return { rows: [], entries: [], error: t('无法读取：{detail}', { detail }) };
		}

		const limited = children.length > MAX_ENTRIES;
		const entries: TreeEntry[] = [];
		for (const child of children.slice(0, MAX_ENTRIES)) {
			const childPath = this.pathOps.join(folderPath, child.name);
			let stat;
			try {
				stat = await this.fs.stat(childPath);
			} catch {
				// 断链的符号链接之类：拿不到 stat 也要把这一行显示出来
				stat = undefined;
			}
			entries.push({
				name: child.name,
				path: childPath,
				isDirectory: child.isDirectory,
				size: stat?.size ?? 0,
				mtime: stat?.mtime ?? 0,
				ctime: stat?.ctime ?? 0,
				// VS Code 的 FileStat 不暴露 atime，这一列恒为 `-`（配置里仍可保留该列）
				atime: 0,
				mode: 0,
			});
		}

		return {
			rows: buildSubtreeRows(entries, columns, owner, sort, this.pathOps),
			entries,
			error: limited ? t('条目过多，只显示了前 {count} 项。', { count: MAX_ENTRIES }) : undefined,
		};
	}
}

/** 把工具配置按每个目标条目展开成最终要执行的东西（工具变量 + 工作目录）。 */
export class PlanToolInvocations {
	public constructor(
		private readonly fs: SubtreeFileSystem,
		private readonly pathOps: PathOps,
	) {}

	public async execute(tool: SubtreeToolConfig, targets: readonly string[]): Promise<PlannedTool[]> {
		const resolved: PlannedTool[] = [];
		for (const target of targets) {
			const stat = await this.fs.stat(target);
			if (!stat) {
				throw new SubtreeError(t('找不到条目：{target}', { target }));
			}
			const entry: TreeEntry = {
				name: this.pathOps.basename(target),
				path: target,
				isDirectory: stat.isDirectory,
				size: stat.size,
				mtime: stat.mtime,
				ctime: stat.ctime,
				atime: 0,
				mode: 0,
			};
			const workspaceFolder = await this.fs.workspaceFolderFor(target);
			resolved.push({
				invocation: resolveToolInvocation(tool, entry, this.pathOps, workspaceFolder),
				cwd: entry.isDirectory ? entry.path : this.pathOps.dirname(entry.path),
			});
		}
		return resolved;
	}
}
