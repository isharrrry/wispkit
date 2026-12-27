import { storageProbeContract } from './storage-probe.contract.js';
import { WindowsStorageProbe } from '../../../src/adapters/outbound/storage/windows-storage-probe.js';

const GIB = 1024 ** 3;
const MIB = 1024 ** 2;

const CIM_JSON = JSON.stringify({
	disks: [{ deviceId: '\\\\.\\PHYSICALDRIVE0', index: 0, model: 'Contract Disk', mediaType: 'Fixed hard disk media', interfaceType: 'NVMe', size: GIB }],
	partitions: [{ deviceId: 'Disk #0, Partition #0', diskIndex: 0, index: 0, name: 'Primary', size: GIB, type: 'GPT: Basic Data' }],
	volumes: [{ deviceId: 'C:', driveType: 3, label: 'System', size: GIB, freeSpace: 512 * MIB }],
	diskPartitions: [{ disk: '\\\\.\\PHYSICALDRIVE0', partition: 'Disk #0, Partition #0' }],
	partitionVolumes: [{ partition: 'Disk #0, Partition #0', volume: 'C:' }],
});

storageProbeContract('WindowsStorageProbe', () => ({
	probe: new WindowsStorageProbe(() => Promise.resolve(CIM_JSON)),
	expectedKind: 'windows',
	expectedDeviceIds: ['storage:disk:0'],
	expectedMountPaths: ['C:\\'],
}));
