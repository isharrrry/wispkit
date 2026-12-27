/**
 * 「复用资源管理器右键菜单项」的可行范围，按**执行方式**分三类：
 *
 * - `native`：**Wispkit 自己实现**的文件操作（剪切/复制/粘贴/重命名/删除/新建/比较）。
 *   之所以不能复用内置命令：`filesExplorer.rename`、`explorer.newFile`、`filesExplorer.paste`
 *   这些**不接受 URI 参数**，它们只作用于「资源管理器里当前选中的条目」—— 传进去的 uri 会被
 *   忽略，于是按钮看起来在操作子树表格里的条目，实际动的是资源管理器里的东西。
 *   这一层必须自己做，对象才可能是「子树表格的选中项」。
 * - `builtin`：**接受 URI 参数**的内置命令（复制路径 / 在资源管理器中显示 / 在终端打开…）。
 *   这部分可以安全地 `executeCommand(id, uri)`。它们不在任何扩展的 contributes 里，
 *   所以只能手工维护白名单，执行前用 `commands.getCommands(true)` 校验，不存在的直接消失。
 * - `extension`：已安装扩展 `contributes.menus['explorer/context']` 里贡献的命令 ——
 *   扩展自己声明的，收集到就能调；标题缺失时做本地化解析或派生，**绝不显示原始 command id**。
 */

import type { SystemTerminalOption } from '../../shared/system-terminal.js';
import { translate, type Locale } from '../../shared/i18n/index.js';

export type CommandGroup = 'clipboard' | 'edit' | 'path' | 'navigate' | 'compare' | 'extension' | 'other';

/**
 * 操作区里分组的先后顺序（同组之间会画分隔线）。
 *
 * 顺序对齐资源管理器的右键习惯：**先打开类，再路径，再剪贴板，最后才是改动类**。
 * 资源管理器里破坏性操作（重命名 / 删除）永远在最下面，子树也必须一样 ——
 * 把删除放在第一组的老顺序，误点的代价太大。
 */
export const COMMAND_GROUP_ORDER: readonly CommandGroup[] = [
	'navigate',
	'path',
	'clipboard',
	'edit',
	'compare',
	'extension',
	'other',
];

/** 「系统终端打开」的命令 id —— 宿主要给它挂平台相关的子项，前端据 `children` 渲染二级菜单。 */
export const SYSTEM_TERMINAL_COMMAND_ID = 'wispkit.subtree.systemTerminal';

export const COMMAND_GROUP_LABELS: Readonly<Record<CommandGroup, string>> = {
	clipboard: '剪贴板',
	edit: '编辑',
	path: '路径',
	navigate: '导航',
	compare: '比较',
	extension: '扩展提供',
	other: '其他',
};

export type CommandKind = 'builtin' | 'native' | 'extension';

/**
 * 命令对「子树表格选中项」的要求 —— 前端据此置灰（不是按命令存不存在）。
 *
 * - `any`    ：任意选中，含多选。
 * - `single` ：恰好选中一个。
 * - `folders`：选中的必须**全是文件夹**。未选中时视为「操作根目录」，仍然可用。
 * - `files`  ：选中的必须**全是文件**（`vscode.open` 之类只对文件有意义的命令）。
 * - `two`    ：恰好选中两个（比较）。
 */
export type CommandAppliesTo = 'any' | 'single' | 'folders' | 'files' | 'two';

/**
 * 二级菜单项。目前只有「系统终端打开」用：同样是"在这个目录里开终端"，
 * 但终端种类由平台决定，平铺会让 Windows 上多出四条占位很重的同级项。
 */
export interface CommandChild {
	/** 执行时原样回传给宿主，宿主据此选启动方式（如 `windows-powershell-admin`）。 */
	readonly id: string;
	readonly label: string;
	readonly description?: string;
}

