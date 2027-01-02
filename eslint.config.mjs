import tseslint from 'typescript-eslint';

const forbidNonUseCaseParentImport = {
	regex: '^(?!(?:\\.\\./)+(?:shared|adapters|composition)(?:/|$))(?:\\.\\./)+.+$',
	message: '§9.3：只有用例层（use-cases.ts 或 use-cases/ 目录）可以经对方 index.js 跨业务组合；model/dto/errors/index/端口等其它文件不得跨包导入',
};

const allowUseCasesParentImport = {
	regex: '^(?!(?:\\.\\./)+(?:shared(?:/|$)|adapters(?:/|$)|composition(?:/|$)|[^/]+/index\\.js$))(?:\\.\\./)+.+$',
	message: '§9.3：顶层 use-cases.ts 跨业务包只允许经对方 index.js 的公开出口，禁止深导入模型或用例实现；shared/ 只放最小原语',
};

function restrictedApplicationImports(parentImport) {
	const patterns = [
		{
			regex: '^(?:vscode)(?:/.*)?$',
			message: 'R5：核心层不得依赖 VS Code API，宿主能力必须经端口注入',
		},
		{
			regex: '^node:.*$',
			message: 'R5：核心层零 Node 运行时依赖；IO 与系统探测放到 adapters/outbound',
		},
		{
			regex: '^(?:express|fastify|koa|@fastify/[^/]+|@prisma/client|prisma|typeorm|knex|pg|better-sqlite3|sqlite3|nodemailer|axios|undici)(?:/.*)?$',
			message: 'R5：核心层不得依赖框架、数据库驱动、邮件或 HTTP 客户端',
		},
		{
			regex: '^(?:\\.\\./)+(?:adapters|composition)(?:/.*)?$',
			message: 'R1/R4/R5：核心层不得依赖 adapters 或 composition；请面向 application 的端口编程',
		},
	];
	if (parentImport) {
		patterns.push(parentImport);
	}
	patterns.push({
		regex: '^[^./].*$',
		message: 'R5：核心层只允许相对导入；不得导入 Node 内置模块、第三方包或宿主 API',
	});
	return ['error', {
		patterns,
	}];
}

function restrictedUiImports() {
	return ['error', {
		patterns: [
			{
				regex: '^(?:vscode)(?:/.*)?$',
				message: 'UI 层必须浏览器安全：不得依赖 VS Code API；宿主能力经页面消息契约或注入端口提供',
			},
			{
				regex: '^node:.*$',
				message: 'UI 层必须浏览器安全：不得依赖 Node 运行时内置模块',
			},
			{
				regex: '^(?:\\.\\./)+(?:adapters|composition)(?:/.*)?$',
				message: 'UI 层只依赖 browser-safe 的 application/shared 或业务包公开 index；不得直接依赖 adapters / composition',
			},
			{
				regex: '^[^./].*$',
				message: 'UI 层只允许相对导入；不得导入 Node 内置模块（含无前缀写法）、vscode 或第三方包',
			},
		],
	}];
}

