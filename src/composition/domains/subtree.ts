import * as vscode from 'vscode';
import * as os from 'node:os';
import * as path from 'node:path';
import { execFile, spawn } from 'node:child_process';
import {
	collectExplorerCommands,
	columnDefinition,
	filterAvailableCommands,
	hasExplorerContextMenu,
	localizeCommands,
	nlsFileCandidates,
	parseTools,
	resolveColumns,
	withSystemTerminalChildren,
	type ExplorerCommand,
	type ExtensionContribution,
	type ColumnId,
} from '../../application/subtree/index.js';
import { systemTerminalOptions } from '../../application/shared/system-terminal.js';
import { resolveLocale, t } from '../../application/shared/i18n/index.js';
import { defaultPathOps } from '../../adapters/outbound/system/node-path-ops.js';
import { WindowsFileIconExtractor } from '../../adapters/outbound/system/windows-file-icon-extractor.js';
import { VscodeSubtreeFileSystem } from '../../adapters/outbound/vscode/subtree-file-system.js';
import { findIconThemeFile, loadIconThemeDefinition, toWebviewIconTheme } from '../../adapters/outbound/vscode/icon-theme-source.js';
import { findExplorerDropTarget, copyPathsToSystemClipboard } from '../../adapters/outbound/vscode/windows-explorer-drop.js';
import { openPathWithSystem } from '../../adapters/outbound/system/system-open.js';
import { launchSystemTerminal } from '../../adapters/outbound/system/system-terminal-launcher.js';
import { strictContentSecurityPolicy } from '../../ui/webview/csp.js';
import { renderSubtreePage, type SubtreeViewConfig } from '../../ui/subtree/page.js';
import type { IconThemeDefinition } from '../../ui/subtree/icon-theme.js';
import { generateNonce } from '../../adapters/inbound/vscode/webview/nonce.js';
import { SubtreePanelService, type SubtreePanelHost } from '../../adapters/inbound/vscode/subtree/subtree-panel.js';
import { openWispkitView, type WispkitViewHost } from '../../adapters/inbound/vscode/subtree/wispkit-view-command.js';

export const SUBTREE_VIEW_TYPE = 'wispkit.subtree';

export interface SubtreeDomain {
	readonly registerSubtreePanel: (context: vscode.ExtensionContext) => vscode.Disposable;
	readonly openSubtreePanel: (context: vscode.ExtensionContext, folderUri: vscode.Uri) => Promise<void>;
	readonly registerWispkitView: (context: vscode.ExtensionContext) => vscode.Disposable;
}

/** 读扩展 nls 文件：当前语言优先，英文主版补缺。 */
async function readExtensionNls(extensionUri: vscode.Uri): Promise<Record<string, string> | undefined> {
	let merged: Record<string, string> | undefined;
	for (const file of nlsFileCandidates(vscode.env.language)) {
		try {
			const bytes = await vscode.workspace.fs.readFile(vscode.Uri.joinPath(extensionUri, file));
			const parsed: unknown = JSON.parse(new TextDecoder('utf-8').decode(bytes));
			if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
				continue;
			}
			const out: Record<string, string> = {};
			for (const [key, value] of Object.entries(parsed as Record<string, unknown>)) {
				if (typeof value === 'string') {
					out[key] = value;
				}
			}
			if (!merged) {
				merged = out;
				if (file === 'package.nls.json') {
					return merged;
				}
				continue;
			}
			for (const [key, value] of Object.entries(out)) {
				if (!(key in merged)) {
					merged[key] = value;
				}
			}
			return merged;
		} catch {
			// 该语言没有 nls 文件就继续尝试下一个候选
		}
	}
	return merged;
}