export interface ExplorerCommand {
	readonly id: string;
	readonly label: string;
	readonly kind: CommandKind;
	/** `builtin` / `native` 之外，是贡献它的扩展 id。 */
	readonly source: string;
	/** 右侧操作区里的分组。 */
	readonly group: CommandGroup;
	/** 图标名，对应页面里内联 SVG sprite 的 `wispkit-icon-<name>`。 */
	readonly icon: string;
	readonly appliesTo: CommandAppliesTo;
	/** 置灰时作为 `title` 告诉用户为什么不能用。 */
	readonly disabledReason?: string;
	/** 有子项时前端渲染二级菜单，本身不再直接执行。 */
	readonly children?: readonly CommandChild[];
	/**
	 * 分组显示名。只有扩展命令有 —— 前端据此把 `extension` 组再按扩展拆开，
	 * 否则所有扩展的命令会挤在一个「扩展提供」标题下，看不出哪条来自谁。
	 */
	readonly groupLabel?: string;
}

export interface ExtensionContribution {
	readonly id: string;
	readonly packageJson: unknown;
	/** 该扩展 nls 文件的内容（当前 locale，英文主版兜底），用于解析 `%key%` 占位符标题。 */
	readonly nls?: Readonly<Record<string, string>>;
}

/**
 * Wispkit 自己实现的文件操作。id 前缀 `wispkit.subtree.` —— 前端看到这个 kind
 * 就走 `wispkit.subtree.fileAction` 消息，由宿主用 `workspace.fs` 执行。
 */
export const NATIVE_FILE_COMMANDS: readonly ExplorerCommand[] = [
	// ── 导航（打开类）───────────────────────────────────────────────────
	// 这几条**必须自己做**，不能搭白名单里的同名内置命令：
	//   · `openInTerminal` 不是内置命令，是「Open in Terminal」扩展贡献的 —— 没装就消失；
	//   · `vscode.openFolder` 只传 uri 时会弹窗问「是否在新窗口打开」，与标签不符；
	//   · `vscode.open` 在部分版本里对「文件已被删除」只静默返回，
	//     自己走 `openPathWithSystem` 才能把失败变成一个可看见的错误；
	//   · 系统资源管理器要打开**目录本身**，而内置 `revealFileInOS` 是
	//     「在父目录里定位选中该文件」—— 语义是反的。
	{
		id: 'wispkit.subtree.openDefault', label: '用默认应用打开', kind: 'native', source: 'wispkit', group: 'navigate', icon: 'open',
		appliesTo: 'files', disabledReason: '文件夹请用「在 VS Code 中打开」',
	},
	{
		id: 'wispkit.subtree.openInVSCode', label: '在 VS Code 中打开', kind: 'native', source: 'wispkit', group: 'navigate', icon: 'folder-open',
		appliesTo: 'single', disabledReason: '请在子树里选中一个文件夹',
	},
	{
		id: 'wispkit.subtree.openInSystemExplorer', label: '在系统资源管理器中打开', kind: 'native', source: 'wispkit', group: 'navigate', icon: 'reveal',
		appliesTo: 'single', disabledReason: '请在子树里选中一个条目',
	},
	{
		id: 'wispkit.subtree.openInTerminal', label: '在内置终端打开', kind: 'native', source: 'wispkit', group: 'navigate', icon: 'terminal',
		appliesTo: 'single', disabledReason: '请在子树里选中一个条目',
	},
	// 子项（cmd / PowerShell / 管理员…）由宿主按平台填进 `children`，
	// 不写死在这里：终端种类随平台变化，写死会让 macOS / Linux 上出现点不动的项。
	{
		id: SYSTEM_TERMINAL_COMMAND_ID, label: '系统终端打开', kind: 'native', source: 'wispkit', group: 'navigate', icon: 'terminal',
		appliesTo: 'single', disabledReason: '请在子树里选中一个条目',
	},

	// ── 剪贴板 ──────────────────────────────────────────────────────────
	{ id: 'wispkit.subtree.cut', label: '剪切', kind: 'native', source: 'wispkit', group: 'clipboard', icon: 'cut', appliesTo: 'any' },
	{ id: 'wispkit.subtree.copy', label: '复制', kind: 'native', source: 'wispkit', group: 'clipboard', icon: 'copy', appliesTo: 'any' },
	{
		id: 'wispkit.subtree.paste', label: '粘贴', kind: 'native', source: 'wispkit', group: 'clipboard', icon: 'paste',
		appliesTo: 'folders', disabledReason: '粘贴需要一个文件夹作为目标（选中文件时请改选它所在的文件夹）',
	},

	// ── 编辑（新建 → 重命名 → 删除，破坏性放最后，与资源管理器一致）─────
	{
		id: 'wispkit.subtree.newFile', label: '新建文件', kind: 'native', source: 'wispkit', group: 'edit', icon: 'new-file',
		appliesTo: 'folders', disabledReason: '新建文件需要选中一个文件夹（或取消选中，作用于根目录）',
	},
	{
		id: 'wispkit.subtree.newFolder', label: '新建文件夹', kind: 'native', source: 'wispkit', group: 'edit', icon: 'new-folder',
		appliesTo: 'folders', disabledReason: '新建文件夹需要选中一个文件夹（或取消选中，作用于根目录）',
	},
	{
		id: 'wispkit.subtree.rename', label: '重命名', kind: 'native', source: 'wispkit', group: 'edit', icon: 'rename',
		appliesTo: 'single', disabledReason: '重命名一次只能作用于一个条目',
	},
	{
		id: 'wispkit.subtree.moveTo', label: '移动到…', kind: 'native', source: 'wispkit', group: 'edit', icon: 'move',
		appliesTo: 'any', disabledReason: '请先在子树里选中要移动的条目',
	},
	{ id: 'wispkit.subtree.delete', label: '删除', kind: 'native', source: 'wispkit', group: 'edit', icon: 'trash', appliesTo: 'any' },

	{
		id: 'wispkit.subtree.compare', label: '比较所选', kind: 'native', source: 'wispkit', group: 'compare', icon: 'compare',
		appliesTo: 'two', disabledReason: '比较需要恰好选中两个文件',
	},
];

