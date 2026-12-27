import * as fs from 'node:fs/promises';
import type { RawMountEntry, StorageProbe, StorageSnapshot } from '../../../application/storage/index.js';

/**
 * Linux 存储器探测：读 `/proc/mounts` 拿挂载表，读 `/sys/block/*\/removable` 判断 U 盘。
 * 只做只读查询；失败时抛错，由 provider 显示一条可诊断的信息行。
 */

export interface LinuxFileSystem {
	readFile(path: string, encoding: 'utf8'): Promise<string>;
	readdir(path: string): Promise<readonly string[]>;
}

const NODE_FILE_SYSTEM: LinuxFileSystem = {
	readFile: (path, encoding) => fs.readFile(path, encoding),
	readdir: path => fs.readdir(path),
};

function unescapeMountField(value: string): string {
	return value.replace(/\\([0-7]{3})/g, (_, code: string) => String.fromCharCode(parseInt(code, 8)));
}

/**
 * 解析 `/proc/mounts`（空格转义为 `\040` 等八进制）。
 * 测试时直接喂字符串，不需要真的在 Linux 上跑。
 */
export function parseProcMounts(text: string): RawMountEntry[] {
	const entries: RawMountEntry[] = [];
	for (const line of text.split(/\r?\n/)) {
		const [device, mountPath, fsType] = line.trim().split(/\s+/);
		if (device === undefined || mountPath === undefined || fsType === undefined || device.startsWith('#')) {
			continue;
		}
		entries.push({
			device: unescapeMountField(device),
			path: unescapeMountField(mountPath),
			fsType: unescapeMountField(fsType),
		});
	}
	return entries;
}

async function linuxRemovableSet(fileSystem: LinuxFileSystem): Promise<Set<string>> {
	const result = new Set<string>();
	try {
		const names = await fileSystem.readdir('/sys/block');
		await Promise.all(names.map(async name => {
			try {
				const value = (await fileSystem.readFile(`/sys/block/${name}/removable`, 'utf8')).trim();
				if (value === '1') {
					result.add(`/dev/${name}`);
				}
			} catch {
				// 某些块设备没有 removable 属性，忽略。
			}
		}));
	} catch {
		// 容器 / WSL 里可能没有 /sys/block；没有可移动标记不影响主列表。
	}
	return result;
}

export class LinuxStorageProbe implements StorageProbe {
	public constructor(private readonly fileSystem: LinuxFileSystem = NODE_FILE_SYSTEM) {}

	public async probe(): Promise<StorageSnapshot> {
		const text = await this.fileSystem.readFile('/proc/mounts', 'utf8');
		const removable = await linuxRemovableSet(this.fileSystem);
		return { kind: 'posix', mounts: parseProcMounts(text), removable };
	}
}