export default tseslint.config(
	{
		ignores: [
			'out/**', 'dist/**', 'node_modules/**', 'tests/artifacts/**', '.WispkitView/**', 'ws/**', 'submodules/**',
			// DSH 插件是独立的 Cordis/浏览器 JS 运行时，不是 TS 工作区源码；自检脚本与探针同样不跑 TS ESLint。
			'src/adapters/inbound/dsh/**', 'packages/**', 'tests/dsh/**',
		],
	},
	...tseslint.configs.recommended,
	{
		// 旧 `src/test` 与历史宿主文件在旧规则下 `no-explicit-any: off`；迁移到 `tests/**`
		// 后保持同一宽松基线（测试使用大量部分 fake vscode 对象，`any` 只出现在测试夹具里）。
		files: ['src/**/*.ts', 'tests/**/*.ts'],
		rules: {
			'@typescript-eslint/no-explicit-any': 'off',
			'@typescript-eslint/explicit-module-boundary-types': 'off',
			'@typescript-eslint/no-unused-vars': ['error', {
				argsIgnorePattern: '^_',
				varsIgnorePattern: '^_',
			}],
			'curly': 'warn',
			'eqeqeq': 'warn',
			'no-throw-literal': 'warn',
			'semi': ['warn', 'always'],
		},
	},
	{
		files: ['src/application/**/*.ts'],
		extends: [tseslint.configs.strictTypeChecked],
		languageOptions: {
			parserOptions: {
				project: './tsconfig.json',
				tsconfigRootDir: import.meta.dirname,
			},
		},
		rules: {
			'no-console': 'error',
			'@typescript-eslint/no-explicit-any': 'error',
			'@typescript-eslint/no-require-imports': 'error',
			'@typescript-eslint/consistent-type-imports': ['error', { prefer: 'type-imports' }],
			'@typescript-eslint/restrict-template-expressions': ['error', { allowNumber: true }],
			'no-restricted-syntax': ['error',
				{
					selector: "Identifier[name='globalThis']",
					message: 'R5：核心层不得通过 globalThis 访问宿主/Node 全局（process、console、Buffer、fetch、require 等）；依赖必须经端口注入',
				},
			],
			'no-restricted-globals': ['error',
				{ name: 'process', message: 'R5：核心层不读取进程环境；配置由 composition/config.ts 注入' },
				{ name: 'global', message: 'R5：核心层不访问 Node 全局对象 global；依赖必须经端口注入' },
				{ name: 'console', message: 'R5：核心层不直接写控制台；输出由入站适配器呈现' },
				{ name: 'Buffer', message: 'R5：核心层不依赖 Node 运行时全局；二进制处理放到适配器' },
				{ name: '__dirname', message: 'R5：核心层不依赖 CommonJS 运行时全局' },
				{ name: '__filename', message: 'R5：核心层不依赖 CommonJS 运行时全局' },
				{ name: 'require', message: 'R5：核心层只使用 ESM 导入，并且不得加载技术依赖' },
				{ name: 'setTimeout', message: '§5.2：核心层不使用定时器式重试；重试由适配器或注入策略负责' },
				{ name: 'setInterval', message: '§5.2：核心层不使用定时器式重试；重试由适配器或注入策略负责' },
				{ name: 'setImmediate', message: '§5.2：核心层不使用定时器式重试；重试由适配器或注入策略负责' },
				{ name: 'fetch', message: 'R5：核心层不直接发起网络请求；外部访问经出站端口注入' },
			],
			'no-restricted-properties': ['error',
				{ object: 'process', property: 'env', message: 'R5：核心层禁止读取 process.env；配置必须由 composition 注入' },
			],
			'no-restricted-imports': restrictedApplicationImports(forbidNonUseCaseParentImport),
		},
	},
	{
		files: ['src/application/*/use-cases.ts'],
		rules: {
			'no-restricted-imports': restrictedApplicationImports(allowUseCasesParentImport),
		},
	},
	{
		// 嵌套 use-cases 的 ../model.js 等同包引用与 ../<他包>/ 在纯语法正则中无法可靠区分；跨包边界交给 depcruise 的跨包规则，ESLint 只保留技术依赖禁用项。
		files: ['src/application/*/use-cases/**/*.ts'],
		rules: {
			'no-restricted-imports': restrictedApplicationImports(null),
		},
	},
	{
		// shared 内部可以相对父级互引（例如 shared/media/parse.ts -> ../bytes.js）；跨出 shared 的边界由 depcruise 的 shared-no-business-rules 与跨包规则权威拦截。
		files: ['src/application/shared/**/*.ts'],
		rules: {
			'no-restricted-imports': restrictedApplicationImports(null),
		},
	},
	{
		// UI 层不是 Node 核心，但必须浏览器安全：禁止宿主 / Node 技术依赖与全局，只允许相对导入。
		files: ['src/ui/**/*.ts'],
		extends: [tseslint.configs.strictTypeChecked],
		languageOptions: {
			parserOptions: {
				project: './tsconfig.json',
				tsconfigRootDir: import.meta.dirname,
			},
		},
		rules: {
			'no-console': 'error',
			'@typescript-eslint/no-explicit-any': 'error',
			'@typescript-eslint/no-require-imports': 'error',
			'@typescript-eslint/consistent-type-imports': ['error', { prefer: 'type-imports' }],
			'@typescript-eslint/restrict-template-expressions': ['error', { allowNumber: true }],
			'no-restricted-syntax': ['error',
				{
					selector: "Identifier[name='globalThis']",
					message: 'UI 层必须浏览器安全：不得通过 globalThis 访问宿主 / Node 全局（Buffer、process 等）',
				},
			],
			'no-restricted-globals': ['error',
				{ name: 'process', message: 'UI 层必须浏览器安全：不得访问 process' },
				{ name: 'global', message: 'UI 层必须浏览器安全：不得访问 Node 全局对象 global' },
				{ name: 'Buffer', message: 'UI 层必须浏览器安全：不得依赖 Node Buffer；字节处理用 application/shared/bytes' },
				{ name: '__dirname', message: 'UI 层不依赖 CommonJS 运行时全局' },
				{ name: '__filename', message: 'UI 层不依赖 CommonJS 运行时全局' },
				{ name: 'require', message: 'UI 层只使用 ESM 相对导入' },
			],
			'no-restricted-imports': restrictedUiImports(),
		},
	},
	{
		files: ['media/compare.js', 'archive/selftest/extension.js', 'tools/acceptance/vscode-probe/extension.js'],
		rules: {
			'@typescript-eslint/no-require-imports': 'off',
			'@typescript-eslint/no-unused-vars': 'off',
		},
	},
	{
		// 手写浏览器脚本（shell / 面板）里的 `catch (_error)` 与 `_` 前缀占位参数沿用 TS 侧约定；
		// 真正未使用的局部变量仍按 error 处理。
		files: ['media/**/*.js'],
		ignores: ['media/compare.js'],
		rules: {
			'@typescript-eslint/no-unused-vars': ['error', {
				argsIgnorePattern: '^_',
				varsIgnorePattern: '^_',
				caughtErrors: 'none',
			}],
		},
	},
);
