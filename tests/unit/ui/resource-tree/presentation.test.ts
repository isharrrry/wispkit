import { describe, expect, it } from 'vitest';
import {
	clickCommandFor,
	folderDescription,
	folderOpenHint,
	folderStateFrom,
	folderStateFromCached,
	terminalNameFor,
} from '../../../../src/ui/resource-tree/presentation.js';
import type { ResourceFolderNode, ResourceGroupNode } from '../../../../src/application/resource-tree/index.js';

const group: ResourceGroupNode = { type: 'group', id: 'g1', name: '前端', children: [] };
const folder: ResourceFolderNode = { type: 'folder', id: 'f1', name: 'docs', path: '${workspaceFolder}/docs', children: [] };

describe('ui/resource-tree 呈现规则', () => {
	it('缓存状态 → 呈现状态', () => {
		expect(folderStateFromCached(undefined)).toBe('unknown');
		expect(folderStateFromCached('directory')).toBe('directory');
	});

	it('异常状态给明确警告', () => {
		expect(folderDescription('x', 'missing', 'x')).toBe('⚠ 文件夹不存在');
		expect(folderDescription('x', 'broken-link', 'x')).toBe('⚠ 链接已断开');
		expect(folderDescription('docs', 'directory', 'docs')).toBe('');
	});

	it('folderStateFrom 对 stat 抛错映射为 missing', () => {
		expect(folderStateFrom(undefined, () => 'directory')).toBe('unresolved');
		expect(folderStateFrom('D:/gone', () => { throw new Error('ENOENT'); })).toBe('missing');
		expect(folderStateFrom('D:/dir', () => 'directory')).toBe('directory');
	});

	it('只有目录提示可打开', () => {
		expect(folderOpenHint('directory')).toBe('点击可在 Wispkit 子树浏览器中打开');
		expect(folderOpenHint('missing').includes('不可打开')).toBe(true);
	});

	it('点击命令与终端名', () => {
		expect(clickCommandFor(folder).command).toBe('wispkit.resourceTree.openFolder');
		expect(clickCommandFor(group).title).toBe('虚拟组不能浏览');
		expect(terminalNameFor({ ...folder, name: '前端文档' })).toBe('前端文档');
		expect(terminalNameFor({ ...folder, name: '   ', path: '${workspaceFolder}/a/b' })).toBe('b');
	});
});
