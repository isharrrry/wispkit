import type { ExecutableOpenBehavior, FolderTargetAction, ShellLinkOpenBehavior } from './policy.js';
import type { ShortcutEdits } from './rewrite.js';

/** 显式指定启动工作目录；`undefined` 表示交给系统或快捷方式自己决定。 */
export interface SystemOpenOptions {
	readonly workingDirectory?: string;
}

/** 「用系统的方式打开」端口：关联程序、UAC、快捷方式解析都与资源管理器双击一致。 */
export interface SystemOpener {
	openWithSystem(targetPath: string, options?: SystemOpenOptions): Promise<void>;
}

/** 通过 Windows 的 CreateShortcut 接口写回快捷方式（只覆盖指定的字段）。 */
export interface ShortcutWriter {
	rewrite(shortcutPath: string, edits: ShortcutEdits): Promise<void>;
}

export interface BinaryFileStat {
	readonly size: number;
	readonly isDirectory: boolean;
}

export interface BinaryPathProbe {
	readonly exists: boolean;
	readonly isDirectory: boolean;
}

/** 二进制文件读取的窄端口：由宿主（VS Code `workspace.fs`）实现。 */
export interface BinaryFileGateway {
	read(path: string): Promise<Uint8Array>;
	stat(path: string): Promise<BinaryFileStat>;
	probe(path: string): Promise<BinaryPathProbe>;
}

/**
 * 旧 `config.ts` 的 `ShellLinkViewConfig` 的纯值形式：由 legacy 入口读取后注入，
 * 新入站适配器不 import 旧根 `config.ts`。
 */
export interface ShellLinkSettings {
	readonly openBehavior: ShellLinkOpenBehavior;
	readonly folderTarget: FolderTargetAction;
	readonly allowEdit: boolean;
	readonly executableOpenBehavior: ExecutableOpenBehavior;
}
