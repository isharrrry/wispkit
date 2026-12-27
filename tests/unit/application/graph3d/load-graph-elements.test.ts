import { describe, expect, it } from 'vitest';
import { LoadGraphElements } from '../../../../src/application/graph3d/index.js';

describe('LoadGraphElements 用例', () => {
	it('从 Markdown 源解析 Mermaid 围栏与 ASCII 树', () => {
		const useCase = new LoadGraphElements();
		const elements = useCase.execute({
			kind: 'markdown',
			text: '```mermaid\ngraph TD\nA-->B\n```\n\n```text\n├── src\n└── index.ts\n```\n',
			fallbackName: 'doc',
		});
		expect(elements.length).toBeGreaterThanOrEqual(1);
		expect(elements.some(element => element.kind === 'flowchart')).toBe(true);
	});

	it('从独立 Mermaid 文件解析单图', () => {
		const elements = new LoadGraphElements().execute({
			kind: 'mermaid',
			text: 'graph TD\nA-->B',
			fallbackName: 'diagram',
		});
		expect(elements).toHaveLength(1);
		expect(elements[0]?.kind).toBe('flowchart');
		expect(elements[0]?.nodes.length).toBe(2);
	});

	it('空源返回空数组', () => {
		expect(new LoadGraphElements().execute({ kind: 'markdown', text: '' })).toEqual([]);
		expect(new LoadGraphElements().execute({ kind: 'mermaid', text: '\n\n' })).toEqual([]);
	});
});
