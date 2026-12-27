import { describe, expect, it } from 'vitest';
import {
	baseBlockDevice,
	buildPosixStorageTree,
	buildWindowsStorageTree,
	driveTypeLabel,
	formatBytes,
	isStorageDevice,
	isStorageInfo,
	isStorageMount,
	makeInfoNode,
	posixDiskName,
} from '../../../../src/application/storage/model.js';
import type {
	RawMountEntry,
	StorageDeviceNode,
	StorageInfoNode,
	StorageMountNode,
	StorageNode,
	WindowsRawDisk,
	WindowsStorageSnapshot,
} from '../../../../src/application/storage/model.js';

const GIB = 1024 ** 3;
const MIB = 1024 ** 2;
const LOCAL_MOUNT_HINT = '单击在 Wispkit 子树浏览器中打开；右键菜单与上方资源树文件夹节点一致';
const NETWORK_MOUNT_HINT = '网络位置：展开后单击即可浏览；右键菜单与上方资源树文件夹节点一致';

function richWindowsSnapshot(): WindowsStorageSnapshot {
	return {
		disks: [
			{
				deviceId: '\\\\.\\PHYSICALDRIVE1',
				index: 1,
				model: 'USB Mass Storage Device',
				mediaType: 'Removable Media',
				interfaceType: 'USB',
				size: 64 * GIB,
			},
			{
				deviceId: '\\\\.\\PHYSICALDRIVE0',
				index: 0,
				model: 'NVMe System',
				mediaType: 'Fixed hard disk media',
				interfaceType: 'NVMe',
				size: 1 * GIB,
			},
		],
		partitions: [
			{ deviceId: 'Disk #1, Partition #0', diskIndex: 1, index: 0, name: 'USB Part', size: 64 * GIB, type: 'GPT: Basic Data' },
			{ deviceId: 'Disk #0, Partition #1', diskIndex: 0, index: 1, name: 'Recovery', size: 512 * MIB, type: 'GPT: Recovery' },
			{ deviceId: 'Disk #0, Partition #0', diskIndex: 0, index: 0, name: 'System', size: 128 * GIB, type: 'GPT: Basic Data' },
		],
		volumes: [
			{ deviceId: 'C:', driveType: 3, label: 'Win11', size: 128 * GIB, freeSpace: 64 * GIB },
			{ deviceId: 'E:', driveType: 3, label: '', size: 64 * GIB, freeSpace: 16 * GIB },
			{ deviceId: 'Z:', driveType: 4, label: 'Shared', size: 2 * 1024 ** 4, freeSpace: 1024 ** 4, providerName: '\\\\srv\\share' },
			{ deviceId: 'F:', driveType: 5, label: '' },
			{ deviceId: 'G:', driveType: 6 },
			{ deviceId: 'H:', driveType: 1, label: 'OEM' },
		],
		diskPartitions: [
			{ disk: '\\\\.\\PHYSICALDRIVE0', partition: 'Disk #0, Partition #0' },
			{ disk: '\\\\.\\PHYSICALDRIVE0', partition: 'Disk #0, Partition #1' },
			{ disk: '\\\\.\\PHYSICALDRIVE1', partition: 'Disk #1, Partition #0' },
		],
		partitionVolumes: [
			{ partition: 'Disk #0, Partition #0', volume: 'C:' },
			// 大小写不同仍应关联到 E:；卷映射按盘符不区分大小写。
			{ partition: 'Disk #1, Partition #0', volume: 'e:' },
		],
	};
}

function diskWith(overrides: Partial<WindowsRawDisk>): StorageDeviceNode[] {
	return buildWindowsStorageTree({
		disks: [{ deviceId: '\\\\.\\PHYSICALDRIVE2', index: 2, ...overrides }],
		partitions: [],
		volumes: [],
		diskPartitions: [],
		partitionVolumes: [],
	});
}