export async function availableExplorerCommands(): Promise<ExplorerCommand[]> {
	const contributions: ExtensionContribution[] = [];
	for (const extension of vscode.extensions.all) {
		if (!hasExplorerContextMenu(extension.packageJSON)) {
			continue;
		}
		contributions.push({
			id: extension.id,
			packageJson: extension.packageJSON,
			nls: await readExtensionNls(extension.extensionUri),
		});
	}
	const available = new Set(await vscode.commands.getCommands(true));
	return filterAvailableCommands(collectExplorerCommands(contributions), available);
}

/** 前端传来的路径字符串 → 命令 Uri 参数；标题之类非路径字符串原样保留。 */
function commandArg(value: unknown): unknown {
	if (typeof value === 'string' && (value.startsWith('/') || /^[A-Za-z]:[\\/]/.test(value) || value.startsWith('\\\\'))) {
		return vscode.Uri.file(value);
	}
	return value;
}

function ownerName(): string {
	try {
		return os.userInfo().username;
	} catch {
		return '';
	}
}

function terminalHandle(terminal: vscode.Terminal): { show(): void; sendText(text: string, addNewLine?: boolean): void } {
	return {
		show: () => terminal.show(),
		sendText: (text, addNewLine) => terminal.sendText(text, addNewLine),
	};
}

class SubtreePanelController implements vscode.Disposable {
	public static readonly panels = new Map<string, SubtreePanelController>();

	private readonly disposables: vscode.Disposable[] = [];
	private readonly service: SubtreePanelService;
	private readonly host: SubtreePanelHost;
	private explorerCommands: readonly ExplorerCommand[] = [];

	private constructor(
		private readonly context: vscode.ExtensionContext,
		private readonly folderUri: vscode.Uri,
		private readonly panel: vscode.WebviewPanel,
		commands: readonly ExplorerCommand[],
		private readonly iconTheme?: { definition: IconThemeDefinition; root: vscode.Uri },
	) {
		this.explorerCommands = commands;
		const fs = new VscodeSubtreeFileSystem();
		const fileIcons = new WindowsFileIconExtractor();
		const rootPath = folderUri.fsPath;
		const rootName = rootPath.split(/[\\/]/).filter(Boolean).pop() ?? rootPath;

		const host: SubtreePanelHost = {
			fs,
			pathOps: defaultPathOps,
			platform: process.platform,
			rootPath,
			rootName,
			owner: ownerName(),
			get columns() {
				return resolveColumns(vscode.workspace.getConfiguration('wispkit').get('subtree.columns'));
			},
			get tools() {
				return parseTools(vscode.workspace.getConfiguration('wispkit').get('subtree.tools'));
			},
			fileIcons,
			postMessage: async message => {
				await panel.webview.postMessage(message);
			},
			getCommands: async () => vscode.commands.getCommands(true),
			executeCommand: async (command, ...args) => {
				await vscode.commands.executeCommand(command, ...args.map(commandArg));
			},
			showInputBox: async options => {
				const value = await vscode.window.showInputBox({
					prompt: options.prompt,
					value: options.value,
					valueSelection: options.valueSelection ? [options.valueSelection[0], options.valueSelection[1]] : undefined,
					placeHolder: options.placeHolder,
					validateInput: options.validateInput,
				});
				return value;
			},
			showQuickPick: async (items, options) => {
				const picked = await vscode.window.showQuickPick(
					items.map(item => ({ label: item.label, description: item.description, item })),
					{ placeHolder: options.placeHolder, ignoreFocusOut: options.ignoreFocusOut },
				);
				return picked?.item;
			},
			pickDirectory: async options => {
				const picked = await vscode.window.showOpenDialog({
					canSelectFiles: false,
					canSelectFolders: true,
					canSelectMany: false,
					openLabel: t('移动到此处'),
					title: options.title,
				});
				return picked?.[0]?.fsPath;
			},
			showWarning: message => {
				void vscode.window.showWarningMessage(message);
			},
			showInformation: message => {
				void vscode.window.showInformationMessage(message);
			},
			createTerminal: options => terminalHandle(vscode.window.createTerminal({ name: options.name, cwd: options.cwd })),
			activeTerminal: () => (vscode.window.activeTerminal ? terminalHandle(vscode.window.activeTerminal) : undefined),
			openWithSystem: openPathWithSystem,
			launchSystemTerminal,
			writeClipboardText: async text => {
				await vscode.env.clipboard.writeText(text);
			},
			findExplorerDropTarget,
			copyPathsToSystemClipboard,
			dropTargetScriptPath: context.asAbsolutePath(path.join('resources', 'drop-target.ps1')),
			isRemote: Boolean(vscode.env.remoteName),
			runToolSilent: (command, args, cwd) => new Promise(resolve => {
				execFile(command, [...args], { cwd, windowsHide: true }, (error, stdout, stderr) => {
					resolve({
						ok: !error,
						stdout: String(stdout ?? ''),
						stderr: String(stderr ?? ''),
						message: error ? error.message : undefined,
					});
				});
			}),
			runToolExternal: (commandLine, cwd) => {
				const child = spawn(commandLine, {
					cwd,
					detached: true,
					stdio: 'ignore',
					shell: true,
					windowsHide: false,
				});
				child.unref();
			},
		};

		this.host = host;
		this.service = new SubtreePanelService(host);
		this.panel.webview.html = this.buildHtml(host);
		this.disposables.push(
			this.panel.webview.onDidReceiveMessage(message => void this.service.handleMessage(message)),
			this.panel.onDidDispose(() => this.dispose()),
		);
	}