/**
 * 内置命令白名单 —— **只收录接受 URI 参数的那些**。
 *
 * 标签是中文的（内置命令没有可本地化的标题可用）。这里刻意不含
 * `filesExplorer.*` / `explorer.newFile` / `explorer.newFolder` / `compareSelected`：
 * 它们忽略传入的 uri、只作用于资源管理器选中项，已由 `NATIVE_FILE_COMMANDS` 取代。
 *
 * 也不含 `vscode.open`：它已被 `wispkit.subtree.openDefault` 取代 —— 内置命令要先过
 * `getCommands(true)` 校验，缺失时整条静默消失；自己实现则失败也能报出来。
 */
export const BUILTIN_EXPLORER_COMMANDS: readonly ExplorerCommand[] = [
	{ id: 'copyFilePath', label: '复制绝对路径', kind: 'builtin', source: 'builtin', group: 'path', icon: 'link', appliesTo: 'any' },
	{ id: 'copyRelativeFilePath', label: '复制相对路径', kind: 'builtin', source: 'builtin', group: 'path', icon: 'link', appliesTo: 'any' },

	{
		id: 'revealInExplorer', label: '在资源管理器中显示', kind: 'builtin', source: 'builtin', group: 'navigate', icon: 'reveal',
		appliesTo: 'single', disabledReason: '请在子树里选中一个条目',
	},
	{
		id: 'revealFileInOS', label: '在系统文件管理器中显示', kind: 'builtin', source: 'builtin', group: 'navigate', icon: 'reveal',
		appliesTo: 'single', disabledReason: '请在子树里选中一个条目',
	},
];

function readRecord(value: unknown): Record<string, unknown> | undefined {
	return typeof value === 'object' && value !== null && !Array.isArray(value)
		? value as Record<string, unknown>
		: undefined;
}

function readContributes(packageJson: unknown): Record<string, unknown> | undefined {
	return readRecord(readRecord(packageJson)?.contributes);
}

/**
 * 该扩展是否贡献了 `explorer/context` 菜单项 —— 决定要不要为它读 `package.nls.json`
 * （读文件是异步 IO，只对真正可能贡献命令的扩展做）。
 */
export function hasExplorerContextMenu(packageJson: unknown): boolean {
	const contributes = readContributes(packageJson);
	if (!contributes) {
		return false;
	}
	const menu = readRecord(contributes.menus)?.['explorer/context'];
	return Array.isArray(menu) && menu.length > 0;
}

/**
 * 从 command id 派生人类可读名称：
 * `typescript.findAllFileReferences` → `Find All File References`。
 *
 * 这是**最后一道兜底** —— 任何情况下都不能把原始 command id 当成标题显示。
 */
