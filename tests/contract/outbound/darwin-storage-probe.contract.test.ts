import { storageProbeContract } from './storage-probe.contract.js';
import { DarwinStorageProbe } from '../../../src/adapters/outbound/storage/darwin-storage-probe.js';

const MOUNT_OUTPUT = [
	'/dev/disk3s1s1 on / (apfs, local, read-only, journaled)',
	'/dev/disk3s5 on /System/Volumes/Data (apfs, local, journaled)',
	'//user@host/share on /Volumes/share (smbfs, nodev, mounted by user)',
	'devfs on /dev (devfs, local, nobrowse)',
].join('\n');

storageProbeContract('DarwinStorageProbe', () => ({
	probe: new DarwinStorageProbe(() => Promise.resolve(MOUNT_OUTPUT)),
	expectedKind: 'posix',
	expectedDeviceIds: ['storage:block:/dev/disk3', 'storage:network'],
	expectedMountPaths: ['/', '/System/Volumes/Data', '/Volumes/share'],
}));
