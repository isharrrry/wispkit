import { PowerShellClipboard } from '../adapters/outbound/clipboard/index.js';
import { NodeFileSystem } from '../adapters/outbound/node-fs/index.js';
import { NodeProcessRunner } from '../adapters/outbound/node-process/index.js';
import { pathOpsForPlatform } from '../adapters/outbound/system/node-path-ops.js';
import { PowerShellShortcutWriter } from '../adapters/outbound/system/powershell-shortcut-writer.js';
import { openPathWithSystem } from '../adapters/outbound/system/system-open.js';
import { launchSystemTerminal } from '../adapters/outbound/system/system-terminal-launcher.js';
import {
	GuardPath,
	ResolveView,
	type StandaloneRuntime,
	type SystemOpener,
} from '../application/standalone/index.js';
import { buildContainer } from './container.js';

export type { StandaloneRuntime };

/** 普通工厂：独立工具运行时只在这里装配一次，宿主入口不 `new` 适配器。 */
export function buildStandaloneRuntime(platform: NodeJS.Platform): StandaloneRuntime {
	const fileSystem = new NodeFileSystem();
	const processRunner = new NodeProcessRunner();
	const pathOps = pathOpsForPlatform(platform);

	const systemOpener: SystemOpener = {
		async openPath(targetPath: string): Promise<void> {
			await openPathWithSystem(targetPath);
		},
	};

	return {
		fileSystem,
		processRunner,
		systemOpener,
		clipboard: new PowerShellClipboard(processRunner, platform),
		systemTerminal: {
			async launch(kind: string, folderPath: string): Promise<{ ok: boolean; message?: string }> {
				return launchSystemTerminal(kind as Parameters<typeof launchSystemTerminal>[0], folderPath, platform);
			},
		},
		shortcutWriter: new PowerShellShortcutWriter(),
		pathOps,
		resolveView: new ResolveView(),
		guardPath: new GuardPath(pathOps),
		listStorage: buildContainer({ platform }).listStorage,
	};
}