export function humanizeCommandId(id: string): string {
	const trimmed = id.trim();
	if (!trimmed) {
		return '未命名命令';
	}

	const tail = trimmed.includes('.') ? trimmed.slice(trimmed.lastIndexOf('.') + 1) : trimmed;
	const words = tail
		.replace(/[_-]+/g, ' ')
		.replace(/([a-z0-9])([A-Z])/g, '$1 $2')
		.replace(/([A-Z]+)([A-Z][a-z])/g, '$1 $2')
		.replace(/\s+/g, ' ')
		.trim();

	if (!words) {
		return trimmed;
	}
	// 逐词首字母大写（`weird_id-here` → `Weird Id Here`）；已经是全大写的缩写（HTTP）保持原样
	return words
		.split(' ')
		.map(word => word.charAt(0).toUpperCase() + word.slice(1))
		.join(' ');
}

/**
 * 用 id 的**全部段**派生（去掉第一段发布者名）：
 * `wispkit.subtree.open` → `Subtree Open`、`wispkit.wispkitView.open` → `Wispkit View Open`。
 *
 * 为什么需要它：三个命令的末段都叫 `open`，只取末段会得到三个一模一样的「Open」，
 * 界面上根本分不出哪个是「浏览子树」。同一扩展内标题撞车时用这个补足区分度。
 */
export function humanizeCommandIdFull(id: string): string {
	const trimmed = id.trim();
	if (!trimmed) {
		return '未命名命令';
	}
	const segments = trimmed.split('.').filter(segment => segment.length > 0);
	// 首段是发布者名（`wispkit` / `typescript`），对用户没有意义，去掉；
	// 只剩一段时保留，否则会派生出空标题
	const useful = segments.length > 1 ? segments.slice(1) : segments;
	const words = useful
		.join(' ')
		.replace(/[_-]+/g, ' ')
		.replace(/([a-z0-9])([A-Z])/g, '$1 $2')
		.replace(/([A-Z]+)([A-Z][a-z])/g, '$1 $2')
		.replace(/\s+/g, ' ')
		.trim();
	if (!words) {
		return humanizeCommandId(id);
	}
	return words
		.split(' ')
		.map(word => word.charAt(0).toUpperCase() + word.slice(1))
		.join(' ');
}

/**
 * 扩展 nls 文件的读取顺序：先当前 UI 语言，再回退英文主版。
 * VS Code 的扩展清单在 `Extension.packageJSON` 里保留 `%key%` 原文，所以这里自己按 locale 解析。
 */
export function nlsFileCandidates(language: string): readonly string[] {
	const normalized = language.trim().toLowerCase();
	return normalized && normalized !== 'en'
		? [`package.nls.${normalized}.json`, 'package.nls.json']
		: ['package.nls.json'];
}

/**
 * 由 command id 推它**可能**对应的 nls key。
 *
 * 各扩展给命令起 nls key 的习惯并不统一：VS Code 内置扩展多用
 * `command.<去掉发布者的 id>.title`，有的扩展用 `<id>.title`，也有直接用 id 当 key 的。
 * 清单里的 `%key%` 命中不了时，按这几种形态再试一遍 —— 比直接放弃、退化成派生名要准得多。
 */
export function nlsKeyCandidates(id: string): readonly string[] {
	const trimmed = id.trim();
	if (!trimmed) {
		return [];
	}
	const dot = trimmed.indexOf('.');
	const withoutPublisher = dot >= 0 ? trimmed.slice(dot + 1) : trimmed;
	const tail = trimmed.includes('.') ? trimmed.slice(trimmed.lastIndexOf('.') + 1) : trimmed;
	return [
		`command.${withoutPublisher}.title`,
		`${withoutPublisher}.title`,
		`command.${withoutPublisher}`,
		`${trimmed}.title`,
		trimmed,
		`command.${tail}.title`,
	];
}

