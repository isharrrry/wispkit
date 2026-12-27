import * as vscode from 'vscode';
import type { BinaryFileGateway, BinaryFileStat, BinaryPathProbe } from '../../../application/shell-link/index.js';

/** 用 VS Code `workspace.fs` 读二进制文件（.lnk/.exe 属性页与入口命令共用）。 */
export class VscodeBinaryFileGateway implements BinaryFileGateway {
	public async read(path: string): Promise<Uint8Array> {
		return vscode.workspace.fs.readFile(vscode.Uri.file(path));
	}

	public async stat(path: string): Promise<BinaryFileStat> {
		const stat = await vscode.workspace.fs.stat(vscode.Uri.file(path));
		return { size: stat.size, isDirectory: (stat.type & vscode.FileType.Directory) !== 0 };
	}

	public async probe(path: string): Promise<BinaryPathProbe> {
		try {
			const stat = await vscode.workspace.fs.stat(vscode.Uri.file(path));
			return { exists: true, isDirectory: (stat.type & vscode.FileType.Directory) !== 0 };
		} catch {
			return { exists: false, isDirectory: false };
		}
	}
}
