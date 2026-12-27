import { describe, expect, it } from 'vitest';
import { createPosixPathOps } from '../../../../src/application/shared/path-ops.js';
import { AttachNodeImages, type GraphElement, type NodeImageReader } from '../../../../src/application/graph3d/index.js';

const PNG = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00]);

function sampleElement(label: string, name = '示例 · ASCII 树'): GraphElement {
	return {
		id: 'g1',
		name,
		kind: 'ascii-tree',
		language: 'text',
		line: 1,
		source: label,
		nodes: [
			{ id: 'a0', label },
			{ id: 'a1', label: '普通节点' },
		],
		edges: [{ source: 'a0', target: 'a1' }],
	};
}

function fakeReader(files: Record<string, Uint8Array>, maxBytes?: number): { reader: NodeImageReader; reads: string[] } {
	const reads: string[] = [];
	return {
		reader: {
			baseDir: '/docs',
			pathOps: createPosixPathOps('/'),
			async stat(fsPath: string) {
				const bytes = files[fsPath];
				return bytes ? { size: bytes.length } : undefined;
			},
			async read(fsPath: string) {
				reads.push(fsPath);
				return files[fsPath];
			},
			maxBytes,
		},
		reads,
	};
}

describe('AttachNodeImages 用例（端口注入）', () => {
	it('有效图片：标签换成 alt、挂 data URL', async () => {
		const { reader } = fakeReader({ '/docs/img/a.png': PNG });
		const elements = await new AttachNodeImages().execute([sampleElement('[图标](img/a.png)')], reader);
		const node = elements[0]?.nodes[0];
		expect(node?.label).toBe('图标');
		expect(node?.image?.alt).toBe('图标');
		expect(node?.image?.mime).toBe('image/png');
		expect(node?.image?.src.startsWith('data:image/png;base64,')).toBe(true);
		expect(elements[0]?.nodes[1]?.image).toBeUndefined();
	});

	it('文件不存在 / 非图片扩展名 / 文件头不可识别时保持原样', async () => {
		const cases: Array<[string, Record<string, Uint8Array>]> = [
			['[图](img/missing.png)', {}],
			['[图](img/a.txt)', { '/docs/img/a.txt': PNG }],
			['[图](img/fake.png)', { '/docs/img/fake.png': Uint8Array.from([1, 2, 3, 4]) }],
		];
		for (const [label, files] of cases) {
			const { reader } = fakeReader(files);
			const elements = await new AttachNodeImages().execute([sampleElement(label)], reader);
			expect(elements[0]?.nodes[0]?.image).toBeUndefined();
		}
	});

	it('非图片扩展名不做 IO', async () => {
		const { reader, reads } = fakeReader({ '/docs/img/a.txt': PNG });
		await new AttachNodeImages().execute([sampleElement('[图](img/a.txt)')], reader);
		expect(reads).toEqual([]);
	});

	it('同一路径被多个节点引用只读一次', async () => {
		const { reader, reads } = fakeReader({ '/docs/img/a.png': PNG });
		const element: GraphElement = {
			...sampleElement('[图](img/a.png)'),
			nodes: [
				{ id: 'a0', label: '[图](img/a.png)' },
				{ id: 'a1', label: '[另一张](img/a.png)' },
			],
			edges: [],
		};
		await new AttachNodeImages().execute([element], reader);
		expect(reads).toEqual(['/docs/img/a.png']);
	});
});
