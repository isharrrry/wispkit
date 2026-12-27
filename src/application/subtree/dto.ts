import type { ToolInvocation } from './model/config.js';
import type { TreeEntry } from './model/types.js';

/** 给 webview 的一行：父目录 + 按列定义格式化好的单元格文本。 */
export interface SubtreeRow {
	readonly name: string;
	readonly path: string;
	readonly isDirectory: boolean;
	/** 父目录：拖放落到文件行上时，目标目录取它的父目录。 */
	readonly parentPath: string;
	/** 按当前列定义格式化好的文本，前端直接摆放。 */
	readonly cells: Readonly<Record<string, string>>;
}

/** 读一层目录的结果：行 + 原始条目（排序重排用）+ 可选错误。 */
export interface SubtreeLevelResult {
	readonly rows: readonly SubtreeRow[];
	readonly entries: readonly TreeEntry[];
	readonly error?: string;
}

/** 工具按某个目标条目展开后的最终执行计划（命令/参数/模式 + 工作目录）。 */
export interface PlannedTool {
	readonly invocation: ToolInvocation;
	readonly cwd: string;
}