/** 先按候选 key 精确查，再按后缀宽松查（`...subtree.open.title` 这类带前缀的 key）。 */
function lookupNlsById(nls: Readonly<Record<string, string>> | undefined, id: string): string | undefined {
	if (!nls) {
		return undefined;
	}
	for (const key of nlsKeyCandidates(id)) {
		const value = nls[key];
		if (typeof value === 'string' && value.trim()) {
			return value.trim();
		}
	}

	const dot = id.indexOf('.');
	const withoutPublisher = dot >= 0 ? id.slice(dot + 1) : id;
	const suffixes = [`.${withoutPublisher}.title`, `.${withoutPublisher}`];
	for (const [key, value] of Object.entries(nls)) {
		if (typeof value !== 'string' || !value.trim()) {
			continue;
		}
		if (suffixes.some(suffix => key.endsWith(suffix))) {
			return value.trim();
		}
	}
	return undefined;
}

/**
 * 解析命令标题。三种情况依次处理：
 *
 * 1. 正常标题（可能带 `Wispkit: 前缀`）→ 去掉前缀直接用。
 * 2. `%key%` 本地化占位符 → 查该扩展的 `package.nls.json`；查不到再按 command id
 *    推几种常见的 key 形态；仍然没有就用**由 id 派生的名称**。
 * 3. 没有 title → 由 id 派生的名称。
 *
 * 第 2 步的派生态**刻意用 id 而不是 nls key**：key 常常是 `command.subtree.open.title`
 * 这种，派生出来只剩一个「Title」，比 id 派生的「Open」更没信息量；这是界面上出现
 * 一堆无意义短名的直接原因。
 *
 * 实测案例：typescript-language-features 的 `package.json` 里
 * `{"command":"typescript.findAllFileReferences","title":"%typescript.findAllFileReferences%"}`
 * —— 不解析就会在界面上显示成 command id。
 */
export function resolveCommandLabel(title: unknown, id: string, nls?: Readonly<Record<string, string>>): string {
	if (typeof title === 'string' && title.trim()) {
		const raw = title.trim();
		const placeholder = /^%(.*)%$/.exec(raw);
		if (!placeholder) {
			// `Wispkit: 做点事` → `做点事`；没有分类前缀时原样返回
			return stripCategoryPrefix(raw) || humanizeCommandId(id);
		}

		const key = placeholder[1]?.trim() ?? '';
		const localized = key ? nls?.[key] : undefined;
		if (typeof localized === 'string' && localized.trim()) {
			return stripCategoryPrefix(localized.trim());
		}
		return lookupNlsById(nls, id) ?? humanizeCommandId(id);
	}

	return lookupNlsById(nls, id) ?? humanizeCommandId(id);
}

/** 去掉 `分类: 标题` 里的分类；标题本身只含一个词时保留原样。 */
function stripCategoryPrefix(raw: string): string {
	return raw.replace(/^[^:：]*[:：]\s*/, '').trim();
}

function rawCommandTitle(contributes: Record<string, unknown>, id: string): unknown {
	const commands = contributes.commands;
	if (!Array.isArray(commands)) {
		return undefined;
	}
	for (const item of commands) {
		const record = readRecord(item);
		if (record?.command === id) {
			return record.title;
		}
	}
	return undefined;
}

/** `%key%` 占位符取值；不是占位符就原样返回。取不到返回空串。 */
function resolveTitlePlaceholder(raw: string, nls?: Readonly<Record<string, string>>): string {
	const placeholder = /^%(.*)%$/.exec(raw.trim());
	if (!placeholder) {
		return raw.trim();
	}
	const key = placeholder[1]?.trim() ?? '';
	return (key ? nls?.[key]?.trim() : undefined) ?? '';
}

/**
 * 扩展的分组显示名：`displayName`（可能也是 `%key%`）→ `name` → 扩展 id。
 * 前端拿它当「扩展提供」子分组的标题，所以这里必须解析成人类可读的名称。
 */
export function resolveExtensionDisplayName(
	packageJson: unknown,
	id: string,
	nls?: Readonly<Record<string, string>>,
): string {
	const pkg = readRecord(packageJson);
	const displayName = typeof pkg?.displayName === 'string' ? resolveTitlePlaceholder(pkg.displayName, nls) : '';
	if (displayName) {
		return displayName;
	}
	const name = typeof pkg?.name === 'string' ? pkg.name.trim() : '';
	return name || id;
}

/**
 * 收集 `explorer/context` 里所有被贡献的命令，叠加自研命令与内置白名单。
 * 同 id 时以**先出现的**为准（native → builtin → extension）。
 */
