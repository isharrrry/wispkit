import * as vscode from 'vscode';
import { registerGraph3d as registerGraph3dInbound, type NodeImageReaderFactory } from '../../adapters/inbound/vscode/graph3d/provider.js';
import { createGraph3dNodeImageReader } from '../../adapters/outbound/vscode/graph3d-node-image-reader.js';

export { GRAPH3D_OPEN_COMMAND, GRAPH3D_VIEW_TYPE } from '../../adapters/inbound/vscode/graph3d/provider.js';

/**
 * graph3d 域的组合根：唯一 new 出站 `NodeImageReader`（VS Code workspace.fs 实现）
 * 并把它的工厂注入入站 provider。旧根 `src/graph3dProvider.ts` 经这里拿到
 * `registerGraph3d`，保持 `extension.ts` 的注册签名不变。
 */
export function registerGraph3d(context: vscode.ExtensionContext): vscode.Disposable {
	const createReader: NodeImageReaderFactory = uri => createGraph3dNodeImageReader(uri);
	return registerGraph3dInbound(context, createReader);
}
