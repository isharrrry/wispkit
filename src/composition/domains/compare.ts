import * as vscode from 'vscode';
import * as os from 'node:os';
import * as path from 'node:path';
import { statSync } from 'node:fs';
import { resolveLocale, t } from '../../application/shared/i18n/index.js';
import { defaultPathOps } from '../../adapters/outbound/system/node-path-ops.js';
import { VscodeCompareFileSystem } from '../../adapters/outbound/vscode/compare-file-system.js';
import { VscodeCompareIo } from '../../adapters/outbound/vscode/compare-vscode-io.js';
import { launchSystemTerminal } from '../../adapters/outbound/system/system-terminal-launcher.js';
import { openPathWithSystem } from '../../adapters/outbound/system/system-open.js';
import { workspaceFolderLikes } from '../../adapters/outbound/vscode/resource-tree-storage.js';
import { findExplorerDropTarget, copyPathsToSystemClipboard } from '../../adapters/outbound/vscode/windows-explorer-drop.js';
import { configureNodeResourceTreeRuntime } from '../../adapters/outbound/system/resource-tree-node-runtime.js';
import { strictContentSecurityPolicy } from '../../ui/webview/csp.js';
import { renderComparePage, type CompareViewConfig } from '../../ui/compare/page.js';
import {
	columnDefinition,
	localizeCommands,
	withSystemTerminalChildren,
	type ColumnId,
	type ExplorerCommand,
} from '../../application/subtree/index.js';
import { systemTerminalOptions } from '../../application/shared/system-terminal.js';
import { generateNonce } from '../../adapters/inbound/vscode/webview/nonce.js';
import { ComparePanelService, type ComparePanelHost } from '../../adapters/inbound/vscode/compare/compare-panel.js';
import { computeDefaultRoots, type CompareLocationSource, type CompareRoot } from '../../application/compare/index.js';
import { availableExplorerCommands } from './subtree.js';

export const COMPARE_VIEW_TYPE = 'wispkit.compare';

const COLUMN_IDS: readonly ColumnId[] = ['name', 'size', 'mtime'];

const COLUMNS = [
	{ ...columnDefinition('name'), width: 260 },
	{ ...columnDefinition('size'), width: 90 },
	{ ...columnDefinition('mtime'), width: 150 },
] as const;

export interface ComparePanelAssembly {
	readonly context: vscode.ExtensionContext;
	readonly panel: vscode.WebviewPanel;
	readonly source?: CompareLocationSource;
	readonly home: string;
	readonly owner: string;
	readonly defaults: { readonly left: CompareRoot; readonly right: CompareRoot };
}

function safeHome(): string {
	try {
		return os.homedir();
	} catch {
		return process.env.USERPROFILE ?? process.env.HOME ?? '';
	}
}

function safeOwner(): string {
	try {
		return os.userInfo().username;
	} catch {
		return '';
	}
}

function isDirectorySync(fsPath: string): boolean {
	try {
		return statSync(fsPath).isDirectory();
	} catch {
		return false;
	}
}

