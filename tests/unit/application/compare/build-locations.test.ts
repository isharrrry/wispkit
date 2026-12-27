import { describe, expect, it } from 'vitest';
import { buildLocationGroups } from '../../../../src/application/compare/index.js';
import type { ResourceTreeStore, WorkspaceFolderLike } from '../../../../src/application/resource-tree/index.js';

const WORKSPACE: WorkspaceFolderLike = { name: 'ws', fsPath: '/work' };
const DOCS: WorkspaceFolderLike = { name: 'docs', fsPath: '/docs' };

const STORE: ResourceTreeStore = {
	version: 1,
	roots: [
		{
			type: 'group',
			id: 'g1',
			name: '项目',
			children: [
				{ type: 'folder', id: 'f1', name: '源码', path: '${workspaceFolder}/src', children: [] },
				{
					type: 'group',
					id: 'g2',
					name: '外部',
					children: [
						{ type: 'folder', id: 'f2', name: '文档', path: '${workspaceFolder:docs}/assets', children: [] },
						{ type: 'folder', id: 'f3', name: '失效', path: '${workspaceFolder:missing}/x', children: [] },
					],
				},
			],
		},
	],
};

describe('application/compare/buildLocationGroups（posix）', () => {
	it('常用位置去重，工作区与自定义资源管理各自成组', () => {
		const groups = buildLocationGroups({
			left: { path: '/home/u/Desktop', label: '桌面', kind: 'desktop' },
			right: { path: '/home/u/Desktop', label: '桌面', kind: 'desktop' },
			home: '/home/u',
			workspaceFolders: [WORKSPACE],
			store: STORE,
			folderLikes: [WORKSPACE, DOCS],
			tempDirectory: '/tmp',
		});

		expect(groups.map(group => group.title)).toEqual(['常用位置', '工作区', '自定义资源管理']);
		expect(groups[0]!.locations.map(item => item.label)).toEqual(['桌面', '主目录', '临时目录']);
		expect(new Set(groups[0]!.locations.map(item => item.path)).size).toBe(groups[0]!.locations.length);
		expect(groups[1]!.locations[0]!.path).toBe('/work');
	});

	it('资源树里的虚拟组只作层级前缀，文件夹 depth-first 展开，失效占位符置空', () => {
		const groups = buildLocationGroups({
			left: { path: '/home/u', label: '主目录', kind: 'home' },
			right: { path: '/home/u', label: '主目录', kind: 'home' },
			home: '/home/u',
			workspaceFolders: [WORKSPACE],
			store: STORE,
			folderLikes: [WORKSPACE, DOCS],
		});
		const tree = groups.find(group => group.title === '自定义资源管理');
		expect(tree).toBeTruthy();
		expect(tree!.locations.map(item => item.label)).toEqual(['项目 / 源码', '项目 / 外部 / 文档', '项目 / 外部 / 失效']);
		expect(tree!.locations[0]!.path).toBe('/work/src');
		expect(tree!.locations[1]!.path).toBe('/docs/assets');
		expect(tree!.locations[2]!.path).toBe('');
	});

	it('没有资源树 / 工作区时只保留常用位置且不产生空组', () => {
		const groups = buildLocationGroups({
			left: { path: '/home/u', label: '主目录', kind: 'home' },
			right: { path: '/home/u', label: '主目录', kind: 'home' },
			home: '/home/u',
			workspaceFolders: [],
		});
		expect(groups.map(group => group.title)).toEqual(['常用位置']);
		expect(groups[0]!.locations.map(item => item.label)).toEqual(['主目录']);
	});
});
