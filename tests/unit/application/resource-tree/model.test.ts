import { describe, expect, it } from 'vitest';
import {
	addFolder,
	addGroup,
	createDeterministicIdGenerator,
	createStore,
	normalizeStore,
	setIdGenerator,
} from '../../../../src/application/resource-tree/index.js';

describe('resourceTree/model IdGenerator 注入', () => {
	it('默认确定性生成器给出唯一且带前缀的 id', () => {
		setIdGenerator(createDeterministicIdGenerator());
		const group = addGroup(createStore(), null, 'A');
		expect(group.node).toBeDefined();
		expect(group.node?.id).toMatch(/^g-/);
		const folder = addFolder(group.store, group.node?.id ?? null, '', '/tmp/x');
		expect(folder.node?.id).toMatch(/^f-/);
		expect(folder.node?.id).not.toBe(group.node?.id);
	});

	it('注入自定义生成器后 addGroup / addFolder / 解析都走它', () => {
		let sequence = 0;
		setIdGenerator({ nextId: prefix => `${prefix}-custom-${sequence += 1}` });
		const group = addGroup(createStore(), null, 'A');
		expect(group.node?.id).toBe('g-custom-1');
		const folder = addFolder(group.store, group.node?.id ?? null, '', '/tmp/x');
		expect(folder.node?.id).toBe('f-custom-2');
		const parsed = normalizeStore([{ type: 'group', name: '无 id' }]);
		expect(parsed.store.roots[0]?.id).toMatch(/^g-custom-/);
	});
});
