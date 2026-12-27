import { describe, expect, it } from 'vitest';
import {
	LinuxStorageProbe,
	type LinuxFileSystem,
} from '../../../../../src/adapters/outbound/storage/linux-storage-probe.js';

describe('LinuxStorageProbe 出站适配器', () => {
	it('读取 /proc/mounts 与 /sys/block/*/removable，只有内容为 1 的块设备被标为可移动', async () => {
		const files: Record<string, string> = {
			'/proc/mounts': [
				'/dev/sda1 / ext4 rw,relatime 0 0',
				'/dev/sdb1 /media/usb vfat rw 0 0',
				'/dev/sdc1 /mnt/slow ntfs rw 0 0',
			].join('\n'),
			'/sys/block/sda/removable': '0\n',
			'/sys/block/sdb/removable': ' 1 \n',
			'/sys/block/sdc/removable': 'garbage',
		};
		const reads: string[] = [];
		const dirs: string[] = [];
		const fileSystem: LinuxFileSystem = {
			readFile: (path, encoding) => {
				reads.push(`${path}|${encoding}`);
				const content = files[path];
				return content === undefined ? Promise.reject(new Error(`ENOENT:${path}`)) : Promise.resolve(content);
			},
			readdir: path => {
				dirs.push(path);
				return Promise.resolve(['sda', 'sdb', 'sdc', 'missing']);
			},
		};
		const snapshot = await new LinuxStorageProbe(fileSystem).probe();
		expect(snapshot).toEqual({
			kind: 'posix',
			mounts: [
				{ device: '/dev/sda1', path: '/', fsType: 'ext4' },
				{ device: '/dev/sdb1', path: '/media/usb', fsType: 'vfat' },
				{ device: '/dev/sdc1', path: '/mnt/slow', fsType: 'ntfs' },
			],
			removable: new Set(['/dev/sdb']),
		});
		expect(dirs).toEqual(['/sys/block']);
		expect(reads[0]).toBe('/proc/mounts|utf8');
		expect(reads.slice(1).sort()).toEqual([
			'/sys/block/missing/removable|utf8',
			'/sys/block/sda/removable|utf8',
			'/sys/block/sdb/removable|utf8',
			'/sys/block/sdc/removable|utf8',
		]);
	});

	it('某个块设备缺少 removable 属性时只忽略该设备，不影响其余挂载表', async () => {
		const reads: string[] = [];
		const fileSystem: LinuxFileSystem = {
			readFile: path => {
				reads.push(path);
				if (path === '/proc/mounts') {
					return Promise.resolve('/dev/nvme0n1p1 /boot vfat rw 0 0\n');
				}
				return path === '/sys/block/nvme0n1/removable'
					? Promise.resolve('1')
					: Promise.reject(new Error('EACCES'));
			},
			readdir: () => Promise.resolve(['nvme0n1', 'loop0']),
		};
		const snapshot = await new LinuxStorageProbe(fileSystem).probe();
		expect(snapshot).toEqual({
			kind: 'posix',
			mounts: [{ device: '/dev/nvme0n1p1', path: '/boot', fsType: 'vfat' }],
			removable: new Set(['/dev/nvme0n1']),
		});
		expect(reads).toEqual([
			'/proc/mounts',
			'/sys/block/nvme0n1/removable',
			'/sys/block/loop0/removable',
		]);
	});

	it('/sys/block 不存在或不可读时仍返回挂载表，可移动集合为空', async () => {
		const fileSystem: LinuxFileSystem = {
			readFile: path => path === '/proc/mounts'
				? Promise.resolve('/dev/sda1 / ext4 rw 0 0\n')
				: Promise.reject(new Error('unexpected read')),
			readdir: () => Promise.reject(new Error('ENOENT:/sys/block')),
		};
		const snapshot = await new LinuxStorageProbe(fileSystem).probe();
		expect(snapshot).toEqual({
			kind: 'posix',
			mounts: [{ device: '/dev/sda1', path: '/', fsType: 'ext4' }],
			removable: new Set<string>(),
		});
	});

	it('/proc/mounts 读取失败时把底层错误抛给调用方，不继续读取 /sys/block', async () => {
		const failure = Object.assign(new Error('ENOENT:/proc/mounts'), { code: 'ENOENT' });
		let readdirCalls = 0;
		const fileSystem: LinuxFileSystem = {
			readFile: () => Promise.reject(failure),
			readdir: () => {
				readdirCalls += 1;
				return Promise.resolve([]);
			},
		};
		await expect(new LinuxStorageProbe(fileSystem).probe()).rejects.toBe(failure);
		expect(readdirCalls).toBe(0);
	});
});
