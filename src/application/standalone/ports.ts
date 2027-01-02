/** 出站端口：本地文件系统。核心不依赖 `node:fs`，具体实现由 composition 注入。 */
export interface FileEntry {
	readonly name: string;
	readonly path: string;
	readonly isDirectory: boolean;
	readonly size: number;
	readonly mtimeMs: number;
}

export interface StatResult {
	readonly size: number;
	readonly mtimeMs: number;
	readonly isDirectory: boolean;
}

export interface FileSystem {
	readFile(path: string): Promise<Uint8Array>;
	readText(path: string): Promise<string>;
	readDirectory(path: string): Promise<readonly FileEntry[]>;
	stat(path: string): Promise<StatResult>;
	writeFile(path: string, data: Uint8Array): Promise<void>;
	rename(from: string, to: string): Promise<void>;
	delete(path: string, recursive: boolean): Promise<void>;
	copy(from: string, to: string): Promise<void>;
	realpath(path: string): Promise<string>;
	createDirectory(path: string): Promise<void>;
	exists(path: string): Promise<boolean>;
}

export interface ProcessResult {
	readonly ok: boolean;
	readonly code: number | null;
	readonly stdout: string;
	readonly stderr: string;
	readonly error?: string;
}

export interface ProcessOptions {
	readonly timeoutMs?: number;
	readonly maxBuffer?: number;
	readonly windowsHide?: boolean;
}

/** 出站端口：参数化子进程执行。核心不依赖 `node:child_process`。 */
export interface ProcessRunner {
	exec(command: string, args: readonly string[], options?: ProcessOptions): Promise<ProcessResult>;
}

/** 出站端口：系统默认程序打开 / 资源管理器定位。 */
export interface SystemOpener {
	openPath(path: string): Promise<void>;
}

/** 出站端口：剪贴板写入。 */
export interface Clipboard {
	writeText(text: string): Promise<void>;
}

/** 出站端口：启动系统终端（与 VS Code 的资源树/子树共用同一启动器实现）。 */
export interface SystemTerminalRunner {
	launch(kind: string, folderPath: string): Promise<{ ok: boolean; message?: string }>;
}

/** 独立工具的 HTTP 服务配置（核心 DTO；由组合根校验并冻结）。 */
export interface StandaloneHttpConfig {
	readonly platform: NodeJS.Platform;
	readonly host: string;
	readonly port: number;
	readonly root: string;
	readonly token: string;
	readonly open: boolean;
	readonly requestedView?: string;
	/** 静态资源根（`media/`），由入口按运行位置计算传入。 */
	readonly mediaRoot: string;
	/** 路由前缀（如 DSH 下的 `/wispkit`）；独立 Web 默认空串。 */
	readonly basePath?: string;
	/** 可选：HTML 视图在沙箱 iframe 中渲染时，把相对 CSS/JS/图片内联为 data URL（DSH 使用）。 */
	readonly inlineHtml?: boolean;
	/**
	 * 可选：独立端把 HTML 放进无 `allow-same-origin` 的 sandbox iframe（Android
	 * 包装层使用）。资源先内联，链接经 `wispkit.openLink` 回到宿主路由。
	 */
	readonly sandboxHtml?: boolean;
	/**
	 * Android v3: extra allowed roots beyond the app's own workspace. The
	 * Android host sets `WISPKIT_EXTRA_ROOTS=/storage` so original shared-
	 * storage paths can be used in place once All files access is granted.
	 * Every route still validates paths against the complete roots list.
	 */
	readonly extraRoots?: readonly string[];
}