function mountOf(device: StorageDeviceNode, path: string): StorageMountNode {
	const found = device.children.find((child): child is StorageMountNode => child.type === 'folder' && child.path === path);
	if (!found) {
		throw new Error(`未找到挂载点 ${path}`);
	}
	return found;
}

describe('storage 领域模型：容量与卷类型', () => {
	it('formatBytes 按 1024 进制分档，并对未知/非法/负数返回空串', () => {
		expect(formatBytes(undefined)).toBe('');
		expect(formatBytes(Number.NaN)).toBe('');
		expect(formatBytes(Number.POSITIVE_INFINITY)).toBe('');
		expect(formatBytes(Number.NEGATIVE_INFINITY)).toBe('');
		expect(formatBytes(-1)).toBe('');
		expect(formatBytes(0)).toBe('0 B');
		expect(formatBytes(1023)).toBe('1023 B');
		expect(formatBytes(1024)).toBe('1.00 KB');
		expect(formatBytes(1536)).toBe('1.50 KB');
		expect(formatBytes(10 * 1024)).toBe('10.0 KB');
		expect(formatBytes(99 * 1024)).toBe('99.0 KB');
		expect(formatBytes(100 * 1024)).toBe('100 KB');
		expect(formatBytes(128 * GIB)).toBe('128 GB');
		expect(formatBytes(64 * GIB)).toBe('64.0 GB');
		expect(formatBytes(103316185088)).toBe('96.2 GB');
		expect(formatBytes(994801549312)).toBe('926 GB');
		expect(formatBytes(1024 ** 5)).toBe('1.00 PB');
		expect(formatBytes(1024 ** 6)).toBe('1024 PB');
	});

	it('driveTypeLabel 覆盖 Win32 卷类型，未知值回退为「卷」', () => {
		expect(driveTypeLabel(2)).toBe('可移动磁盘');
		expect(driveTypeLabel(3)).toBe('本地磁盘');
		expect(driveTypeLabel(4)).toBe('网络驱动器');
		expect(driveTypeLabel(5)).toBe('光盘');
		expect(driveTypeLabel(6)).toBe('RAM 磁盘');
		expect(driveTypeLabel(0)).toBe('卷');
		expect(driveTypeLabel(1)).toBe('卷');
		expect(driveTypeLabel(99)).toBe('卷');
	});

	it('makeInfoNode 生成不可浏览的信息行，类型守卫能区分三类节点', () => {
		const info = makeInfoNode('storage:err', '失败', '说明', '详情');
		expect(info).toEqual({ type: 'storageInfo', id: 'storage:err', name: '失败', description: '说明', tooltip: '详情', children: [] });
		const devices = buildWindowsStorageTree(richWindowsSnapshot());
		const device = devices[0] as StorageDeviceNode;
		const mount = mountOf(device, 'C:\\');
		expect(isStorageDevice(device)).toBe(true);
		expect(isStorageDevice(mount)).toBe(false);
		expect(isStorageDevice(info)).toBe(false);
		expect(isStorageInfo(info)).toBe(true);
		expect(isStorageInfo(device)).toBe(false);
		expect(isStorageInfo(mount)).toBe(false);
		expect(isStorageMount(mount)).toBe(true);
		expect(isStorageMount(device)).toBe(false);
		expect(isStorageMount(info)).toBe(false);
		// 运行时仍须验证 storageMount 标记，不能只凭 type='folder' 就把普通文件夹当挂载点。
		const plainFolder = { type: 'folder', id: 'f', name: 'f', path: '/x', children: [] } as unknown as StorageNode;
		expect(isStorageMount(plainFolder)).toBe(false);
	});
});

