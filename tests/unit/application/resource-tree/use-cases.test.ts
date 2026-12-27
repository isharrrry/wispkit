import { describe, expect, it } from 'vitest';
import {
	CommitResourceTree,
	FolderStateCache,
	ProbeFolderStates,
	addGroup,
	createStore,
	serializeStore,
	type LoadResult,
	type OverwriteConfirm,
	type ResourceTreeRepository,
	type ResourceTreeStore,
} from '../../../../src/application/resource-tree/index.js';

function repository(disk: LoadResult): { repository: ResourceTreeRepository; writes: ResourceTreeStore[] } {
	const writes: ResourceTreeStore[] = [];
	return {
		writes,
		repository: {
			resolve: () => ({ path: '/tmp/tree.json' }),
			read: () => Promise.resolve(disk),
			write: store => {
				writes.push(store);
				return Promise.resolve();
			},
		},
	};
}

function confirm(always: boolean): OverwriteConfirm {
	return { confirm: () => Promise.resolve(always) };
}

const emptyDisk: LoadResult = { exists: true, store: createStore(), warnings: [] };

describe('CommitResourceTree 用例', () => {
	it('next 与 current 同引用时不写盘并返回 ok=false', async () => {
		const store = createStore();
		const fake = repository(emptyDisk);
		const outcome = await new CommitResourceTree(fake.repository, confirm(true)).execute(store, store, undefined);
		expect(outcome.ok).toBe(false);
		expect(fake.writes).toHaveLength(0);
	});

	it('磁盘无外部变化时直接写盘，lastPersistedText 更新为规范化文本', async () => {
		const store = createStore();
		const next = addGroup(store, null, 'A').store;
		const fake = repository(emptyDisk);
		const outcome = await new CommitResourceTree(fake.repository, confirm(true)).execute(store, next, serializeStore(createStore()));
		expect(outcome.ok).toBe(true);
		expect(fake.writes).toHaveLength(1);
		expect(outcome.lastPersistedText).toBe(serializeStore(next));
	});

	it('磁盘被外部修改且用户确认覆盖时写盘', async () => {
		const store = createStore();
		const next = addGroup(store, null, 'A').store;
		const disk: LoadResult = { exists: true, store: addGroup(createStore(), null, 'B').store, warnings: [] };
		const fake = repository(disk);
		const outcome = await new CommitResourceTree(fake.repository, confirm(true)).execute(store, next, serializeStore(createStore()));
		expect(outcome.ok).toBe(true);
		expect(fake.writes).toHaveLength(1);
	});

	it('磁盘被外部修改且用户取消时不写盘、内存树不变', async () => {
		const store = createStore();
		const next = addGroup(store, null, 'A').store;
		const disk: LoadResult = { exists: true, store: addGroup(createStore(), null, 'B').store, warnings: [] };
		const fake = repository(disk);
		const outcome = await new CommitResourceTree(fake.repository, confirm(false)).execute(store, next, serializeStore(createStore()));
		expect(outcome.ok).toBe(false);
		expect(outcome.store).toBe(store);
		expect(fake.writes).toHaveLength(0);
	});

	it('存储位置解析失败时不写盘并返回 ok=false', async () => {
		const store = createStore();
		const next = addGroup(store, null, 'A').store;
		const fake = {
			writes: [] as ResourceTreeStore[],
			repository: {
				resolve: () => ({ error: '路径非法' }),
				read: () => Promise.resolve(emptyDisk),
				write: (s: ResourceTreeStore) => {
					fake.writes.push(s);
					return Promise.resolve();
				},
			},
		};
		const outcome = await new CommitResourceTree(fake.repository, confirm(true)).execute(store, next, undefined);
		expect(outcome.ok).toBe(false);
		expect(fake.writes).toHaveLength(0);
	});
});

describe('ProbeFolderStates 用例', () => {
	it('把缓存 refresh 结果原样返回给宿主', async () => {
		const cache = new FolderStateCache({ stat: async () => 'directory' });
		const probe = new ProbeFolderStates(cache);
		expect(await probe.execute(['/a'])).toBe(true);
		expect(await probe.execute(['/a'])).toBe(false);
	});
});
