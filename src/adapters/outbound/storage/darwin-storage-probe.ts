import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import type { RawMountEntry, StorageProbe, StorageSnapshot } from '../../../application/storage/index.js';

/**
 * macOS 存储器探测：`mount` 输出里已经带文件系统类型和挂载路径，直接解析。
 * 只做只读查询；失败时抛错，由 provider 显示一条可诊断的信息行。
 */

const execFileAsync = promisify(execFile);

export type MountOutputReader = () => Promise<string>;

async function readMountOutput(): Promise<string> {
	const { stdout } = await execFileAsync('mount', [], {
		timeout: 10_000,
		maxBuffer: 2 * 1024 * 1024,
		encoding: 'utf8',
	});
	return stdout;
}

/**
 * 解析 macOS `mount` 输出：
 *   `/dev/disk3s1 on / (apfs, local, read-only, journaled)`
 *   `//user@host/share on /Volumes/share (smbfs, nodev, mounted by user)`
 */
export function parseMacMountOutput(text: string): RawMountEntry[] {
	const entries: RawMountEntry[] = [];
	for (const line of text.split(/\r?\n/)) {
		const match = /^(.+?) on (.+?) \(([^)]*)\)\s*$/.exec(line.trim());
		if (!match) {
			continue;
		}
		const [, device = '', mountPath = '', rawOptions = ''] = match;
		const options = rawOptions.split(',').map(item => item.trim()).filter(Boolean);
		entries.push({
			device: device.trim(),
			path: mountPath.trim(),
			fsType: options[0] ?? 'unknown',
		});
	}
	return entries;
}

export class DarwinStorageProbe implements StorageProbe {
	public constructor(private readonly readMount: MountOutputReader = readMountOutput) {}

	public async probe(): Promise<StorageSnapshot> {
		const mounts = parseMacMountOutput(await this.readMount());
		return { kind: 'posix', mounts };
	}
}