export function buildComparePanelHost(assembly: ComparePanelAssembly): ComparePanelHost {
	configureNodeResourceTreeRuntime(process.platform);
	const io = new VscodeCompareIo();
	const fs = new VscodeCompareFileSystem();
	const { context, panel, source, home, owner, defaults } = assembly;

	return {
		fs,
		pathOps: defaultPathOps,
		platform: process.platform,
		home,
		owner,
		defaults,
		columns: COLUMN_IDS,
		source,
		workspaceFolderLikes,
		tempDirectory: os.tmpdir(),
		env: process.env,
		postMessage: async message => {
			await panel.webview.postMessage(message);
		},
		getCommands: () => io.getCommands(),
		executeCommand: (command, ...args) => io.executeCommand(command, ...args),
		diff: (left, right, title) => io.diff(left, right, title),
		fileUriToFsPath: uri => {
			const parsed = vscode.Uri.parse(uri);
			return parsed.scheme === 'file' ? parsed.fsPath : undefined;
		},
		showInputBox: async options => {
			const value = await vscode.window.showInputBox(options);
			return value ?? undefined;
		},
		showQuickPick: async (items, options) => {
			const picked = await vscode.window.showQuickPick(items, options);
			return picked ?? undefined;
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
		showWarning: async (message, ...items) => {
			const picked = await vscode.window.showWarningMessage(message, ...items);
			return picked ?? undefined;
		},
		showInformation: message => {
			void vscode.window.showInformationMessage(message);
		},
		createTerminal: options => {
			const terminal = vscode.window.createTerminal(options);
			return { show: () => terminal.show() };
		},
		openWithSystem: fsPath => openPathWithSystem(fsPath),
		launchSystemTerminal: (kind, folder) => launchSystemTerminal(kind, folder),
		writeClipboardText: async text => {
			await vscode.env.clipboard.writeText(text);
		},
		findExplorerDropTarget: scriptPath => findExplorerDropTarget(scriptPath),
		copyPathsToSystemClipboard: paths => copyPathsToSystemClipboard(paths),
		dropTargetScriptPath: context.asAbsolutePath(path.join('resources', 'drop-target.ps1')),
		isRemote: Boolean(vscode.env.remoteName),
	};
}

class ComparePanelController implements vscode.Disposable {
	private static current: ComparePanelController | undefined;

	private readonly disposables: vscode.Disposable[] = [];
	private readonly service: ComparePanelService;
	private source: CompareLocationSource | undefined;

	private constructor(
		private readonly context: vscode.ExtensionContext,
		private readonly panel: vscode.WebviewPanel,
		private readonly defaults: { left: CompareRoot; right: CompareRoot },
		private readonly home: string,
		private readonly commands: readonly ExplorerCommand[],
		source?: CompareLocationSource,
	) {
		this.source = source;
		const host = buildComparePanelHost({
			context,
			panel,
			source,
			home,
			owner: safeOwner(),
			defaults,
		});
		this.service = new ComparePanelService(host);
		this.panel.webview.html = this.buildHtml();
		this.disposables.push(
			this.panel.webview.onDidReceiveMessage(message => void this.service.handleMessage(message)),
			this.panel.onDidDispose(() => this.dispose()),
			vscode.workspace.onDidChangeWorkspaceFolders(() => this.pushLocations()),
		);
	}

	public static async open(
		context: vscode.ExtensionContext,
		source?: CompareLocationSource,
	): Promise<ComparePanelController> {
		if (ComparePanelController.current) {
			ComparePanelController.current.source = source ?? ComparePanelController.current.source;
			ComparePanelController.current.panel.reveal(vscode.ViewColumn.Active);
			ComparePanelController.current.pushLocations();
			return ComparePanelController.current;
		}

		const home = safeHome();
		const defaults = computeDefaultRoots({
			platform: process.platform,
			env: process.env,
			home,
			isDirectory: isDirectorySync,
			pathOps: defaultPathOps,
		});
		const commands = await availableExplorerCommands();
		const panel = vscode.window.createWebviewPanel(
			COMPARE_VIEW_TYPE,
			t('对比浏览'),
			vscode.ViewColumn.Active,
			{
				enableScripts: true,
				enableForms: false,
				retainContextWhenHidden: true,
				localResourceRoots: [context.extensionUri],
			},
		);
		const instance = new ComparePanelController(context, panel, defaults, home, commands, source);
		ComparePanelController.current = instance;
		return instance;
	}

	private buildHtml(): string {
		const webview = this.panel.webview;
		const nonce = generateNonce();
		const toUri = (...parts: string[]): string =>
			webview.asWebviewUri(vscode.Uri.joinPath(this.context.extensionUri, ...parts)).toString();

		return renderComparePage({
			title: t('对比浏览'),
			csp: strictContentSecurityPolicy(webview.cspSource, nonce),
			nonce,
			runtimeScript: toUri('out', 'web', 'compare.js'),
			runtimeStyle: toUri('out', 'web', 'compare.css'),
			baseStyle: toUri('out', 'web', 'subtree.css'),
			config: this.viewConfig(),
		});
	}

	private viewConfig(): CompareViewConfig {
		const panes = [
			{ id: 'left' as const, root: this.defaults.left.path, title: t('左侧'), note: this.defaults.left.note },
			{ id: 'right' as const, root: this.defaults.right.path, title: t('右侧'), note: this.defaults.right.note },
		];
		const commands = localizeCommands(
			withSystemTerminalChildren(this.commands, systemTerminalOptions(process.platform)),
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
		}));
		return {
			panes,
			columns: COLUMNS,
			locationGroups: this.service.buildLocations(),
			commands,
		};
	}

	private pushLocations(): void {
		void this.service.pushLocations();
	}

	public dispose(): void {
		if (ComparePanelController.current === this) {
			ComparePanelController.current = undefined;
		}
		for (const disposable of this.disposables) {
			disposable.dispose();
		}
	}
}

/** 对比浏览域组合根：装配出站适配器并暴露「打开对比浏览」入口。 */
export function buildCompareDomain(): { openComparePanel: (context: vscode.ExtensionContext, source?: CompareLocationSource) => Promise<void> } {
	return {
		openComparePanel: async (context, source) => {
			await ComparePanelController.open(context, source);
		},
	};
}
