import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { ReadTextPreview } from '../../../../../src/application/readonly/index.js';
import { FsTextPrefixReader } from '../../../../../src/adapters/outbound/fs/text-prefix-reader.js';

const tempDirs: string[] = [];

function withTempFile(content: Buffer | string, name = 'sample.txt'): string {
	const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wispkit-ro-'));
	tempDirs.push(dir);
	const file = path.join(dir, name);
	fs.writeFileSync(file, content as never);
	return file;
}

afterEach(() => {
	for (const dir of tempDirs.splice(0)) {
		fs.rmSync(dir, { recursive: true, force: true });
	}
});

describe('FsTextPrefixReader + ReadTextPreview（真实临时文件）', () => {
	it('按字节截断：大于上限的文件只读上限那么多字节', async () => {
		const file = withTempFile('0123456789\n'.repeat(5000), 'big.log');
		const preview = await new ReadTextPreview(new FsTextPrefixReader()).execute(file, 1024, 100000);
		expect(preview.totalBytes).toBeGreaterThan(1024);
		expect(preview.shownBytes).toBe(1024);
		expect(preview.truncated).toBe(true);
	});

	it('按行截断：shownLines 不超过上限', async () => {
		const file = withTempFile(Array.from({ length: 500 }, (_, i) => `line ${i}`).join('\n'), 'lines.txt');
		const preview = await new ReadTextPreview(new FsTextPrefixReader()).execute(file, 10 * 1024 * 1024, 50);
		expect(preview.shownLines).toBe(50);
		expect(preview.truncated).toBe(true);
		expect(preview.text.includes('line 100')).toBe(false);
	});

	it('小文件完整读出且不标记截断', async () => {
		const file = withTempFile('hello\nworld', 'small.txt');
		const preview = await new ReadTextPreview(new FsTextPrefixReader()).execute(file, 65536, 800);
		expect(preview.text).toBe('hello\nworld');
		expect(preview.truncated).toBe(false);
	});

	it('空文件不抛异常', async () => {
		const file = withTempFile('', 'empty.txt');
		const preview = await new ReadTextPreview(new FsTextPrefixReader()).execute(file, 65536, 800);
		expect(preview.text).toBe('');
		expect(preview.shownBytes).toBe(0);
	});

	it('带 UTF-8 BOM 的中文文件正确解码', async () => {
		const content = Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), Buffer.from('你好，世界', 'utf8')]);
		const file = withTempFile(content, 'bom.txt');
		const preview = await new ReadTextPreview(new FsTextPrefixReader()).execute(file, 65536, 800);
		expect(preview.text).toBe('你好，世界');
	});
});
