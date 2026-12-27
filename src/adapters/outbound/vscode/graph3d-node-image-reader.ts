import * as vscode from 'vscode';
import type { NodeImageReader } from '../../../application/graph3d/index.js';
import { defaultPathOps } from '../system/node-path-ops.js';

/**
 * `NodeImageReader` 的 VS Code 实现：图片的 stat / read 走 `workspace.fs`（异步），
 * 相对路径基于源文件所在目录，平台语义用 Node 的 win32 / posix `PathOps`。
 *
 * 供 graph3d 面板经 composition 注入；后续独立 Web / DSH 宿主可提供各自的实现。
 */
export function createGraph3dNodeImageReader(uri: vscode.Uri, maxBytes?: number): NodeImageReader {
	const fallback = uri.scheme === 'file' ? uri.fsPath : uri.path;
	return {
		baseDir: defaultPathOps.dirname(fallback),
		pathOps: defaultPathOps,
		async stat(fsPath: string) {
			try {
				const stat = await vscode.workspace.fs.stat(vscode.Uri.file(fsPath));
				return stat.type === vscode.FileType.File ? { size: stat.size } : undefined;
			} catch {
				return undefined;
			}
		},
		async read(fsPath: string) {
			try {
				return await vscode.workspace.fs.readFile(vscode.Uri.file(fsPath));
			} catch {
				return undefined;
			}
		},
		maxBytes,
	};
}
