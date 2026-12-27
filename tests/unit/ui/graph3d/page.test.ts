import { describe, expect, it } from 'vitest';
import { renderGraph3dPage, type Graph3dPayload } from '../../../../src/ui/graph3d/page.js';

function payload(): Graph3dPayload {
	return {
		fileName: 'example.md',
		filePath: 'D:\\docs\\example.md',
		elements: [
			{
				id: 'g1',
				name: '图 · 流程图',
				kind: 'flowchart',
				language: 'mermaid',
				line: 1,
				source: 'graph TD\nA-->B',
				nodes: [{ id: 'a0', label: 'A' }, { id: 'a1', label: 'B' }],
				edges: [{ source: 'a0', target: 'a1' }],
			},
		],
	};
}

describe('renderGraph3dPage', () => {
	it('输出完整 HTML 骨架并把元素 JSON 放进 meta 数据', () => {
		const html = renderGraph3dPage({
			title: '3D 可视化浏览：example.md',
			csp: 'default-src none',
			nonce: 'abc123',
			runtimeScript: 'webview://media/dist/graph3d.js',
			runtimeStyle: 'webview://media/graph3d.css',
			payload: payload(),
		});
		expect(html).toContain('<!DOCTYPE html>');
		expect(html).toContain('id="wispkit-3d-data"');
		expect(html).toContain('wispkit-3d-merge');
		expect(html).toContain('webview://media/dist/graph3d.js');
	});

	it('元素名与节点写入 payload', () => {
		const html = renderGraph3dPage({
			title: 't',
			csp: 'c',
			nonce: 'n',
			runtimeScript: 's',
			runtimeStyle: 'r',
			payload: payload(),
		});
		expect(html).toContain('图 · 流程图');
		expect(html).toContain('example.md');
	});
});
