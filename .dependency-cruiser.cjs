/**
 * 架构树（application / adapters / composition / ui，加多宿主入口）的目录级边界。
 *
 * Phase B 起旧 src/<domain> / 旧根 provider / 旧 shim 已全部删除，门禁扫描整个 src：
 *   depcruise src --config .dependency-cruiser.cjs
 *
 * 与规范示例的差异（用户已裁决）：§10.1 示例禁止一切经对方 index.ts 的跨包导入，
 * 与本项目「业务包默认自治，确有用例层跨业务组合时才可经对方 index.ts 公开出口」
 * 冲突。这里把跨业务依赖限制为：只有用例层（use-cases.ts 或 use-cases/ 目录）
 * 可以依赖其它业务包的 index.ts；其它文件连对方 index.ts 也不得依赖，更不能深导入。
 */
module.exports = {
	forbidden: [
		{
			name: 'core-no-adapters-or-composition',
			severity: 'error',
			comment: 'R1/R4/R5：核心层不得依赖适配器与组合根',
			from: { path: '^src/application/' },
			to: { path: '^src/(adapters|composition)/' },
		},
		{
			name: 'core-no-node-builtins',
			severity: 'error',
			comment: 'R5：核心层零 Node 运行时依赖。dependency-cruiser 将 node:fs、node:child_process、fs/promises 等解析为内置模块（dependencyTypes 含 core），不能用 node: 前缀路径匹配',
			from: { path: '^src/application/' },
			to: { dependencyTypes: ['core'] },
		},
		{
			name: 'core-no-external-runtime',
			severity: 'error',
			comment: 'R5：核心层不依赖任何真实安装的外部包（任意层级的 node_modules/，解析结果可能是相对或绝对路径）；Node 内置模块由 core-no-node-builtins 拦截',
			from: { path: '^src/application/' },
			to: { path: '(?:^|/)node_modules/' },
		},
		{
			name: 'adapters-only-via-core-index',
			severity: 'error',
			comment: 'R3：适配器只实现 application 的公开端口/DTO，不深入业务包内部文件',
			from: { path: '^src/adapters/' },
			to: {
				path: '^src/application/[^/]+/',
				pathNot: ['^src/application/[^/]+/index\\.ts$', '^src/application/shared/'],
			},
		},
		{
			name: 'inbound-no-outbound',
			severity: 'error',
			comment: '§4.1：入站适配器不得直接依赖出站实现',
			from: { path: '^src/adapters/inbound/' },
			to: { path: '^src/adapters/outbound/' },
		},
		{
			name: 'only-composition-composes-adapters',
			severity: 'error',
			comment: 'R4 修订：适配器之间可按方向互引（domain helper、outbound system 共享等），composition 与宿主入口也可装配适配器；但 application 与 ui 不得 import 适配器实现。EX-01 多宿主薄入口：main.ts / vscode entry.ts 可 import adapters + composition',
			from: { path: ['^src/application/', '^src/ui/'] },
			to: { path: '^src/adapters/' },
		},
		{
			name: 'adapters-no-composition',
			severity: 'error',
			comment: '§4.1：适配器不得反向依赖组合根；EX-01 唯一破例：VS Code 多宿主薄入口 entry.ts 允许 import composition（只做类型导入 + 组合根委托）',
			from: { path: '^src/(application|adapters)/', pathNot: '^src/adapters/inbound/vscode/entry\\.ts$' },
			to: { path: '^src/composition/' },
		},
		{
			name: 'core-no-ui',
			severity: 'error',
			comment: 'R4/R5：application 核心不得依赖 ui 呈现层',
			from: { path: '^src/application/' },
			to: { path: '^src/ui/' },
		},
		{
			name: 'ui-no-vscode',
			severity: 'error',
			comment: 'UI 层浏览器安全：不得依赖 VS Code API',
			from: { path: '^src/ui/' },
			to: { path: '^vscode(?:/|$)' },
		},
		{
			name: 'ui-no-vscode-typings',
			severity: 'error',
			comment: 'UI 层浏览器安全：不得依赖 @types/vscode（即使只经类型解析也不允许）',
			from: { path: '^src/ui/' },
			to: { path: '/node_modules/@types/vscode/' },
		},
		{
			name: 'ui-no-node-builtins',
			severity: 'error',
			comment: 'UI 层浏览器安全：不得依赖任何 Node 内置模块',
			from: { path: '^src/ui/' },
			to: { dependencyTypes: ['core'] },
		},
		{
			name: 'ui-no-external-runtime',
			severity: 'error',
			comment: 'UI 层浏览器安全：不得依赖任何真实安装的外部包',
			from: { path: '^src/ui/' },
			to: { path: '(?:^|/)node_modules/' },
		},
		{
			name: 'ui-no-adapters-or-composition',
			severity: 'error',
			comment: 'UI 层只依赖 browser-safe 的 application/shared 或业务包公开 index，不得直接依赖 adapters / composition',
			from: { path: '^src/ui/' },
			to: { path: '^src/(adapters|composition)/' },
		},
		{
			name: 'ui-only-via-application-public',
			severity: 'error',
			comment: 'UI 层只能经业务包 index.ts 或 application/shared 使用核心，不得深导入业务包内部文件',
			from: { path: '^src/ui/' },
			to: {
				path: '^src/application/[^/]+/',
				pathNot: ['^src/application/[^/]+/index\\.ts$', '^src/application/shared/'],
			},
		},
		{
			name: 'cross-package-deep-import',
			severity: 'error',
			comment: '用户裁决：禁止深导入其它业务包的模型、用例或内部实现；只有对方 index.ts 可被用例层依赖（是否允许由下一条规则限定）',
			from: { path: '^src/application/([^/]+)/' },
			to: {
				path: '^src/application/[^/]+/',
				pathNot: [
					'^src/application/$1/',
					'^src/application/[^/]+/index\\.ts$',
					'^src/application/shared/',
				],
			},
		},
		{
			name: 'cross-package-index-only-from-use-cases',
			severity: 'error',
			comment: '用户裁决：只有用例层（application/<pkg>/use-cases.ts 或 use-cases/ 目录下的文件）可以依赖其它业务包的 index.ts；model/dto/errors/index/端口等文件经对方 index.ts（含 index 转卖）一律禁止',
			from: {
				path: '^src/application/([^/]+)/(?!use-cases\\.ts$|use-cases/).+',
			},
			to: {
				path: '^src/application/[^/]+/index\\.ts$',
				pathNot: '^src/application/$1/',
			},
		},
		{
			name: 'shared-no-business-rules',
			severity: 'error',
			comment: '§9.4：shared 只放跨业务包最小无业务规则原语，不得反向依赖业务包',
			from: { path: '^src/application/shared/' },
			to: { path: '^src/application/(?!shared/)' },
		},
		{
			name: 'no-circular',
			severity: 'error',
			comment: 'R6/V3：出现循环依赖必须重构（shared 原语、端口倒置或调整用例归属）',
			from: {},
			to: { circular: true },
		},
	],
	options: {
		doNotFollow: { path: 'node_modules' },
		// DSH 适配器是独立发布的 Cordis/浏览器 JS（host/pure.js 在构建时才生成），不参与 TS 依赖图巡览。
		exclude: { path: '^src/adapters/inbound/dsh/' },
		tsPreCompilationDeps: true,
		tsConfig: { fileName: 'tsconfig.json' },
		enhancedResolveOptions: {
			exportsFields: ['exports'],
			conditionNames: ['import', 'require', 'node', 'default'],
		},
	},
};
