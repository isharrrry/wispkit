import { encodeBase64 } from '../shared/bytes.js';
import { t } from '../shared/i18n/index.js';
import type { LoadGraphElementsRequest } from './dto.js';
import { imageMimeFromPath, MAX_NODE_IMAGE_BYTES, parseImageLink, resolveImageTarget, sniffImageMime } from './model/node-image.js';
import { extractElementsForSource } from './model/sources.js';
import type { GraphElement, GraphNode, GraphNodeImage } from './model/types.js';
import type { NodeImageReader } from './node-image-reader.js';

/**
 * 3D 图业务包的两个用例：
 *   - `LoadGraphElements`：按源文件类型解析出图元素（纯逻辑，无 IO）；
 *   - `AttachNodeImages`：把「标签是 Markdown 链接、指向有效图片」的节点挂上 data URL
 *     （文件 IO 经 `NodeImageReader` 端口注入，核心不碰 `node:fs` / `vscode`）。
 */

/** 从 Markdown / Mermaid 源文本解析图元素。 */
export class LoadGraphElements {
	public execute(request: LoadGraphElementsRequest): GraphElement[] {
		return extractElementsForSource(request.kind, request.text, request.fallbackName);
	}
}

interface ResolvedImage {
	readonly src: string;
	readonly mime: string;
	readonly path: string;
}

function fallbackAlt(fsPath: string, reader: NodeImageReader): string {
	const base = reader.pathOps.basename(fsPath);
	return (base.replace(/\.[^.]+$/, '') || t('图片')).slice(0, 240);
}

/** 读取 + 校验 + 生成 data URL；任何一个环节失败都返回 undefined（退回文字）。 */
async function resolveImage(
	fsPath: string,
	reader: NodeImageReader,
	cache: Map<string, Promise<ResolvedImage | undefined>>,
): Promise<ResolvedImage | undefined> {
	const cached = cache.get(fsPath);
	if (cached) {
		return cached;
	}
	const task = (async (): Promise<ResolvedImage | undefined> => {
		const expectedMime = imageMimeFromPath(fsPath);
		if (!expectedMime) {
			return undefined;
		}
		const maxBytes = reader.maxBytes ?? MAX_NODE_IMAGE_BYTES;
		let stat: { readonly size: number } | undefined;
		try {
			stat = await reader.stat(fsPath);
		} catch {
			return undefined;
		}
		if (!stat || stat.size <= 0 || stat.size > maxBytes) {
			return undefined;
		}
		let bytes: Uint8Array | undefined;
		try {
			bytes = await reader.read(fsPath);
		} catch {
			return undefined;
		}
		if (!bytes || bytes.length === 0 || bytes.length > maxBytes) {
			return undefined;
		}
		// 「图片可解析」的最低门槛：文件头必须是真实的图片格式，而不是
		// 改了扩展名的文本 / 空壳文件。真正的解码由前端 Image 再确认一次。
		const sniffed = sniffImageMime(bytes);
		if (!sniffed) {
			return undefined;
		}
		return {
			src: `data:${sniffed};base64,${encodeBase64(bytes)}`,
			mime: sniffed,
			path: fsPath,
		};
	})();
	cache.set(fsPath, task);
	return task;
}

/**
 * 给所有「标签是 Markdown 链接且指向有效图片」的节点挂上 `image`。
 *
 * 命中时把节点标签替换成链接文字（alt）——这样气泡半径、tooltip、同名合并
 * 都按用户看到的名称处理，而不是按一整条文件路径。未命中（不存在 / 不是图片 /
 * 文件头不可识别 / 超过大小上限）时节点保持原样，前端继续显示原文。
 */
export class AttachNodeImages {
	public async execute(elements: readonly GraphElement[], reader: NodeImageReader): Promise<GraphElement[]> {
		const cache = new Map<string, Promise<ResolvedImage | undefined>>();
		const result: GraphElement[] = [];
		for (const element of elements) {
			const firstIndex = element.nodes.findIndex(node => node.label.trim().length > 0);
			const firstNode = firstIndex >= 0 ? element.nodes[firstIndex] : undefined;
			const rawFirstName = firstNode?.label.trim();
			let changed = false;
			const nodes: GraphNode[] = [];
			for (const node of element.nodes) {
				const link = parseImageLink(node.label);
				const fsPath = link ? resolveImageTarget(link.target, reader.baseDir, reader.pathOps) : undefined;
				const resolved = link && fsPath ? await resolveImage(fsPath, reader, cache) : undefined;
				if (!link || !fsPath || !resolved) {
					nodes.push(node);
					continue;
				}
				const alt = link.alt.trim() || fallbackAlt(fsPath, reader);
				const image: GraphNodeImage = {
					src: resolved.src,
					alt,
					path: resolved.path,
					mime: resolved.mime,
				};
				nodes.push({ ...node, label: alt, image });
				changed = true;
			}
			if (!changed) {
				result.push(element);
				continue;
			}
			let name = element.name;
			const newFirstName = firstIndex >= 0 ? nodes[firstIndex]?.label.trim() : undefined;
			if (rawFirstName && newFirstName && rawFirstName !== newFirstName && name.startsWith(rawFirstName)) {
				name = `${newFirstName}${name.slice(rawFirstName.length)}`;
			}
			result.push({ ...element, nodes, name });
		}
		return result;
	}
}

/** 兼容旧函数签名：`attachNodeImages(elements, reader)`。 */
export function attachNodeImages(elements: readonly GraphElement[], reader: NodeImageReader): Promise<GraphElement[]> {
	return new AttachNodeImages().execute(elements, reader);
}
