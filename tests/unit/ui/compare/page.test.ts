import { describe, expect, it } from 'vitest';
import { renderComparePage, type CompareViewConfig } from '../../../../src/ui/compare/page.js';

const CONFIG: CompareViewConfig = {
	panes: [
		{ id: 'left', root: 'C:\\Users\\tester\\Desktop', title: '左侧' },
		{ id: 'right', root: 'C:\\Users\\tester\\Recent', title: '右侧' },
	],
	columns: [
		{ id: 'name', label: '名称', align: 'left', width: 260 },
		{ id: 'size', label: '大小', align: 'right', width: 90 },
	],
	locationGroups: [],
};

function html(): string {
	return renderComparePage({
		title: '对比浏览',
		csp: "script-src 'nonce-NONCE1'",
		nonce: 'NONCE1',
		runtimeScript: 'vscode-webview://abc/compare.js',
		runtimeStyle: 'vscode-webview://abc/compare.css',
		baseStyle: 'vscode-webview://abc/subtree.css',
		config: CONFIG,
	});
}

describe('ui/compare/page', () => {
	it('左右面板、分隔条与配置 meta 都落地，分隔条在两面板之间', () => {
		const value = html();
		expect(value).toContain('id="wispkit-compare-config"');
		expect(value).toContain('id="wispkit-compare-pane-left"');
		expect(value).toContain('id="wispkit-compare-pane-right"');
		expect(value).toContain('id="wispkit-compare-splitter"');
		const leftIndex = value.indexOf('id="wispkit-compare-pane-left"');
		const splitIndex = value.indexOf('id="wispkit-compare-splitter"');
		const rightIndex = value.indexOf('id="wispkit-compare-pane-right"');
		expect(leftIndex).toBeLessThan(splitIndex);
		expect(splitIndex).toBeLessThan(rightIndex);
	});

	it('列宽变量来自配置，脚本带 nonce，且页面无重复 id', () => {
		const value = html();
		expect(value).toContain('--wispkit-col-name:260px');
		expect(value).toContain('--wispkit-col-size:90px');
		expect(value).toContain('src="vscode-webview://abc/compare.js" nonce="NONCE1"');
		const ids = [...value.matchAll(/\sid="([^"]+)"/g)].map(match => match[1]);
		expect(new Set(ids).size).toBe(ids.length);
	});

	it('路径输入框与跳转按钮在两侧都渲染', () => {
		const value = html();
		expect(value).toContain('id="wispkit-compare-input-left"');
		expect(value).toContain('id="wispkit-compare-input-right"');
		expect(value).toContain('id="wispkit-compare-go-left"');
		expect(value).toContain('id="wispkit-compare-go-right"');
	});
});
