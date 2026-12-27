import * as vscode from 'vscode';
import type { SubtreeFileSystem, SubtreeFileStat } from '../../../application/subtree/index.js';

/** `SubtreeFileSystem` 端口的 VS Code 实现：全部委托 `workspace.fs`（远程/虚拟工作区也可用）。 */
export class VscodeSubtreeFileSystem implements SubtreeFileSystem {
	public async readDirectory(path: string): Promise<readonly { name: string; isDirectory: boolean }[]> {
		const entries = await vscode.workspace.fs.readDirectory(vscode.Uri.file(path));
		return entries.map(([name, type]) => ({
			name,
			isDirectory: (type & vscode.FileType.Directory) !== 0,
		}));
	}

	public async stat(path: string): Promise<SubtreeFileStat | undefined> {
		try {
			const stat = await vscode.workspace.fs.stat(vscode.Uri.file(path));
			return {
				size: stat.size,
				mtime: stat.mtime,
				ctime: stat.ctime,
				isDirectory: (stat.type & vscode.FileType.Directory) !== 0,
			};
		} catch {
			return undefined;
		}
	}

	public async isDirectory(path: string): Promise<boolean> {
		const stat = await this.stat(path);
		return stat?.isDirectory ?? false;
	}

	public async workspaceFolderFor(path: string): Promise<string | undefined> {
		return vscode.workspace.getWorkspaceFolder(vscode.Uri.file(path))?.uri.fsPath;
	}

	public async copy(source: string, destination: string, overwrite: boolean): Promise<void> {
		await vscode.workspace.fs.copy(vscode.Uri.file(source), vscode.Uri.file(destination), { overwrite });
	}

	public async delete(path: string, recursive: boolean, useTrash: boolean): Promise<void> {
		await vscode.workspace.fs.delete(vscode.Uri.file(path), { recursive, useTrash });
	}

	public async rename(source: string, destination: string, overwrite: boolean): Promise<void> {
		await vscode.workspace.fs.rename(vscode.Uri.file(source), vscode.Uri.file(destination), { overwrite });
	}

	public async createDirectory(path: string): Promise<void> {
		await vscode.workspace.fs.createDirectory(vscode.Uri.file(path));
	}

	public async writeFile(path: string, bytes: Uint8Array): Promise<void> {
		await vscode.workspace.fs.writeFile(vscode.Uri.file(path), bytes);
	}
}
