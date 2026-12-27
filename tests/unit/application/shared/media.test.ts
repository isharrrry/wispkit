import { describe, expect, it } from 'vitest';
import {
	decodeDataUri,
	findMediaSource,
	isAbsoluteTarget,
	isRemoteTarget,
	targetSegments,
} from '../../../../src/application/shared/media/parse.js';
import {
	IMAGE_EXTENSIONS,
	VIDEO_EXTENSIONS,
	fileExtension,
	isImagePath,
	isNativelyDecodedImage,
	isVectorImagePath,
	isVideoPath,
} from '../../../../src/application/shared/media/formats.js';
describe('application/shared/media：新核心去 Buffer 化', () => {
	it('decodeDataUri 返回 Uint8Array（不是 Buffer）并能解出 base64 / URL 编码内容', () => {
		const base64 = decodeDataUri('data:image/png;base64,aGk=');
		expect(base64).toBeInstanceOf(Uint8Array);
		expect(Buffer.isBuffer(base64)).toBe(false);
		expect(base64 && new TextDecoder().decode(base64)).toBe('hi');

		const encoded = decodeDataUri('data:image/svg+xml,%3Csvg%2F%3E');
		expect(encoded).toBeInstanceOf(Uint8Array);
		expect(Buffer.isBuffer(encoded)).toBe(false);
		expect(encoded && new TextDecoder().decode(encoded)).toBe('<svg/>');
		expect(decodeDataUri('https://x/a.png')).toBeUndefined();
	});

	it('findMediaSource / 路径判定 / targetSegments 行为保持', () => {
		const text = '前文\n\n```mermaid\nflowchart LR\nA-->B\n```\n\n![alt](img/a.png)\n';
		expect(findMediaSource(text, 'mermaid', 0)?.body).toBe('flowchart LR\nA-->B');
		expect(findMediaSource(text, 'image', 0)?.target).toBe('img/a.png');
		expect(findMediaSource(text, 'drawio', 0)).toBeUndefined();
		expect(isAbsoluteTarget('D:\\a\\b.png')).toBe(true);
		expect(isRemoteTarget('data:image/png;base64,AA')).toBe(true);
		expect(targetSegments('./a/b.png?x=1#frag')).toEqual(['a', 'b.png']);
		expect(targetSegments('../x%20y.png')).toEqual(['..', 'x y.png']);
	});
});

describe('application/shared/media：扩展名清单', () => {
	it('图片 / 视频判定与格式分类', () => {
		expect(IMAGE_EXTENSIONS).toContain('heic');
		expect(VIDEO_EXTENSIONS).toContain('mkv');
		expect(fileExtension('D:\\a\\PIC.PNG?raw=1')).toBe('png');
		expect(isImagePath('a/b.svg')).toBe(true);
		expect(isVectorImagePath('a/b.svg')).toBe(true);
		expect(isNativelyDecodedImage('a/b.webp')).toBe(true);
		expect(isNativelyDecodedImage('a/b.heic')).toBe(false);
		expect(isImagePath('a/b.ts')).toBe(false);
		expect(isVideoPath('a/b.ts')).toBe(false);
		expect(isVideoPath('a/b.mp4')).toBe(true);
		expect(fileExtension('noext')).toBe('');
	});
});
