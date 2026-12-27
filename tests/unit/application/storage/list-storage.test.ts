import { describe, expect, it } from 'vitest';
import { ListStorage, StorageEnumerationError } from '../../../../src/application/storage/index.js';
import type { StorageProbe, StorageSnapshot } from '../../../../src/application/storage/index.js';

const GIB = 1024 ** 3;
const MIB = 1024 ** 2;

function spyProbe(result: StorageSnapshot): { readonly probe: StorageProbe; calls: () => number } {
	let calls = 0;
	return {
		probe: {
			probe: () => {
				calls += 1;
				return Promise.resolve(result);
			},
		},
		calls: () => calls,
	};
}

describe('ListStorage 用例', () => {
	it('Windows 快照经出站端口读入后组装成设备树，只调用一次端口', async () => {
		const snapshot: StorageSnapshot = {
			kind: 'windows',
			snapshot: {
				disks: [{ deviceId: '\\\\.\\PHYSICALDRIVE0', index: 0, model: 'System Disk', mediaType: 'Fixed', interfaceType: 'NVMe', size: 1 * GIB }],
				partitions: [{ deviceId: 'Disk #0, Partition #0', diskIndex: 0, index: 0, name: 'Primary', size: 1 * GIB, type: 'GPT: Basic Data' }],
				volumes: [{ deviceId: 'C:', driveType: 3, label: 'WIN', size: 1 * GIB, freeSpace: 512 * MIB }],
				diskPartitions: [{ disk: '\\\\.\\PHYSICALDRIVE0', partition: 'Disk #0, Partition #0' }],
				partitionVolumes: [{ partition: 'Disk #0, Partition #0', volume: 'C:' }],
			},
		};
		const spy = spyProbe(snapshot);
		const useCase = new ListStorage(spy.probe);
		const pending = useCase.execute();
		expect(pending).toBeInstanceOf(Promise);
		const listing = await pending;
		expect(spy.calls()).toBe(1);
		expect(listing.devices).toHaveLength(1);
		expect(listing.devices[0]).toMatchObject({
			type: 'storageDevice',
			id: 'storage:disk:0',
			name: 'System Disk（磁盘 0）',
			kind: 'disk',
		});
		expect(listing.devices[0]?.children).toHaveLength(1);
		expect(listing.devices[0]?.children[0]).toMatchObject({
			type: 'folder',
			storageMount: true,
			id: 'storage:mount:C:\\',
			name: 'C: WIN',
			path: 'C:\\',
			sizeText: '1.00 GB，可用 512 MB',
		});
	});

	it('POSIX 快照按挂载表组装，并把端口给出的 removable 集合传给领域模型', async () => {
		const snapshot: StorageSnapshot = {
			kind: 'posix',
			mounts: [
				{ device: '/dev/sda1', path: '/', fsType: 'ext4' },
				{ device: '/dev/sdb1', path: '/media/usb', fsType: 'vfat' },
			],
			removable: new Set(['/dev/sdb']),
		};
		const spy = spyProbe(snapshot);
		const listing = await new ListStorage(spy.probe).execute();
		expect(spy.calls()).toBe(1);
		expect(listing.devices.map(device => device.id)).toEqual(['storage:block:/dev/sda', 'storage:block:/dev/sdb']);
		expect(listing.devices[0]).toMatchObject({ kind: 'disk', name: '磁盘 sda' });
		expect(listing.devices[1]).toMatchObject({ kind: 'removable', name: '磁盘 sdb（可移动）' });
		expect(listing.devices[1]?.children[0]).toMatchObject({ id: 'storage:mount:/media/usb', name: '/media/usb（vfat）' });
	});

	it('POSIX 快照省略 removable 时所有块设备都按固定磁盘处理', async () => {
		const snapshot: StorageSnapshot = {
			kind: 'posix',
			mounts: [{ device: '/dev/sdb1', path: '/media/usb', fsType: 'vfat' }],
		};
		const listing = await new ListStorage(spyProbe(snapshot).probe).execute();
		expect(listing.devices).toHaveLength(1);
		expect(listing.devices[0]).toMatchObject({ kind: 'disk', name: '磁盘 sdb' });
	});

	it('平台适配器返回空快照时返回空列表，不在核心层伪造 UI 信息行', async () => {
		const windows: StorageSnapshot = {
			kind: 'windows',
			snapshot: { disks: [], partitions: [], volumes: [], diskPartitions: [], partitionVolumes: [] },
		};
		const posix: StorageSnapshot = { kind: 'posix', mounts: [] };
		await expect(new ListStorage(spyProbe(windows).probe).execute()).resolves.toEqual({ devices: [] });
		await expect(new ListStorage(spyProbe(posix).probe).execute()).resolves.toEqual({ devices: [] });
	});

	it('每次 execute 都重新经端口读取，不在用例内缓存外部探测结果', async () => {
		const spy = spyProbe({ kind: 'posix', mounts: [{ device: '/dev/sda1', path: '/', fsType: 'ext4' }] });
		const useCase = new ListStorage(spy.probe);
		const first = await useCase.execute();
		const second = await useCase.execute();
		expect(spy.calls()).toBe(2);
		expect(second).toEqual(first);
	});

	it('端口失败时把错误原样向调用方传播，不吞掉可诊断信息', async () => {
		const failure = new StorageEnumerationError('无法枚举系统存储器：CIM 不可用；备用方式也失败：Get-PSDrive 不可用');
		const useCase = new ListStorage({ probe: () => Promise.reject(failure) });
		const pending = useCase.execute();
		expect(pending).toBeInstanceOf(Promise);
		await expect(pending).rejects.toBe(failure);
		await expect(useCase.execute()).rejects.toMatchObject({
			name: 'StorageEnumerationError',
			message: '无法枚举系统存储器：CIM 不可用；备用方式也失败：Get-PSDrive 不可用',
		});
	});
});
