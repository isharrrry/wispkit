import { storageProbeContract } from './storage-probe.contract.js';
import {
	LinuxStorageProbe,
	type LinuxFileSystem,
} from '../../../src/adapters/outbound/storage/linux-storage-probe.js';

const FILES: Record<string, string> = {
	'/proc/mounts': [
		'/dev/sda1 / ext4 rw,relatime 0 0',
		'/dev/sda2 /home ext4 rw,relatime 0 0',
		'/dev/sdb1 /media/usb vfat rw,nosuid 0 0',
		'//nas/share /mnt/share cifs rw 0 0',
		'tmpfs /run tmpfs rw 0 0',
	].join('\n'),
	'/sys/block/sda/removable': '0\n',
	'/sys/block/sdb/removable': '1\n',
};

const fileSystem: LinuxFileSystem = {
	readFile: (path) => {
		const content = FILES[path];
		return content === undefined ? Promise.reject(new Error(`ENOENT:${path}`)) : Promise.resolve(content);
	},
	readdir: () => Promise.resolve(['sda', 'sdb']),
};

storageProbeContract('LinuxStorageProbe', () => ({
	probe: new LinuxStorageProbe(fileSystem),
	expectedKind: 'posix',
	expectedDeviceIds: ['storage:block:/dev/sda', 'storage:block:/dev/sdb', 'storage:network'],
	expectedMountPaths: ['/', '/home', '/media/usb', '/mnt/share'],
}));