export function collectExplorerCommands(extensions: readonly ExtensionContribution[]): ExplorerCommand[] {
	const collected: ExplorerCommand[] = [...NATIVE_FILE_COMMANDS, ...BUILTIN_EXPLORER_COMMANDS];
	const seen = new Set(collected.map(command => command.id));

	for (const extension of extensions) {
		const contributes = readContributes(extension.packageJson);
		if (!contributes) {
			continue;
		}
		const explorerMenu = readRecord(contributes.menus)?.['explorer/context'];
		if (!Array.isArray(explorerMenu)) {
			continue;
		}

		const groupLabel = resolveExtensionDisplayName(extension.packageJson, extension.id, extension.nls);
		const contributed: ExplorerCommand[] = [];

		for (const item of explorerMenu) {
			const command = readRecord(item)?.command;
			if (typeof command !== 'string' || !command.trim() || seen.has(command)) {
				continue;
			}
			seen.add(command);
			contributed.push({
				id: command,
				// 扩展贡献的命令保留原作者语言，标题缺失/未本地化时做派生，不给 command id
				label: resolveCommandLabel(rawCommandTitle(contributes, command), command, extension.nls),
				kind: 'extension',
				source: extension.id,
				group: 'extension',
				icon: 'extension',
				// 扩展命令自己决定要不要 uri；只要选中了东西就允许试，失败会可见地报错
				appliesTo: 'any',
				groupLabel,
			});
		}

		// 同一个扩展里标题撞车时补足区分度：`wispkit.subtree.open` / `wispkit.graph3d.open`
		// 派生出来都是「Open」，不区分就没法选。用完整 id 派生（去掉发布者段）即可分开。
		const labelCounts = new Map<string, number>();
		for (const command of contributed) {
			labelCounts.set(command.label, (labelCounts.get(command.label) ?? 0) + 1);
		}
		for (const command of contributed) {
			const duplicated = (labelCounts.get(command.label) ?? 0) > 1;
			collected.push(duplicated ? { ...command, label: humanizeCommandIdFull(command.id) } : command);
		}
	}

	return collected;
}

/**
 * 过滤掉当前 VS Code 里**确实不存在**的内置命令。
 *
 * - `builtin`：严格过滤，因为内置 id 随版本变动。
 * - `native`：我们自己注册的，永不过滤。
 * - `extension`：**不能**这样筛 —— 扩展可能还没激活，此时 `getCommands` 里没有，
 *   一旦激活就能用；这类命令在执行时再校验并可见地失败。
 *
 * 同一 label 只留第一条存活的（防止白名单里出现同义重复项）。
 */
export function filterAvailableCommands(
	commands: readonly ExplorerCommand[],
	available: ReadonlySet<string>,
): ExplorerCommand[] {
	const usedLabels = new Set<string>();
	const result: ExplorerCommand[] = [];

	for (const command of commands) {
		if (command.kind === 'builtin') {
			if (!available.has(command.id) || usedLabels.has(command.label)) {
				continue;
			}
			usedLabels.add(command.label);
		}
		result.push(command);
	}

	return result;
}

/** 一个渲染分组。`key` 全局唯一（扩展分组用 `extension:<id>`），前端拿它做 DOM 标识。 */
export interface CommandGroupBucket {
	readonly group: CommandGroup;
	readonly key: string;
	readonly label: string;
	readonly commands: ExplorerCommand[];
}

/**
 * 按 `COMMAND_GROUP_ORDER` 归组，空组直接丢掉（界面上不留空标题）。
 *
 * `extension` 组会**再按扩展拆开**：所有扩展的命令挤在一个「扩展提供」标题下时，
 * 根本看不出哪条来自谁。拆开后每组标题就是扩展的显示名。
 *
 * 不给 `locale` 时标题保持中文原文（测试与纯逻辑调用用这个行为）。
 */