describe('storage 领域模型：Windows 设备树', () => {
	it('按磁盘序号排序、分区序号排序，并把盘符挂载点、未挂载分区、网络卷和其他卷归到正确位置', () => {
		const devices = buildWindowsStorageTree(richWindowsSnapshot());

		expect(devices.map(device => device.id)).toEqual([
			'storage:disk:0',
			'storage:disk:1',
			'storage:network',
			'storage:other',
		]);

		const [disk0, disk1, network, other] = devices as [StorageDeviceNode, StorageDeviceNode, StorageDeviceNode, StorageDeviceNode];
		expect(disk0.name).toBe('NVMe System（磁盘 0）');
		expect(disk0.kind).toBe('disk');
		expect(disk0.description).toBe('1.00 GB · 1 个挂载点');
		expect(disk0.tooltip.split('\n')).toEqual([
			'磁盘 0：NVMe System',
			'介质：Fixed hard disk media',
			'接口：NVMe',
			'容量：1.00 GB',
		]);
		expect(disk0.children.map(child => child.id)).toEqual([
			'storage:mount:C:\\',
			'storage:partition:Disk #0, Partition #1',
		]);

		expect(disk1.name).toBe('USB Mass Storage Device（磁盘 1）');
		expect(disk1.kind).toBe('removable');
		expect(disk1.description).toBe('64.0 GB · 可移动 · 1 个挂载点');
		expect(disk1.children).toHaveLength(1);
		const eMount = mountOf(disk1, 'E:\\');
		expect(eMount.name).toBe('E: 本地磁盘');
		expect(eMount.sizeText).toBe('64.0 GB，可用 16.0 GB');

		const recovery = disk0.children[1] as StorageInfoNode;
		expect(recovery).toEqual({
			type: 'storageInfo',
			id: 'storage:partition:Disk #0, Partition #1',
			name: '分区 1（未挂载）',
			description: '512 MB · GPT: Recovery',
			tooltip: [
				'Recovery',
				'类型：GPT: Recovery',
				'容量：512 MB',
				'该分区没有盘符或挂载点；可在系统磁盘管理中分配后刷新。',
			].join('\n'),
			children: [],
		});

		expect(network.name).toBe('网络位置');
		expect(network.kind).toBe('network');
		expect(network.description).toBe('1 个网络驱动器');
		expect(network.tooltip).toBe('系统里已映射的网络驱动器；展开后是各自的挂载点。');
		expect(network.children).toHaveLength(1);
		const zMount = network.children[0] as StorageMountNode;
		expect(zMount).toMatchObject({
			type: 'folder',
			storageMount: true,
			id: 'storage:mount:Z:\\',
			name: 'Z: Shared',
			path: 'Z:\\',
			sizeText: '2.00 TB，可用 1.00 TB',
			children: [],
		});
		expect(zMount.tooltipText.split('\n')).toEqual([
			'Z: Shared',
			'挂载点：Z:\\',
			'类型：网络驱动器',
			'卷标：Shared',
			'网络路径：\\\\srv\\share',
			'容量：2.00 TB（可用 1.00 TB）',
			NETWORK_MOUNT_HINT,
		]);

		expect(other.name).toBe('光盘 / 其他卷');
		expect(other.kind).toBe('optical');
		expect(other.description).toBe('3 个卷');
		expect(other.tooltip).toBe('没有关联到物理磁盘的卷（光盘、虚拟盘、Subst 等）。');
		expect(other.children.map(child => child.id)).toEqual([
			'storage:mount:F:\\',
			'storage:mount:G:\\',
			'storage:mount:H:\\',
		]);
		expect((other.children[0] as StorageMountNode).name).toBe('F: 光盘');
		expect((other.children[0] as StorageMountNode).sizeText).toBe('容量未知（可能未就绪）');
		expect((other.children[0] as StorageMountNode).tooltipText.split('\n')).toEqual([
			'F: 光盘',
			'挂载点：F:\\',
			'类型：光盘',
			'容量：未知',
			LOCAL_MOUNT_HINT,
		]);
		expect((other.children[1] as StorageMountNode).name).toBe('G: RAM 磁盘');
		expect((other.children[1] as StorageMountNode).sizeText).toBe('容量未知（可能未就绪）');
		expect((other.children[2] as StorageMountNode).name).toBe('H: OEM');
	});

	it('本地挂载点包含盘符、卷标、分区与容量提示，可用容量缺失时省略「可用」', () => {
		const devices = buildWindowsStorageTree(richWindowsSnapshot());
		const cMount = mountOf(devices[0] as StorageDeviceNode, 'C:\\');
		expect(cMount).toMatchObject({
			type: 'folder',
			storageMount: true,
			id: 'storage:mount:C:\\',
			name: 'C: Win11',
			path: 'C:\\',
			sizeText: '128 GB，可用 64.0 GB',
			children: [],
		});
		expect(cMount.tooltipText.split('\n')).toEqual([
			'C: Win11',
			'挂载点：C:\\',
			'类型：本地磁盘',
			'卷标：Win11',
			'分区：System',
			'容量：128 GB（可用 64.0 GB）',
			LOCAL_MOUNT_HINT,
		]);

		const snapshot = richWindowsSnapshot();
		const disks = buildWindowsStorageTree({
			...snapshot,
			volumes: [{ deviceId: 'C', driveType: 3, size: 1 * GIB }],
			partitionVolumes: [{ partition: 'Disk #0, Partition #0', volume: 'c' }],
		});
		const cWithoutFree = mountOf(disks[0] as StorageDeviceNode, 'C:\\');
		expect(cWithoutFree.name).toBe('C: 本地磁盘');
		expect(cWithoutFree.sizeText).toBe('1.00 GB');
		expect(cWithoutFree.tooltipText.split('\n')).toContain('容量：1.00 GB');
		expect(cWithoutFree.tooltipText).not.toContain('可用');
		expect(cWithoutFree.tooltipText).not.toContain('卷标：');
	});

	it.each([
		['mediaType 含 Removable', { model: 'X', mediaType: 'Removable Media' }],
		['interfaceType 含 USB', { model: 'X', interfaceType: 'USB 3.0' }],
		['model 含 removable', { model: 'Portable Removable Drive' }],
	])('可移动设备识别：%s', (_label, overrides) => {
		const [disk] = diskWith(overrides);
		expect(disk?.kind).toBe('removable');
		expect(disk?.description).toContain('可移动');
		expect(disk?.tooltip).toContain('容量：未知');
	});

	it('固定磁盘且信息不全时回退名称与空分区信息行，省略缺失的介质/接口说明', () => {
		const [disk] = diskWith({ model: '   ' });
		expect(disk?.kind).toBe('disk');
		expect(disk?.name).toBe('磁盘 2（磁盘 2）');
		expect(disk?.description).toBe('0 个挂载点');
		expect(disk?.tooltip.split('\n')).toEqual(['磁盘 2：磁盘 2', '容量：未知']);
		expect(disk?.children).toEqual([{
			type: 'storageInfo',
			id: 'storage:disk:2:empty',
			name: '没有可浏览的分区',
			description: '未检测到已挂载分区',
			tooltip: '该磁盘没有分区或分区均未挂载。',
			children: [],
		}]);

		const [withModel] = diskWith({ model: '  SSD  ', mediaType: 'Fixed', interfaceType: 'SATA' });
		expect(withModel?.name).toBe('SSD（磁盘 2）');
		expect(withModel?.tooltip.split('\n')).toEqual(['磁盘 2：SSD', '介质：Fixed', '接口：SATA', '容量：未知']);
	});

	it('关联表缺失时按 diskIndex 兜底分组，但查不到卷的分区只显示未挂载信息行', () => {
		const sample = richWindowsSnapshot();
		const devices = buildWindowsStorageTree({
			...sample,
			diskPartitions: [],
			partitionVolumes: [],
		});
		const disk0 = devices.find(device => device.id === 'storage:disk:0') as StorageDeviceNode;
		const disk1 = devices.find(device => device.id === 'storage:disk:1') as StorageDeviceNode;
		expect(disk0.children.map(child => child.id)).toEqual([
			'storage:partition:Disk #0, Partition #0',
			'storage:partition:Disk #0, Partition #1',
		]);
		expect(disk0.children.every(isStorageInfo)).toBe(true);
		expect(disk1.children).toHaveLength(1);
		expect(disk1.children.every(isStorageInfo)).toBe(true);
		const network = devices.find(device => device.id === 'storage:network');
		expect(network?.children.map(child => child.id)).toEqual(['storage:mount:Z:\\']);
		expect(network?.tooltip).toBe('系统里已映射的网络驱动器；展开后是各自的挂载点。');
	});

	it('分区关联的卷不存在时保留未挂载信息行，该卷也不会被标成已使用', () => {
		const devices = buildWindowsStorageTree({
			disks: [{ deviceId: '\\\\.\\PHYSICALDRIVE0', index: 0, model: 'Disk', size: 1 * GIB }],
			partitions: [{ deviceId: 'P0', diskIndex: 0, index: 0, name: 'Part', size: 1 * GIB, type: 'Basic' }],
			volumes: [{ deviceId: 'C:', driveType: 3, label: 'System', size: 1 * GIB, freeSpace: GIB / 2 }],
			diskPartitions: [{ disk: '\\\\.\\PHYSICALDRIVE0', partition: 'P0' }],
			partitionVolumes: [{ partition: 'P0', volume: 'Q:' }],
		});
		const disk = devices[0] as StorageDeviceNode;
		expect(disk.children).toHaveLength(1);
		expect(disk.children[0]).toMatchObject({ type: 'storageInfo', id: 'storage:partition:P0', name: '分区 0（未挂载）' });
		expect(disk.description).toBe('1.00 GB · 0 个挂载点');
		const other = devices.find(device => device.id === 'storage:other') as StorageDeviceNode;
		expect(other.name).toBe('其他卷');
		expect(other.kind).toBe('other');
		expect(other.children.map(child => child.id)).toEqual(['storage:mount:C:\\']);
	});

	it('只有非光盘的剩余卷时归入「其他卷」，没有剩余卷时不生成网络/其他分组', () => {
		const onlyOther = buildWindowsStorageTree({
			disks: [],
			partitions: [],
			volumes: [{ deviceId: 'R:', driveType: 6, label: 'RAM' }],
			diskPartitions: [],
			partitionVolumes: [],
		});
		expect(onlyOther).toHaveLength(1);
		expect(onlyOther[0]).toMatchObject({ id: 'storage:other', name: '其他卷', kind: 'other', description: '1 个卷' });
		expect(onlyOther[0]?.children[0]).toMatchObject({ name: 'R: RAM', path: 'R:\\', sizeText: '容量未知（可能未就绪）' });

		const none = buildWindowsStorageTree({
			disks: [],
			partitions: [],
			volumes: [],
			diskPartitions: [],
			partitionVolumes: [],
		});
		expect(none).toEqual([]);
	});

	it('只有网络卷时只生成「网络位置」，不生成「其他卷」', () => {
		const devices = buildWindowsStorageTree({
			disks: [],
			partitions: [],
			volumes: [{ deviceId: 'N:', driveType: 4, label: 'NAS', size: 1024 ** 3, freeSpace: 512 * MIB, providerName: '\\\\nas\\docs' }],
			diskPartitions: [],
			partitionVolumes: [],
		});
		expect(devices.map(device => device.id)).toEqual(['storage:network']);
		expect(devices[0]?.kind).toBe('network');
		expect(devices[0]?.description).toBe('1 个网络驱动器');
		const mount = devices[0]?.children[0] as StorageMountNode;
		expect(mount.sizeText).toBe('1.00 GB，可用 512 MB');
		expect(mount.tooltipText).toContain(NETWORK_MOUNT_HINT);
	});
});

