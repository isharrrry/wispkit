import { describe, expect, it } from 'vitest';
import { createPosixPathOps } from '../../../../src/application/shared/path-ops.js';
import {
	imageMimeFromPath,
	parseImageLink,
	resolveImageTarget,
	sniffImageMime,
} from '../../../../src/application/graph3d/index.js';

const PNG = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00]);

describe('graph3d 图片链接 / MIME 纯逻辑', () => {
	it('parseImageLink 解析括号与嵌套', () => {
		expect(parseImageLink('[图](img/a.png)')).toEqual({ alt: '图', target: 'img/a.png' });
		expect(parseImageLink('![图](img/a.png)')).toEqual({ alt: '图', target: 'img/a.png' });
		expect(parseImageLink('[图](Atlantis(1).png)')).toEqual({ alt: '图', target: 'Atlantis(1).png' });
		expect(parseImageLink('普通文字')).toBeUndefined();
	});

	it('sniffImageMime 按文件头识别', () => {
		expect(sniffImageMime(PNG)).toBe('image/png');
		expect(sniffImageMime(Uint8Array.from([1, 2, 3, 4]))).toBeUndefined();
	});

	it('imageMimeFromPath 大小写不敏感、剥查询串', () => {
		expect(imageMimeFromPath('a.PNG')).toBe('image/png');
		expect(imageMimeFromPath('a.png?v=1')).toBe('image/png');
		expect(imageMimeFromPath('a.svg')).toBeUndefined();
	});

	it('resolveImageTarget 用注入的 PathOps 解析相对路径与 file URI', () => {
		const posix = createPosixPathOps('/');
		expect(resolveImageTarget('img/a.png', '/docs', posix)).toBe('/docs/img/a.png');
		expect(resolveImageTarget('file:///docs/a.png', '/docs', posix)).toBe('/docs/a.png');
		expect(resolveImageTarget('   ', '/docs', posix)).toBeUndefined();
	});
});
