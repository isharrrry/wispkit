import { describe, expect, it } from 'vitest';
import { createPosixPathOps } from '../../../../src/application/shared/path-ops.js';
import {
	DEFAULT_COLUMNS,
	extensionOf,
	fileCategory,
	formatCell,
	formatMode,
	formatSize,
	formatTime,
	parseSortState,
	parseToolConfig,
	resolveColumns,
	resolveToolInvocation,
	sortEntries,
	toolVariables,
	uniqueName,
	pasteTargetNames,
	resolvePasteDirectory,
	validateEntryName,
	deleteConfirmation,
	manifestPaths,
	parseManifest,
	resolveEntryPath,
	decodeDataUrl,
	sanitizeSuggestedStem,
	storageTypesFor,
} from '../../../../src/application/subtree/index.js';
import type { TreeEntry } from '../../../../src/application/subtree/index.js';

const pathOps = createPosixPathOps();

function entry(overrides: Partial<TreeEntry> = {}): TreeEntry {
	return {
		name: 'a.txt',
		path: '/x/a.txt',
		isDirectory: false,
		size: 1536,
		mtime: new Date(2024, 0, 2, 3, 4, 5).getTime(),
		ctime: 0,
		atime: 0,
		mode: 0o644,
		...overrides,
	};
}

describe('subtree 纯模型：列 / 排序', () => {
	it('列解析：过滤未知项、去重、空配置回退默认列', () => {
		expect(resolveColumns(['name', 'size', 'bogus'])).toEqual(['name', 'size']);
		expect(resolveColumns(['name', 'name', 'size'])).toEqual(['name', 'size']);
		expect(resolveColumns([])).toEqual([...DEFAULT_COLUMNS]);
	});

	it('大小 / 时间 / 权限格式化', () => {
		expect(formatSize(1536)).toBe('1.5 KB');
		expect(formatSize(-1)).toBe('-');
		expect(formatTime(new Date(2024, 0, 2, 3, 4, 5).getTime())).toBe('2024-01-02 03:04:05');
		expect(formatMode(0o755)).toBe('rwxr-xr-x');
	});

	it('扩展名与类型归类', () => {
		expect(extensionOf('a.tar.gz')).toBe('gz');
		expect(fileCategory(entry({ name: 'a.ts' }))).toBe('代码');
		expect(fileCategory(entry({ name: 'src', isDirectory: true }))).toBe('文件夹');
	});

	it('单元格格式化', () => {
		expect(formatCell('name', entry(), { owner: 'tester' })).toBe('a.txt');
		expect(formatCell('size', entry(), { owner: 'tester' })).toBe('1.5 KB');
		expect(formatCell('owner', entry(), { owner: '' })).toBe('-');
	});

	it('排序：文件夹始终在前，方向只作用于组内', () => {
		const entries = [entry({ name: 'b.txt' }), entry({ name: 'zdir', isDirectory: true }), entry({ name: 'a.txt' })];
		expect(sortEntries(entries, { key: 'name', direction: 'desc' }, 'o').map(e => e.name)).toEqual(['zdir', 'b.txt', 'a.txt']);
		expect(parseSortState('mtime', 'asc', ['name', 'size'])).toBeUndefined();
	});
});

describe('subtree 纯模型：工具配置与 PathOps', () => {
	it('toolVariables 用注入的 PathOps 算目录，workspaceFolder 缺省为空串', () => {
		const vars = toolVariables(entry(), pathOps, '/ws');
		expect(vars.dir).toBe('/x');
		expect(vars.workspaceFolder).toBe('/ws');
		expect(toolVariables(entry(), pathOps).workspaceFolder).toBe('');
	});

	it('resolveToolInvocation 展开变量与参数', () => {
		const tool = parseToolConfig({ label: 'x', command: 'cp', args: ['${file}', '含 空格'] })!;
		const invocation = resolveToolInvocation(tool, entry(), pathOps);
		expect(invocation.command).toBe('cp');
		expect(invocation.args).toEqual(['/x/a.txt', '含 空格']);
	});
});

describe('subtree 纯模型：文件操作', () => {
	it('名字校验与冲突让位', () => {
		expect(validateEntryName('a/b.txt')).toMatch(/路径分隔符/);
		expect(validateEntryName('CON')).toMatch(/保留名/);
		expect(uniqueName(new Set(['a.txt']), 'a.txt')).toBe('a 副本.txt');
		expect(uniqueName(new Set(['A.TXT']), 'a.txt')).toBe('a 副本.txt');
	});

	it('粘贴目标名与落点目录', () => {
		expect(pasteTargetNames(['/x/a.txt', '/y/a.txt'], new Set(['a.txt']), p => p.split('/').pop()!)).toEqual(['a 副本.txt', 'a 副本 2.txt']);
		expect(resolvePasteDirectory(['/demo/sub'], p => p.endsWith('sub'), p => pathOps.dirname(p), '/demo')).toBe('/demo/sub');
		expect(resolvePasteDirectory([], () => false, p => pathOps.dirname(p), '/demo')).toBe('/demo');
	});

	it('删除确认文案', () => {
		expect(deleteConfirmation(1, 'a.txt')).toMatch(/a\.txt/);
		expect(deleteConfirmation(3, 'a.txt')).toMatch(/3 项/);
	});
});

describe('subtree 纯模型：WispkitView 清单', () => {
	it('查找顺序与 entry 越界校验', () => {
		expect(manifestPaths('/proj', pathOps)).toEqual(['/proj/.WispkitView/Wispkit.json', '/proj/Wispkit.json']);
		expect(resolveEntryPath('/proj', '.WispkitView/index.html', pathOps)).toBe('/proj/.WispkitView/index.html');
		expect(resolveEntryPath('/proj', '../outside.html', pathOps)).toBeUndefined();
	});

	it('解析合法配置与缺字段报错', () => {
		expect(parseManifest('{"entry":"a.html","openWith":"wispkit.html"}').manifest?.entry).toBe('a.html');
		expect(parseManifest('{"entry":"a.html"}').error).toMatch(/openWith/);
	});
});

describe('subtree 纯模型：拖入解析', () => {
	it('decodeDataUrl 返回 Uint8Array（非 Buffer），字节与 Buffer 一致', () => {
		const decoded = decodeDataUrl('data:image/png;base64,iVBORw0KGgo=')!;
		expect(decoded.mime).toBe('image/png');
		expect(ArrayBuffer.isView(decoded.bytes)).toBe(true);
		expect([...decoded.bytes]).toEqual([...Buffer.from('iVBORw0KGgo=', 'base64')]);
		expect(decodeDataUrl('not a data url')).toBeUndefined();
	});

	it('文件名建议与存储类型', () => {
		expect(sanitizeSuggestedStem('## 项目 架构\n第二行')).toBe('项目 架构');
		expect(sanitizeSuggestedStem('### --- !!!')).toBeUndefined();
		expect(storageTypesFor('text/plain').map(t => t.extension)).toEqual(['.txt', '.md']);
	});
});
