import { t } from '../../application/shared/i18n/index.js';
import type { LnkDetails } from '../../application/shell-link/index.js';
import type { PeDetails } from '../../application/executable/index.js';
import type { BinaryEditForm, BinarySection } from './page.js';

/**
 * 把解析结果翻译成属性页。纯函数：磁盘探测（目标是否存在）由调用方做完再传进来，
 * 这样这些文案与分组可以在没有 VS Code 的环境里单测。
 */

export interface PathProbe {
	readonly exists: boolean;
	readonly isDirectory: boolean;
}

export interface ShellLinkDescription {
	readonly subtitle: string;
	readonly sections: readonly BinarySection[];
	readonly notices: readonly string[];
	readonly form?: BinaryEditForm;
}

export interface ExecutableDescription {
	readonly subtitle: string;
	readonly sections: readonly BinarySection[];
	readonly notices: readonly string[];
}

const SHOW_COMMAND_NAMES: Record<number, string> = {
	1: '普通窗口',
	3: '最大化',
	7: '最小化',
};

function text(value: string | undefined): string {
	return value && value.trim() ? value : '—';
}

function yesNo(value: boolean): string {
	return value ? t('是') : t('否');
}

function fileTime(value: string | undefined): string {
	return value ? value.replace('T', ' ').replace(/(\.\d+)?Z$/, ' UTC') : '—';
}

/** LinkFlags 里为真的位，翻成人话，便于一眼看出这个 lnk 存了什么。 */
function flagLabels(details: LnkDetails): string[] {
	const flags = details.header.flags;
	const labels: string[] = [];
	if (flags.hasLinkTargetIDList) {
		labels.push(t('含目标 IDList'));
	}
	if (flags.hasLinkInfo) {
		labels.push(t('含 LinkInfo'));
	}
	if (flags.hasName) {
		labels.push(t('含名称'));
	}
	if (flags.hasRelativePath) {
		labels.push(t('含相对路径'));
	}
	if (flags.hasWorkingDir) {
		labels.push(t('含工作目录'));
	}
	if (flags.hasArguments) {
		labels.push(t('含启动参数'));
	}
	if (flags.hasIconLocation) {
		labels.push(t('含图标位置'));
	}
	if (flags.isUnicode) {
		labels.push(t('Unicode 字符串'));
	}
	if (flags.runAsUser) {
		labels.push(t('以管理员身份运行'));
	}
	return labels;
}

export function describeShellLink(
	details: LnkDetails,
	probe: PathProbe | undefined,
	options: { readonly allowEdit: boolean; readonly platform: string },
): ShellLinkDescription {
	const targetPath = details.targetPath ?? details.environmentTarget;
	const targetState = !probe
		? t('未探测')
		: probe.exists
			? (probe.isDirectory ? t('存在（文件夹）') : t('存在（文件）'))
			: t('不存在');

	const targetRows = [
		{ label: t('目标'), value: text(details.targetPath) },
		{ label: t('目标类别'), value: details.targetLooksLikeFolder ? t('文件夹') : t('文件') },
		{ label: t('目标状态'), value: targetState },
	];
	if (details.environmentTarget && details.environmentTarget !== details.targetPath) {
		targetRows.push({ label: t('环境变量目标'), value: details.environmentTarget });
	}
	if (details.networkPath) {
		targetRows.push({ label: t('网络路径'), value: details.networkPath });
	}
	targetRows.push(
		{ label: t('工作目录'), value: text(details.workingDirectory) },
		{ label: t('启动参数'), value: text(details.arguments) },
		{ label: t('图标位置'), value: text(details.iconLocation) },
		{ label: t('备注名称'), value: text(details.name) },
	);

	const headerRows = [
		{ label: t('头大小'), value: t('{size} 字节', { size: details.header.headerSize }) },
		{
			label: t('标志位'),
			value: flagLabels(details).join(t('、')) || '—',
		},
		{ label: t('文件属性'), value: `0x${details.header.fileAttributes.toString(16).toUpperCase()}` },
		{
			label: t('显示方式'),
			value: t('{name}（{code}）', {
				name: t(SHOW_COMMAND_NAMES[details.header.showCommand] ?? '未知'),
				code: details.header.showCommand,
			}),
		},
		{ label: t('文件大小'), value: t('{size} 字节', { size: details.header.fileSize }) },
		{ label: t('图标索引'), value: String(details.header.iconIndex) },
		{ label: t('创建时间'), value: fileTime(details.header.creationTime) },
		{ label: t('访问时间'), value: fileTime(details.header.accessTime) },
		{ label: t('修改时间'), value: fileTime(details.header.writeTime) },
	];
	if (details.volumeLabel) {
		headerRows.push({ label: t('卷标'), value: details.volumeLabel });
	}
	if (details.volumeSerialNumber) {
		headerRows.push({ label: t('卷序列号'), value: details.volumeSerialNumber });
	}
	if (details.machineId) {
		headerRows.push({ label: t('创建机器'), value: details.machineId });
	}

	const sections: BinarySection[] = [
		{ title: t('快捷方式'), rows: targetRows },
		{ title: t('头部字段'), rows: headerRows },
	];

	const notices: string[] = [];
	if (details.ignoredBlocks.length > 0) {
		notices.push(t('有 {count} 个未使用的数据块被跳过：{blocks}', {
			count: details.ignoredBlocks.length,
			blocks: details.ignoredBlocks.join(t('、')),
		}));
	}
	if (!details.targetPath && details.environmentTarget) {
		notices.push(t('没有绝对目标路径，只有带环境变量的目标；内部打开会失败，只能交给系统解析。'));
	}
	if (!details.targetPath && !details.environmentTarget) {
		notices.push(t('这个快捷方式里没有可读的目标路径（可能只存了目标 IDList）。'));
	}

	const form = options.allowEdit && options.platform === 'win32'
		? {
			note: t('保存会用 Windows 自己的 CreateShortcut 接口写回，快捷方式的图标、热键等其它内容保持原样。只改你动过的字段。'),
			fields: [
				{
					key: 'targetPath' as const,
					label: t('目标路径'),
					value: targetPath ?? '',
					placeholder: 'C:\\Windows\\System32\\notepad.exe',
					multiline: false,
				},
				{
					key: 'workingDirectory' as const,
					label: t('工作目录'),
					value: details.workingDirectory ?? '',
					placeholder: t('留空表示由目标自己决定'),
					multiline: false,
				},
				{
					key: 'arguments' as const,
					label: t('启动参数'),
					value: details.arguments ?? '',
					placeholder: t('可以包含空格'),
					multiline: true,
				},
				{
					key: 'description' as const,
					label: t('备注'),
					value: details.name ?? '',
					placeholder: t('显示在资源管理器的描述列'),
					multiline: false,
				},
			],
		}
		: undefined;

	return {
		subtitle: t('Windows 快捷方式 · {target}', { target: targetPath ?? t('目标未知') }),
		sections,
		notices,
		form,
	};
}