	/** 配置变化：重读资源管理器命令表并推送新配置（不关闭面板，保留展开状态）。 */
	public async refreshConfig(): Promise<void> {
		this.explorerCommands = await availableExplorerCommands();
		void this.host.postMessage({
			type: 'wispkit.subtree.config',
			config: this.viewConfig(this.host, this.panel.webview),
		});
	}

	public static async open(context: vscode.ExtensionContext, folderUri: vscode.Uri): Promise<SubtreePanelController> {
		const key = folderUri.fsPath.toLowerCase();
		const existing = SubtreePanelController.panels.get(key);
		if (existing) {
			existing.panel.reveal(vscode.ViewColumn.Active);
			return existing;
		}

		const commands = await availableExplorerCommands();
		const iconFile = findIconThemeFile();
		const iconRoot = iconFile ? vscode.Uri.joinPath(iconFile, '..') : undefined;
		const resourceRoots = iconRoot ? [context.extensionUri, iconRoot] : [context.extensionUri];

		const panel = vscode.window.createWebviewPanel(
			SUBTREE_VIEW_TYPE,
			t('子树：{name}', { name: folderUri.fsPath.split(/[\\/]/).filter(Boolean).pop() ?? folderUri.fsPath }),
			vscode.ViewColumn.Active,
			{
				enableScripts: true,
				enableForms: false,
				retainContextWhenHidden: true,
				localResourceRoots: resourceRoots,
			},
		);

		const iconTheme = await loadIconThemeDefinition();
		const instance = new SubtreePanelController(context, folderUri, panel, commands, iconTheme);
		SubtreePanelController.panels.set(key, instance);
		return instance;
	}

	private buildHtml(host: SubtreePanelHost): string {
		const webview = this.panel.webview;
		const nonce = generateNonce();
		const toUri = (...parts: string[]): string =>
			webview.asWebviewUri(vscode.Uri.joinPath(this.context.extensionUri, ...parts)).toString();

		return renderSubtreePage({
			title: t('子树：{name}', { name: host.rootName }),
			csp: strictContentSecurityPolicy(webview.cspSource, nonce),
			nonce,
			runtimeScript: toUri('out', 'web', 'subtree.js'),
			runtimeStyle: toUri('out', 'web', 'subtree.css'),
			config: this.viewConfig(host, webview),
		});
	}