export function groupCommands(commands: readonly ExplorerCommand[], locale?: Locale): CommandGroupBucket[] {
	const buckets = new Map<string, ExplorerCommand[]>();
	const order: string[] = [];

	for (const command of commands) {
		const key = command.group === 'extension' && command.source ? `extension:${command.source}` : command.group;
		const bucket = buckets.get(key);
		if (bucket) {
			bucket.push(command);
		} else {
			buckets.set(key, [command]);
			order.push(key);
		}
	}

	const sorted: string[] = [];
	for (const group of COMMAND_GROUP_ORDER) {
		if (group !== 'extension') {
			if (buckets.has(group)) {
				sorted.push(group);
			}
			continue;
		}
		// 扩展分组按命令出现的顺序排在「扩展提供」的位置上
		for (const key of order) {
			if (key.startsWith('extension:')) {
				sorted.push(key);
			}
		}
	}
	// 兜底：理论上不会有落单的 key，真有也不能静默丢掉
	for (const key of order) {
		if (!sorted.includes(key)) {
			sorted.push(key);
		}
	}

	return sorted.map(key => {
		const bucket = buckets.get(key) as ExplorerCommand[];
		const group = key.startsWith('extension:') ? 'extension' as CommandGroup : key as CommandGroup;
		return { group, key, label: groupLabelFor(group, key, bucket, locale), commands: bucket };
	});
}

function groupLabelFor(
	group: CommandGroup,
	key: string,
	commands: readonly ExplorerCommand[],
	locale?: Locale,
): string {
	const custom = commands[0]?.groupLabel;
	if (custom) {
		return custom;
	}
	if (key.startsWith('extension:')) {
		return key.slice('extension:'.length);
	}
	const chinese = COMMAND_GROUP_LABELS[group];
	return locale ? translate(locale, chinese) : chinese;
}

/**
 * 把 `native` / `builtin` 命令上写死的中文词条翻译成目标语言。
 *
 * `extension` 命令**不翻**：它们的标题来自各自扩展的 nls，已经是用户的语言，
 * 再拿中文查表只会查不到、反而把正确标题覆盖掉。
 */
export function localizeCommands(commands: readonly ExplorerCommand[], locale: Locale): ExplorerCommand[] {
	return commands.map(command => {
		if (command.kind === 'extension') {
			return command;
		}
		const children = command.children?.map(child => ({
			...child,
			label: translate(locale, child.label),
			...(child.description === undefined ? {} : { description: translate(locale, child.description) }),
		}));
		return {
			...command,
			label: translate(locale, command.label),
			...(command.disabledReason === undefined ? {} : { disabledReason: translate(locale, command.disabledReason) }),
			...(children === undefined ? {} : { children }),
		};
	});
}

/** 选中项的形状 —— 判断命令适不适用只需要这两个事实。 */
export interface SelectionShape {
	readonly count: number;
	readonly directoryCount: number;
	/** 有没有「选中项的类型」还不确定的条目（例如它已从树里消失）。 */
	readonly unknown: boolean;
}

/**
 * 命令对当前选中项是否适用。这是**唯一**的置灰判据，前端与测试共用。
 *
 * `folders` 在**未选中**时返回 true：没有选中就是「操作根目录」，
 * 否则首屏（还没点任何条目）连新建文件都用不了。
 */
export function isCommandApplicable(command: ExplorerCommand, selection: SelectionShape): boolean {
	if (selection.unknown) {
		return false;
	}

	switch (command.appliesTo) {
		case 'any':
			return selection.count > 0;
		case 'single':
			return selection.count === 1;
		case 'two':
			return selection.count === 2;
		case 'folders':
			return selection.count === 0 || (selection.directoryCount === selection.count && selection.count > 0);
		case 'files':
			return selection.count > 0 && selection.directoryCount === 0;
		default:
			return false;
	}
}

/**
 * 给「系统终端打开」挂上当前平台的子项。
 *
 * 子项不写进命令表：终端种类随平台变（Windows 四种、macOS / Linux 各一种），
 * 写死会让别的平台上出现点不动的项。平台一个都没有时整条命令去掉 ——
 * 展开后空白的菜单比没有更糟。
 */
export function withSystemTerminalChildren(
	commands: readonly ExplorerCommand[],
	options: readonly SystemTerminalOption[],
): ExplorerCommand[] {
	const children: CommandChild[] = options.map(option => ({
		id: option.kind,
		label: option.label,
		description: option.description,
	}));
	return commands
		.filter(command => command.id !== SYSTEM_TERMINAL_COMMAND_ID || children.length > 0)
		.map(command => (command.id === SYSTEM_TERMINAL_COMMAND_ID ? { ...command, children } : command));
}
