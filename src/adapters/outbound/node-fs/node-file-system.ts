import * as fs from 'node:fs/promises';
import * as path from 'node:path';
import type { FileEntry, FileSystem, StatResult } from '../../../application/standalone/index.js';

/**
 * `FileSystem` 端口的 Node 实现。只依赖 `node:fs/promises`，不读 `process.env`。
 * 回收站删除由调用方决定是否注入 PowerShell 策略，这里只提供直接删除语义。
 */
export class NodeFileSystem implements FileSystem {
	public async readFile(filePath: string): Promise<Uint8Array> {
		const buffer = await fs.readFile(filePath);
		return new Uint8Array(buffer.buffer, buffer.byteOffset, buffer.byteLength);
	}

	public async readText(filePath: string): Promise<string> {
		return fs.readFile(filePath, 'utf8');
	}

	public async readDirectory(directoryPath: string): Promise<readonly FileEntry[]> {
		const entries = await fs.readdir(directoryPath, { withFileTypes: true });
		const out: FileEntry[] = [];
		for (const entry of entries) {
			const fullPath = path.join(directoryPath, entry.name);
			const isDirectory = entry.isDirectory();
			let size = 0;
			let mtimeMs = 0;
			try {
				const stats = await fs.stat(fullPath);
				size = stats.size;
				mtimeMs = stats.mtimeMs;
			} catch {
				// 条目在列出后消失：保留零值，不拖垮整层
			}
			out.push({ name: entry.name, path: fullPath, isDirectory, size, mtimeMs });
		}
		return out;
	}

	public async stat(filePath: string): Promise<StatResult> {
		const stats = await fs.stat(filePath);
		return { size: stats.size, mtimeMs: stats.mtimeMs, isDirectory: stats.isDirectory() };
	}

	public async writeFile(filePath: string, data: Uint8Array): Promise<void> {
		await fs.writeFile(filePath, data);
	}

	public async rename(from: string, to: string): Promise<void> {
		await fs.rename(from, to);
	}

	public async delete(filePath: string, recursive: boolean): Promise<void> {
		await fs.rm(filePath, { recursive, force: false });
	}

	public async copy(from: string, to: string): Promise<void> {
		await fs.cp(from, to, { recursive: true });
	}

	public async realpath(filePath: string): Promise<string> {
		return fs.realpath(filePath);
	}

	public async createDirectory(directoryPath: string): Promise<void> {
		await fs.mkdir(directoryPath, { recursive: true });
	}

	public async exists(filePath: string): Promise<boolean> {
		try {
			await fs.access(filePath);
			return true;
		} catch {
			return false;
		}
	}
}