export function describeExecutable(details: PeDetails): ExecutableDescription {
	const sections: BinarySection[] = [
		{
			title: t('基本信息'),
			rows: [
				{ label: t('格式'), value: details.format },
				{
					label: t('架构'),
					value: t('{name}（0x{code}）', {
						name: details.machine,
						code: details.machineRaw.toString(16).toUpperCase(),
					}),
				},
				{ label: t('子系统'), value: t('{name}（{code}）', { name: details.subsystem, code: details.subsystemRaw }) },
				{ label: t('类型'), value: details.isDll ? 'DLL' : t('可执行程序') },
				{ label: t('.NET 程序集'), value: yesNo(details.isManaged) },
				{ label: t('编译时间'), value: new Date(details.timestamp * 1000).toISOString().replace('T', ' ').replace(/\.\d+Z$/, ' UTC') },
				{ label: t('文件大小'), value: t('{size} 字节', { size: details.size }) },
			],
		},
		{
			title: t('头字段'),
			rows: [
				{ label: t('映像基址'), value: details.imageBase },
				{ label: t('入口点 RVA'), value: `0x${details.entryPointRva.toString(16).toUpperCase()}` },
				{ label: t('映像大小'), value: t('{size} 字节', { size: details.sizeOfImage }) },
				{ label: t('校验和'), value: `0x${details.checksum.toString(16).toUpperCase()}` },
				{ label: t('特性'), value: details.characteristics.join(t('、')) || '—' },
				{ label: t('DLL 特性'), value: details.dllCharacteristics.join(t('、')) || '—' },
			],
		},
		{
			title: t('节表'),
			rows: details.sections.length > 0
				? details.sections.map(section => ({
					label: section.name || t('(无名)'),
					value: t('RVA 0x{virtual} · 虚拟 {virtualSize} · 原始 {rawSize} · 偏移 0x{pointer}', {
						virtual: section.virtualAddress.toString(16).toUpperCase(),
						virtualSize: section.virtualSize,
						rawSize: section.rawSize,
						pointer: section.rawPointer.toString(16).toUpperCase(),
					}),
					hint: section.characteristics.join(t('、')),
				}))
				: [{ label: t('（无）'), value: t('节表为空') }],
		},
	];

	const version = details.version;
	if (version) {
		const rows = [
			{ label: t('文件版本'), value: text(version.fileVersion) },
			{ label: t('产品版本'), value: text(version.productVersion) },
			{ label: t('公司'), value: text(version.companyName) },
			{ label: t('描述'), value: text(version.fileDescription) },
			{ label: t('产品名'), value: text(version.productName) },
			{ label: t('原始文件名'), value: text(version.originalFilename) },
			{ label: t('版权'), value: text(version.legalCopyright) },
		];
		sections.push({ title: t('版本资源'), rows });
	}

	return {
		subtitle: `${details.format} · ${details.machine} · ${details.subsystem}`,
		sections,
		notices: [...details.notes],
	};
}