	private viewConfig(host: SubtreePanelHost, webview: vscode.Webview): SubtreeViewConfig {
		const columns: readonly ColumnId[] = host.columns;
		const tools = host.tools;
		return {
			rootPath: host.rootPath,
			rootName: host.rootName,
			owner: host.owner,
			columns: columns.map(id => columnDefinition(id)),
			commands: localizeCommands(
				withSystemTerminalChildren(this.explorerCommands, systemTerminalOptions(host.platform)),
				resolveLocale(vscode.env.language),
			).map(command => ({
				id: command.id,
				label: command.label,
				kind: command.kind,
				source: command.source,
				group: command.group,
				groupLabel: command.groupLabel,
				icon: command.icon,
				appliesTo: command.appliesTo,
				disabledReason: command.disabledReason,
				children: command.children,
			})),
			tools: tools.map(tool => ({ label: tool.label, command: tool.command, shell: tool.shell })),
			sort: { key: 'name', direction: 'asc' },
			clipboard: undefined,
			typeAhead: vscode.workspace.getConfiguration('wispkit').get<boolean>('subtree.typeAhead', true),
			iconTheme: this.iconTheme
				? toWebviewIconTheme(this.iconTheme.definition, this.iconTheme.root, webview)
				: undefined,
		};
	}

	public dispose(): void {
		SubtreePanelController.panels.delete(this.folderUri.fsPath.toLowerCase());
		for (const disposable of this.disposables) {
			disposable.dispose();
		}
	}
}

function registerSubtreePanel(context: vscode.ExtensionContext): vscode.Disposable {
	return vscode.Disposable.from(
		vscode.commands.registerCommand('wispkit.subtree.open', (uri?: vscode.Uri) => {
			const target = uri ?? vscode.workspace.workspaceFolders?.[0]?.uri;
			if (!target) {
				void vscode.window.showWarningMessage(t('没有可浏览的文件夹：请从资源管理器里右键一个文件夹。'));
				return;
			}
			void SubtreePanelController.open(context, target);
		}),
		vscode.workspace.onDidChangeConfiguration(event => {
			if (!event.affectsConfiguration('wispkit.subtree')) {
				return;
			}
			// 配置变化时重读命令表并推送新配置，面板保持打开。
			for (const panel of [...SubtreePanelController.panels.values()]) {
				void panel.refreshConfig();
			}
		}),
	);
}

async function openSubtreePanel(context: vscode.ExtensionContext, folderUri: vscode.Uri): Promise<void> {
	await SubtreePanelController.open(context, folderUri);
}

function registerWispkitViewCommand(context: vscode.ExtensionContext): vscode.Disposable {
	void context;
	return vscode.commands.registerCommand('wispkit.wispkitView.open', async (uri?: vscode.Uri) => {
		const target = uri ?? vscode.workspace.workspaceFolders?.[0]?.uri;
		if (!target) {
			void vscode.window.showWarningMessage(t('Wispkit：请从资源管理器里右键一个文件夹再点「展示」。'));
			return;
		}

		const host: WispkitViewHost = {
			pathOps: defaultPathOps,
			exists: async targetPath => {
				try {
					await vscode.workspace.fs.stat(vscode.Uri.file(targetPath));
					return true;
				} catch {
					return false;
				}
			},
			readText: async targetPath => new TextDecoder('utf-8').decode(await vscode.workspace.fs.readFile(vscode.Uri.file(targetPath))),
			showWarning: message => void vscode.window.showWarningMessage(message),
			showInformation: message => void vscode.window.showInformationMessage(message),
			executeCommand: async (command, ...args) => {
				await vscode.commands.executeCommand(command, ...args.map(commandArg));
			},
		};

		await openWispkitView(target.fsPath, host);
	});
}

/** 子树浏览域组合根：装配出站适配器并暴露「浏览面板」与「展示」两条注册入口。 */
export function buildSubtreeDomain(): SubtreeDomain {
	return {
		registerSubtreePanel,
		openSubtreePanel,
		registerWispkitView: registerWispkitViewCommand,
	};
}
