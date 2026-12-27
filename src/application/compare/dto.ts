/**
 * 「对比浏览」两侧路径下拉候选的呈现 DTO。
 *
 * 纯数据：输入是资源树 store 与工作区列表，输出是可直接 JSON 给 webview 的分组。
 * 自定义资源管理里的**虚拟组**不可浏览，只作为 label 的层级前缀出现。
 * 注意：这里只放不依赖其它业务包类型的 DTO；`BuildLocationsInput` 因引用 resource-tree
 * 的 store / workspace 类型，放在 use-cases.ts（用例层才能跨包）。
 */

export type CompareLocationKind = 'common' | 'workspace' | 'resourceTree';

export interface CompareLocation {
	readonly label: string;
	/** 可浏览的真实路径；无法解析工作区占位符时为空字符串，前端置灰。 */
	readonly path: string;
	readonly description: string;
	readonly kind: CompareLocationKind;
}

export interface CompareLocationGroup {
	readonly title: string;
	readonly locations: readonly CompareLocation[];
}
