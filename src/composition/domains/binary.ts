import * as vscode from 'vscode';
import type { ShellLinkSettings } from '../../application/shell-link/index.js';
import { registerBinaryEditorProvider } from '../../adapters/inbound/vscode/binary-view/binary-editor-provider.js';
import { registerBinaryCommands } from '../../adapters/inbound/vscode/binary-view/commands.js';
import type { BinaryKind } from '../../adapters/inbound/vscode/binary-view/view-types.js';
import { PowerShellShortcutWriter } from '../../adapters/outbound/system/powershell-shortcut-writer.js';
import { NodeSystemOpener } from '../../adapters/outbound/system/shell-link-open.js';
import { VscodeBinaryFileGateway } from '../../adapters/outbound/vscode/binary-file-gateway.js';

export interface BinaryDomainDependencies {
	readonly platform: NodeJS.Platform;
	readonly settings: ShellLinkSettings;
	/** 在子树面板里打开文件夹（commands 域需要；由 legacy 入口注入 `SubtreePanel.open`）。 */
	readonly openSubtreeFolder?: (path: string) => Promise<void>;
}

export interface BinaryDomain {
	readonly registerEditor: (context: vscode.ExtensionContext, viewType: string, kind: BinaryKind) => vscode.Disposable;
	readonly registerCommands: (context: vscode.ExtensionContext) => vscode.Disposable;
}

/**
 * binary 域（.lnk / .exe）的唯一装配点：把出站适配器按端口接到入站 provider / commands。
 */
export function buildBinaryDomain(deps: BinaryDomainDependencies): BinaryDomain {
	const systemOpener = new NodeSystemOpener(deps.platform);
	const shortcutWriter = new PowerShellShortcutWriter();
	const fileGateway = new VscodeBinaryFileGateway();

	return {
		registerEditor(context, viewType, kind) {
			return registerBinaryEditorProvider(context, viewType, kind, {
				platform: deps.platform,
				settings: deps.settings,
				systemOpener,
				shortcutWriter,
				fileGateway,
			});
		},
		registerCommands(context) {
			return registerBinaryCommands(context, {
				settings: deps.settings,
				systemOpener,
				fileGateway,
				openSubtreeFolder: deps.openSubtreeFolder ?? (() => Promise.resolve()),
			});
		},
	};
}
