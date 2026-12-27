/** 目录里的一项（名字 + 是否目录）。 */
export interface DirectoryEntry {
	readonly name: string;
	readonly isDirectory: boolean;
}

/** 单个条目的元信息（VS Code `FileStat` 的窄子集，只保留子树要用到的字段）。 */
export interface SubtreeFileStat {
	readonly size: number;
	readonly mtime: number;
	readonly ctime: number;
	readonly isDirectory: boolean;
}

/** 子树面板要用的文件系统窄端口：由宿主（VS Code `workspace.fs`）实现。 */
export interface SubtreeFileSystem {
	/** 读一层目录；失败时抛错。 */
	readDirectory(path: string): Promise<readonly DirectoryEntry[]>;
	/** 取条目元信息；stat 失败返回 undefined（断链等）。 */
	stat(path: string): Promise<SubtreeFileStat | undefined>;
	/** 条目是否目录；失败按文件处理。 */
	isDirectory(path: string): Promise<boolean>;
	/** 路径所属的 workspace folder 根（工具变量用）；没有则 undefined。 */
	workspaceFolderFor(path: string): Promise<string | undefined>;
	/** 复制；跨卷/占用失败时抛错（由调用方回退）。 */
	copy(source: string, destination: string, overwrite: boolean): Promise<void>;
	/** 删除；`recursive` 递归、`useTrash` 走回收站。 */
	delete(path: string, recursive: boolean, useTrash: boolean): Promise<void>;
	/** 重命名/移动；跨卷失败时抛错（由调用方回退复制+删除）。 */
	rename(source: string, destination: string, overwrite: boolean): Promise<void>;
	/** 新建目录。 */
	createDirectory(path: string): Promise<void>;
	/** 写文件（覆盖或新建）。 */
	writeFile(path: string, bytes: Uint8Array): Promise<void>;
}

export interface FileIconCandidate {
	readonly path: string;
	readonly mtime: number;
	readonly size: number;
}

/** 从文件本身取图标（`.lnk` / `.exe` → `data:image/png;base64,...`）；取不到返回空表。 */
export interface FileIconExtractor {
	extractFileIcons(
		candidates: readonly FileIconCandidate[],
		platform: NodeJS.Platform,
	): Promise<ReadonlyMap<string, string>>;
}
