import { describe, expect, it } from 'vitest';
import { DarwinStorageProbe } from '../../../../../src/adapters/outbound/storage/darwin-storage-probe.js';

describe('DarwinStorageProbe 出站适配器', () => {
	it('把 mount 输出解析为 posix 快照（真实块设备与网络共享都在快照内）', async () => {
		let runs = 0;
		const probe = new DarwinStorageProbe(() => {
			runs += 1;
			return Promise.resolve([
				'/dev/disk3s1s1 on / (apfs, local, read-only, journaled)',
				'/dev/disk3s5 on /System/Volumes/Data (apfs, local, journaled)',
				'//user@host/share on /Volumes/share (smbfs, nodev, mounted by user)',
				'devfs on /dev (devfs, local, nobrowse)',
				'',
			].join('\n'));
		});
		const snapshot = await probe.probe();
		expect(snapshot).toEqual({
			kind: 'posix',
			mounts: [
				{ device: '/dev/disk3s1s1', path: '/', fsType: 'apfs' },
				{ device: '/dev/disk3s5', path: '/System/Volumes/Data', fsType: 'apfs' },
				{ device: '//user@host/share', path: '/Volumes/share', fsType: 'smbfs' },
				{ device: 'devfs', path: '/dev', fsType: 'devfs' },
			],
		});
		expect(runs).toBe(1);
	});

	it('mount 输出为空时返回空挂载表，而不是抛错或伪造设备', async () => {
		const snapshot = await new DarwinStorageProbe(() => Promise.resolve('')).probe();
		expect(snapshot).toEqual({ kind: 'posix', mounts: [] });
	});

	it('mount 命令失败时把底层错误传播给用例', async () => {
		const failure = new Error('mount: command failed');
		await expect(new DarwinStorageProbe(() => Promise.reject(failure)).probe()).rejects.toBe(failure);
	});
});
