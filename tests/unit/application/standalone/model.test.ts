import { describe, expect, it } from 'vitest';
import { createPosixPathOps } from '../../../../src/application/shared/path-ops.js';
import {
	binaryKindForPath,
	isInside,
	lowerExtension,
	parseViewKind,
	viewKindForPath,
	VIEW_KINDS,
} from '../../../../src/application/standalone/index.js';

describe('viewKindForPath 按扩展名路由', () => {
	it('复合后缀优先，并覆盖上游专用格式', () => {
		expect(viewKindForPath('a.TREE.md')).toBe('treemd');
		expect(viewKindForPath('a.tree.md/b.md')).toBe('markdown');
		for (const ext of ['dll', 'SO', 'out', 'a', 'o']) { expect(viewKindForPath(`x.${ext}`)).toBe('drawcode'); }
		for (const ext of ['csv', 'TSV', 'parquet', 'mat', 'mf4']) { expect(viewKindForPath(`x.${ext}`)).toBe('flowscope'); }
	});
	it('路由 Markdown / Mermaid / HTML / XAML', () => {
		expect(viewKindForPath('/a/b.md')).toBe('markdown');
		expect(viewKindForPath('C:\\x\\y.markdown')).toBe('markdown');
		expect(viewKindForPath('/a/b.mmd')).toBe('mermaid');
		expect(viewKindForPath('/a/b.mermaid')).toBe('mermaid');
		expect(viewKindForPath('/a/b.html')).toBe('html');
		expect(viewKindForPath('/a/b.htm')).toBe('html');
		expect(viewKindForPath('/a/b.xaml')).toBe('xaml');
		expect(viewKindForPath('/a/b.xaml.cs')).toBe('xaml');
	});

	it('路由图片 / 视频', () => {
		expect(viewKindForPath('/a/b.png')).toBe('image');
		expect(viewKindForPath('/a/b.SVG')).toBe('image');
		expect(viewKindForPath('/a/b.mp4')).toBe('video');
		expect(viewKindForPath('/a/b.MKV')).toBe('video');
	});

	it('路由二进制与只读兜底', () => {
		expect(viewKindForPath('/a/b.lnk')).toBe('binary');
		expect(viewKindForPath('/a/b.exe')).toBe('binary');
		expect(viewKindForPath('/a/b.txt')).toBe('readonly');
		expect(viewKindForPath('/a/b.ts')).toBe('readonly');
	});
});

describe('binaryKindForPath', () => {
	it('区分 lnk / pe', () => {
		expect(binaryKindForPath('x.lnk')).toBe('lnk');
		expect(binaryKindForPath('x.EXE')).toBe('pe');
		expect(binaryKindForPath('x.md')).toBeUndefined();
	});
});

describe('parseViewKind', () => {
	it('合法与非法值', () => {
		expect(parseViewKind('markdown')).toBe('markdown');
		expect(parseViewKind('storage')).toBe('storage');
		expect(parseViewKind('bogus')).toBeUndefined();
		expect(parseViewKind(undefined)).toBeUndefined();
		expect(parseViewKind('')).toBeUndefined();
	});
	it('VIEW_KINDS 全覆盖 16 种', () => {
		expect(VIEW_KINDS).toHaveLength(16);
		for (const kind of VIEW_KINDS) {
			expect(parseViewKind(kind)).toBe(kind);
		}
	});
});

describe('lowerExtension', () => {
	it('取小写扩展名', () => {
		expect(lowerExtension('a/b/c.MD')).toBe('.md');
		expect(lowerExtension('a/b/c')).toBe('');
		expect(lowerExtension('a/b/c.xaml.cs')).toBe('.cs');
	});
});

describe('isInside 纯路径白名单判定', () => {
	const pathOps = createPosixPathOps('/');
	it('根内 / 根本身 / 越界', () => {
		expect(isInside('/root', '/root/a/b', pathOps)).toBe(true);
		expect(isInside('/root', '/root', pathOps)).toBe(true);
		expect(isInside('/root', '/root2/a', pathOps)).toBe(false);
		expect(isInside('/root', '/etc/passwd', pathOps)).toBe(false);
	});
});
