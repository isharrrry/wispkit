import {
	addFolder,
	addGroup,
	countStoreNodes,
	createStore,
	moveNode,
	moveSibling,
	parseStoreJson,
	planImport,
	removeNode,
	renameNode,
	serializeStore,
	type ResourceTreeStore,
} from '../../../../application/resource-tree/index.js';
import { jsonResponse, type HttpContext, type HttpResponse } from '../types.js';
import { ensureSafeDirectory, ensureSafeTargetFile, UnsafePathError } from './safe-dir.js';

/** 资源树状态文件与 VS Code 共享：root 内的 `.WispkitView/resource-tree.json`。 */
function stateFile(ctx: HttpContext): string {
	return ctx.runtime.pathOps.join(ctx.realRoot, '.WispkitView', 'resource-tree.json');
}

async function safeStateFile(ctx: HttpContext, createDir: boolean): Promise<string | undefined> {
	const dir = await ensureSafeDirectory(ctx, ['.WispkitView'], createDir);
	if (!dir) {
		return undefined;
	}
	const file = ctx.runtime.pathOps.join(dir, 'resource-tree.json');
	await ensureSafeTargetFile(ctx, file);
	return file;
}

async function readState(ctx: HttpContext): Promise<ResourceTreeStore> {
	const file = await safeStateFile(ctx, false);
	if (!file) {
		return createStore();
	}
	try {
		const text = await ctx.runtime.fileSystem.readText(file);
		const parsed = parseStoreJson(text);
		return parsed.error ? createStore() : parsed.store;
	} catch (error) {
		if (error instanceof UnsafePathError) {
			throw error;
		}
		return createStore();
	}
}

async function writeState(ctx: HttpContext, state: ResourceTreeStore): Promise<void> {
	const file = await safeStateFile(ctx, true);
	if (!file) {
		throw new UnsafePathError('无法准备资源树目录');
	}
	await ensureSafeTargetFile(ctx, file);
	await ctx.runtime.fileSystem.writeFile(file, new TextEncoder().encode(serializeStore(state)));
	await ensureSafeTargetFile(ctx, file);
}

/** 读取资源树状态。 */
export async function handleResourceTreeRead(ctx: HttpContext): Promise<HttpResponse> {
	try {
		const store = await readState(ctx);
		return jsonResponse(200, { store, nodeCount: countStoreNodes(store), file: stateFile(ctx) });
	} catch (error) {
		if (error instanceof UnsafePathError) {
			return jsonResponse(403, { ok: false, error: error.message });
		}
		throw error;
	}
}

/** 完整 CRUD + 导入导出。 */
export async function handleResourceTreeWrite(ctx: HttpContext, body: Record<string, unknown>): Promise<HttpResponse> {
	try {
		return await resourceTreeWrite(ctx, body);
	} catch (error) {
		if (error instanceof UnsafePathError) {
			return jsonResponse(403, { ok: false, error: error.message });
		}
		throw error;
	}
}

async function resourceTreeWrite(ctx: HttpContext, body: Record<string, unknown>): Promise<HttpResponse> {
	const action = typeof body.action === 'string' ? body.action : '';
	const store = await readState(ctx);
	const name = typeof body.name === 'string' ? body.name : '';
	const folderPath = typeof body.path === 'string' ? body.path : '';
	const id = typeof body.id === 'string' ? body.id : '';
	const parentId = typeof body.parentId === 'string' && body.parentId ? body.parentId : undefined;
	const index = typeof body.index === 'number' ? body.index : -1;

	switch (action) {
		case 'ensure': {
			await writeState(ctx, store);
			return jsonResponse(200, { store, nodeCount: countStoreNodes(store), file: stateFile(ctx) });
		}

		case 'export':
			return jsonResponse(200, { text: serializeStore(store), nodeCount: countStoreNodes(store) });

		case 'import': {
			const text = typeof body.text === 'string' ? body.text : '';
			const mode = typeof body.mode === 'string' ? body.mode : 'replace';
			const plan = planImport(text, countStoreNodes(store));
			if (!plan.ok || !plan.store) {
				return jsonResponse(400, { error: plan.error ?? '导入文件不可用' });
			}
			const next = mode === 'merge'
				? { version: store.version, roots: [...store.roots, ...plan.store.roots] }
				: plan.store;
			await writeState(ctx, next);
			return jsonResponse(200, { store: next, nodeCount: countStoreNodes(next), warnings: plan.warnings });
		}

		case 'addGroup': {
			const result = addGroup(store, parentId, name);
			await writeState(ctx, result.store);
			return jsonResponse(200, { store: result.store, nodeCount: countStoreNodes(result.store) });
		}
		case 'addFolder': {
			const result = addFolder(store, parentId, name, folderPath);
			await writeState(ctx, result.store);
			return jsonResponse(200, { store: result.store, nodeCount: countStoreNodes(result.store) });
		}
		case 'rename': {
			const next = renameNode(store, id, name);
			await writeState(ctx, next);
			return jsonResponse(200, { store: next, nodeCount: countStoreNodes(next) });
		}
		case 'remove': {
			const next = removeNode(store, id);
			await writeState(ctx, next);
			return jsonResponse(200, { store: next, nodeCount: countStoreNodes(next) });
		}
		case 'move': {
			const next = moveNode(store, id, parentId, index);
			await writeState(ctx, next);
			return jsonResponse(200, { store: next, nodeCount: countStoreNodes(next) });
		}
		case 'moveUp': {
			const next = moveSibling(store, id, -1);
			await writeState(ctx, next);
			return jsonResponse(200, { store: next, nodeCount: countStoreNodes(next) });
		}
		case 'moveDown': {
			const next = moveSibling(store, id, 1);
			await writeState(ctx, next);
			return jsonResponse(200, { store: next, nodeCount: countStoreNodes(next) });
		}
		default:
			return jsonResponse(400, { error: '未知的资源树操作' });
	}
}
