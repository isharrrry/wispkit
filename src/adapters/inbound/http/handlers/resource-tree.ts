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

/** 资源树状态文件放在 root 内的 `.wispkit/resource-tree.json`。 */
function stateFile(ctx: HttpContext): string {
	return ctx.runtime.pathOps.join(ctx.realRoot, '.wispkit', 'resource-tree.json');
}

async function readState(ctx: HttpContext): Promise<ResourceTreeStore> {
	try {
		const text = await ctx.runtime.fileSystem.readText(stateFile(ctx));
		const parsed = parseStoreJson(text);
		return parsed.error ? createStore() : parsed.store;
	} catch {
		return createStore();
	}
}

async function writeState(ctx: HttpContext, state: ResourceTreeStore): Promise<void> {
	const file = stateFile(ctx);
	const dir = ctx.runtime.pathOps.dirname(file);
	await ctx.runtime.fileSystem.createDirectory(dir);
	await ctx.runtime.fileSystem.writeFile(file, new TextEncoder().encode(serializeStore(state)));
}

/** 读取资源树状态。 */
export async function handleResourceTreeRead(ctx: HttpContext): Promise<HttpResponse> {
	const store = await readState(ctx);
	return jsonResponse(200, { store, nodeCount: countStoreNodes(store) });
}

/** 完整 CRUD + 导入导出。 */
export async function handleResourceTreeWrite(ctx: HttpContext, body: Record<string, unknown>): Promise<HttpResponse> {
	const action = typeof body.action === 'string' ? body.action : '';
	const store = await readState(ctx);
	const name = typeof body.name === 'string' ? body.name : '';
	const folderPath = typeof body.path === 'string' ? body.path : '';
	const id = typeof body.id === 'string' ? body.id : '';
	const parentId = typeof body.parentId === 'string' && body.parentId ? body.parentId : undefined;
	const index = typeof body.index === 'number' ? body.index : -1;

	switch (action) {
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