describe('storage 领域模型：POSIX 设备名与挂载树', () => {
	it('baseBlockDevice 把常见分区设备名归一为整盘设备，其它设备原样返回', () => {
		expect(baseBlockDevice('/dev/sda1')).toBe('/dev/sda');
		expect(baseBlockDevice('/dev/vda12')).toBe('/dev/vda');
		expect(baseBlockDevice('/dev/xvda1')).toBe('/dev/xvda');
		expect(baseBlockDevice('/dev/hda3')).toBe('/dev/hda');
		expect(baseBlockDevice('/dev/nvme0n1p2')).toBe('/dev/nvme0n1');
		expect(baseBlockDevice('/dev/mmcblk0p1')).toBe('/dev/mmcblk0');
		expect(baseBlockDevice('/dev/disk3s1s1')).toBe('/dev/disk3');
		expect(baseBlockDevice('/dev/disk10s2')).toBe('/dev/disk10');
		expect(baseBlockDevice('/dev/sr0')).toBe('/dev/sr0');
		expect(baseBlockDevice('/dev/mapper/vg-root')).toBe('/dev/mapper/vg-root');
		expect(baseBlockDevice('server:/export')).toBe('server:/export');
	});

	it('posixDiskName 对 macOS /dev/disk* 输出「磁盘 N」，其它设备去掉 /dev/ 前缀', () => {
		expect(posixDiskName('/dev/disk3')).toBe('磁盘 3');
		expect(posixDiskName('/dev/disk12s1')).toBe('磁盘 12');
		expect(posixDiskName('/dev/sda')).toBe('sda');
		expect(posixDiskName('/dev/nvme0n1')).toBe('nvme0n1');
		expect(posixDiskName('/dev/mapper/vg-root')).toBe('mapper/vg-root');
		expect(posixDiskName('')).toBe('');
	});

	it('真实块设备按整盘归组、挂载点字段完整，并标记可移动设备', () => {
		const mounts: RawMountEntry[] = [
			{ device: '/dev/sda1', path: '/', fsType: 'ext4' },
			{ device: '/dev/sda2', path: '/home', fsType: 'ext4' },
			{ device: '/dev/sdb1', path: '/media/U 盘', fsType: 'vfat' },
			{ device: '/dev/nvme0n1p2', path: '/var', fsType: 'ext4' },
			{ device: '/dev/nvme0n1p1', path: '/boot', fsType: 'vfat' },
			{ device: '/dev/sr0', path: '/media/cdrom', fsType: 'iso9660' },
		];
		const devices = buildPosixStorageTree(mounts, { removable: new Set(['/dev/sdb']) });
		expect(devices.map(device => device.id)).toEqual([
			'storage:block:/dev/sda',
			'storage:block:/dev/sdb',
			'storage:block:/dev/nvme0n1',
			'storage:block:/dev/sr0',
		]);

		const [sda, sdb, nvme, cdrom] = devices as [StorageDeviceNode, StorageDeviceNode, StorageDeviceNode, StorageDeviceNode];
		expect(sda).toMatchObject({
			type: 'storageDevice',
			name: '磁盘 sda',
			kind: 'disk',
			description: '/（ext4）',
			tooltip: '设备：/dev/sda',
		});
		expect(sda.children.map(child => (child as StorageMountNode).path)).toEqual(['/', '/home']);
		expect(sda.children[0]).toMatchObject({
			type: 'folder',
			storageMount: true,
			id: 'storage:mount:/',
			name: '/（ext4）',
			path: '/',
			sizeText: 'ext4',
			children: [],
		});
		expect((sda.children[0] as StorageMountNode).tooltipText.split('\n')).toEqual([
			'/（ext4）',
			'挂载点：/',
			'设备：/dev/sda1',
			'文件系统：ext4',
			LOCAL_MOUNT_HINT,
		]);
		expect(sda.children[1]).toMatchObject({ id: 'storage:mount:/home', name: '/home（ext4）', path: '/home', sizeText: 'ext4' });

		expect(sdb).toMatchObject({
			type: 'storageDevice',
			name: '磁盘 sdb（可移动）',
			kind: 'removable',
			description: '/media/U 盘（vfat）',
			tooltip: '设备：/dev/sdb\n介质：可移动',
		});
		expect((sdb.children[0] as StorageMountNode).tooltipText.split('\n')).toEqual([
			'/media/U 盘（vfat）',
			'挂载点：/media/U 盘',
			'设备：/dev/sdb1',
			'文件系统：vfat',
			'介质：可移动',
			LOCAL_MOUNT_HINT,
		]);

		expect(nvme.name).toBe('磁盘 nvme0n1');
		expect(nvme.children.map(child => (child as StorageMountNode).path)).toEqual(['/var', '/boot']);
		expect(cdrom).toMatchObject({ name: '磁盘 sr0', kind: 'disk', description: '/media/cdrom（iso9660）', tooltip: '设备：/dev/sr0' });
	});

	it('省略 removable 选项时没有可移动设备；同一整盘保持输入中的挂载顺序与首次挂载描述', () => {
		const devices = buildPosixStorageTree([
			{ device: '/dev/sda2', path: '/home', fsType: 'ext4' },
			{ device: '/dev/sda1', path: '/', fsType: 'ext4' },
		]);
		expect(devices).toHaveLength(1);
		expect(devices[0]).toMatchObject({ name: '磁盘 sda', kind: 'disk', description: '/home（ext4）' });
		expect(devices[0]?.children.map(child => (child as StorageMountNode).path)).toEqual(['/home', '/']);
	});

	it('网络文件系统归入「网络位置」，不要求 /dev 设备，并保留网络路径展示', () => {
		const devices = buildPosixStorageTree([
			{ device: '/dev/sda1', path: '/', fsType: 'ext4' },
			{ device: '//srv/share', path: '/mnt/share', fsType: 'cifs' },
			{ device: 'srv:/export', path: '/mnt/nfs', fsType: 'NFS4' },
			{ device: '//srv/home', path: '/mnt/home', fsType: ' smbfs ' },
		]);
		expect(devices.map(device => device.id)).toEqual(['storage:block:/dev/sda', 'storage:network']);
		const network = devices[1] as StorageDeviceNode;
		expect(network).toMatchObject({
			type: 'storageDevice',
			name: '网络位置',
			kind: 'network',
			description: '3 个网络挂载',
			tooltip: 'nfs / cifs / sshfs 等网络挂载点。',
		});
		expect(network.children.map(child => child.id)).toEqual([
			'storage:mount:/mnt/share',
			'storage:mount:/mnt/nfs',
			'storage:mount:/mnt/home',
		]);
		const [share, nfs, home] = network.children as [StorageMountNode, StorageMountNode, StorageMountNode];
		expect(share).toMatchObject({ name: '/mnt/share（//srv/share）', path: '/mnt/share', sizeText: 'cifs' });
		expect(share.tooltipText.split('\n')).toEqual([
			'/mnt/share（//srv/share）',
			'挂载点：/mnt/share',
			'设备：//srv/share',
			'文件系统：cifs',
			LOCAL_MOUNT_HINT,
		]);
		expect(nfs).toMatchObject({ name: '/mnt/nfs（NFS4）', sizeText: 'NFS4' });
		expect(home).toMatchObject({ name: '/mnt/home（//srv/home）', sizeText: ' smbfs ' });
	});

	it('各种网络文件系统类型都进入网络位置（不区分大小写）', () => {
		const networkTypes = [
			'nfs', 'nfs4', 'cifs', 'smbfs', 'sshfs', 'fuse.sshfs', 'davfs', 'davfs2', 'webdav', 'afpfs', '9p', 'NFS4', 'CIFS',
		];
		for (const fsType of networkTypes) {
			const devices = buildPosixStorageTree([{ device: 'server:/export', path: '/mnt/x', fsType }]);
			expect(devices).toHaveLength(1);
			expect(devices[0]?.kind).toBe('network');
			expect(devices[0]?.children).toHaveLength(1);
		}
	});

	it('网络挂载没有设备名或文件系统名时显示「未知」，空路径条目直接跳过', () => {
		const devices = buildPosixStorageTree([
			{ device: '   ', path: '/mnt/anon', fsType: 'cifs' },
			{ device: 'server:/export', path: '   ', fsType: 'nfs' },
		]);
		expect(devices).toHaveLength(1);
		const child = devices[0]?.children[0] as StorageMountNode;
		expect(child).toMatchObject({ name: '/mnt/anon（cifs）', path: '/mnt/anon', sizeText: 'cifs' });
		expect(child.tooltipText).toContain('设备：未知');
	});

	it('伪文件系统、伪路径、/dev 系统挂载、非块设备和非 /dev 设备都不出现在真实设备分组', () => {
		const pseudoFsTypes = [
			'proc', 'sysfs', 'devtmpfs', 'devfs', 'devpts', 'tmpfs', 'ramfs', 'cgroup', 'cgroup2', 'pstore', 'securityfs',
			'debugfs', 'tracefs', 'configfs', 'fusectl', 'mqueue', 'hugetlbfs', 'binfmt_misc', 'autofs', 'overlay',
			'efivarfs', 'bpf', 'squashfs', 'nsfs', 'rpc_pipefs', 'selinuxfs', 'fuse.gvfsd-fuse', 'fuse.lxcfs',
			'fuse.portal', 'map auto_home', 'TMPFS',
		];
		for (const fsType of pseudoFsTypes) {
			expect(buildPosixStorageTree([{ device: '/dev/sda1', path: '/x', fsType }])).toEqual([]);
		}
		for (const path of ['/proc', '/proc/cpuinfo', '/sys', '/sys/fs', '/snap', '/snap/core', '/dev']) {
			expect(buildPosixStorageTree([{ device: '/dev/sda1', path, fsType: 'ext4' }])).toEqual([]);
		}
		expect(buildPosixStorageTree([{ device: 'overlay', path: '/var/lib/docker', fsType: 'ext4' }])).toEqual([]);
		expect(buildPosixStorageTree([{ device: 'rootfs', path: '/', fsType: 'ext4' }])).toEqual([]);
		expect(buildPosixStorageTree([{ device: '/dev/sda1', path: '   ', fsType: 'ext4' }])).toEqual([]);
		expect(buildPosixStorageTree([])).toEqual([]);
	});

	it('路径看起来像伪路径前缀但不是 /proc、/sys、/snap 目录时仍正常展示', () => {
		const devices = buildPosixStorageTree([
			{ device: '/dev/sda1', path: '/procdata', fsType: 'ext4' },
			{ device: '/dev/sdb1', path: '/system', fsType: 'ext4' },
			{ device: '/dev/sdc1', path: '/snapshot', fsType: 'ext4' },
			{ device: '/dev/sdd1', path: '/devices', fsType: 'ext4' },
		]);
		expect(devices).toHaveLength(4);
		expect(devices.every(device => device.kind === 'disk')).toBe(true);
	});

	it('只有网络挂载时不生成真实磁盘空节点；网络节点排在真实设备之后', () => {
		const devices = buildPosixStorageTree([{ device: '//nas/media', path: '/mnt/media', fsType: 'smbfs' }]);
		expect(devices).toHaveLength(1);
		expect(devices[0]?.id).toBe('storage:network');
		expect(devices[0]?.description).toBe('1 个网络挂载');
		expect(devices[0]?.children[0]).toMatchObject({
			id: 'storage:mount:/mnt/media',
			name: '/mnt/media（//nas/media）',
			type: 'folder',
			storageMount: true,
			children: [],
		});
	});
});
