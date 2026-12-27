import { describe, expect, it } from 'vitest';
import { createPosixPathOps } from '../../../../src/application/shared/path-ops.js';
import {
	classifyExternalChange,
	DEFAULT_STORAGE_RELATIVE,
	resolveStoragePath,
	setPathOps,
	setTempNameFactory,
	temporarySiblingPath,
	writeFileAtomically,
	type AtomicWriteOperations,
} from '../../../../src/application/resource-tree/index.js';

class MemoryFs implements AtomicWriteOperations<string> {
	public readonly files = new Map<string, string>();
	public failWrite = false;
	public failRename = false;

	public async writeFile(target: string, data: Uint8Array): Promise<void> {
		if (this.failWrite) {
			throw new Error('disk full');
		}
		this.files.set(target, new TextDecoder().decode(data));
	}

	public async rename(source: string, target: string): Promise<void> {
		if (this.failRename) {
			throw new Error('EPERM');
		}
		const content = this.files.get(source);
		if (content === undefined) {
			throw new Error('ENOENT');
		}
		this.files.delete(source);
		this.files.set(target, content);
	}

	public async delete(target: string): Promise<void> {
		this.files.delete(target);
	}
}

describe('resourceTree/storage-core 注入与原子写', () => {
	it('注入 TempNameFactory 后 temporarySiblingPath 用它且与目标同目录', () => {
		setTempNameFactory({ next: () => 'fixed-suffix' });
		expect(temporarySiblingPath('/t/a.json')).toBe('/t/a.json.tmp-fixed-suffix');
	});

	it('resolveStoragePath 按注入 PathOps 解析相对路径与默认文件', () => {
		setPathOps(createPosixPathOps('/'));
		const folders = [{ name: 'root', fsPath: '/home/user' }];
		expect(resolveStoragePath('', folders).path).toBe(`/home/user/${DEFAULT_STORAGE_RELATIVE}`);
		expect(resolveStoragePath('config/tree.json', folders).path).toBe('/home/user/config/tree.json');
	});

	it('classifyExternalChange 分类四类外部变化', () => {
		expect(classifyExternalChange(undefined, undefined)).toBe('none');
		expect(classifyExternalChange(undefined, 'x')).toBe('created');
		expect(classifyExternalChange('x', undefined)).toBe('deleted');
		expect(classifyExternalChange('x', 'y')).toBe('modified');
		expect(classifyExternalChange('x', 'x')).toBe('none');
	});

	it('writeFileAtomically 成功后替换目标并清理临时文件', async () => {
		const memory = new MemoryFs();
		memory.files.set('tree.json', 'old');
		await writeFileAtomically(memory, 'tree.json', 'tree.json.tmp', new TextEncoder().encode('new'));
		expect(memory.files.get('tree.json')).toBe('new');
		expect(memory.files.has('tree.json.tmp')).toBe(false);
	});

	it('writeFileAtomically 写临时文件失败时旧文件保持不动', async () => {
		const memory = new MemoryFs();
		memory.files.set('tree.json', 'old');
		memory.failWrite = true;
		await expect(writeFileAtomically(memory, 'tree.json', 'tree.json.tmp', new TextEncoder().encode('new')))
			.rejects.toThrow('disk full');
		expect(memory.files.get('tree.json')).toBe('old');
		expect(memory.files.has('tree.json.tmp')).toBe(false);
	});
});
