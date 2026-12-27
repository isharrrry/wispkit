import { describe, expect, it } from 'vitest';
import {
	encodePowerShellCommand,
	parseWindowsStorageSnapshot,
	WINDOWS_PSDRIVE_SCRIPT,
	WINDOWS_STORAGE_SCRIPT,
} from '../../../../../src/adapters/outbound/storage/windows-storage-probe.js';
import { parseProcMounts } from '../../../../../src/adapters/outbound/storage/linux-storage-probe.js';
import { parseMacMountOutput } from '../../../../../src/adapters/outbound/storage/darwin-storage-probe.js';

describe('Windows 出站适配器：PowerShell 输出解析', () => {
	it('解析完整快照，字符串数字归一为 number，单元素对象也按数组处理', () => {
		const raw = JSON.stringify({
			disks: { deviceId: '\\\\.\\PHYSICALDRIVE0', index: '0', model: 'X', mediaType: 'Fixed', interfaceType: 'NVMe', size: '1024' },
			partitions: [{ deviceId: 'P0', diskIndex: '0', index: '0', name: 'Part', size: '512', type: 'Basic' }],
			volumes: [{ deviceId: 'C:', driveType: '3', label: '系统盘', size: null, freeSpace: 256, providerName: undefined }],
			diskPartitions: { disk: 'd', partition: 'p' },
			partitionVolumes: [{ partition: 'p', volume: 'C:' }],
		});
		expect(parseWindowsStorageSnapshot(raw)).toEqual({
			disks: [{ deviceId: '\\\\.\\PHYSICALDRIVE0', index: 0, model: 'X', mediaType: 'Fixed', interfaceType: 'NVMe', size: 1024 }],
			partitions: [{ deviceId: 'P0', diskIndex: 0, index: 0, name: 'Part', size: 512, type: 'Basic' }],
			volumes: [{ deviceId: 'C:', driveType: 3, label: '系统盘', size: undefined, freeSpace: 256, providerName: undefined }],
			diskPartitions: [{ disk: 'd', partition: 'p' }],
			partitionVolumes: [{ partition: 'p', volume: 'C:' }],
		});
	});

	it('缺失或非法的数组/对象字段安全归一为空数组或跳过条目', () => {
		const empty = { disks: [], partitions: [], volumes: [], diskPartitions: [], partitionVolumes: [] };
		expect(parseWindowsStorageSnapshot('{}')).toEqual(empty);
		expect(parseWindowsStorageSnapshot('[]')).toEqual(empty);
		expect(parseWindowsStorageSnapshot('null')).toEqual(empty);
		expect(parseWindowsStorageSnapshot(JSON.stringify({
			disks: [null, 'bad', [], { model: '没有 DeviceID' }, { deviceId: 'D', index: 'bad' }, { deviceId: 'D', index: '  ' }, { deviceId: 'D', index: 2 }],
			partitions: [null, { deviceId: 'P', diskIndex: 0 }, { deviceId: 'P', index: 0 }, { deviceId: '', diskIndex: 0, index: 0 }, { deviceId: 'P', diskIndex: 0, index: 0 }],
			volumes: [null, 'bad', { deviceId: 'C:', driveType: 3 }, { driveType: 3 }, { deviceId: 'D:' }, { deviceId: 'E:', driveType: 'not-a-number' }],
			diskPartitions: [null, { disk: 'd' }, { partition: 'p' }, { disk: '', partition: 'p' }, { disk: 1, partition: 2 }],
			partitionVolumes: [null, { partition: 'p' }, { partition: 'p', volume: '' }, { partition: 3, volume: 4 }],
		}))).toEqual({
			disks: [{ deviceId: 'D', index: 2, model: undefined, mediaType: undefined, interfaceType: undefined, size: undefined }],
			partitions: [{ deviceId: 'P', diskIndex: 0, index: 0, name: undefined, size: undefined, type: undefined }],
			volumes: [{ deviceId: 'C:', driveType: 3, label: undefined, size: undefined, freeSpace: undefined, providerName: undefined }],
			diskPartitions: [{ disk: '1', partition: '2' }],
			partitionVolumes: [{ partition: '3', volume: '4' }],
		});
	});

	it('不是合法 JSON 时抛出 SyntaxError，由适配器降级路径接手', () => {
		expect(() => parseWindowsStorageSnapshot('not json')).toThrow(SyntaxError);
		expect(() => parseWindowsStorageSnapshot('')).toThrow(SyntaxError);
	});

	it('PowerShell 脚本经 UTF-16LE 编码后可用 -EncodedCommand 还原，脚本常量包含 CIM 与 PSDrive 两套探测', () => {
		const script = "$value = '磁盘 C:\\';\r\nWrite-Output \"ok\"\n";
		const encoded = encodePowerShellCommand(script);
		expect(Buffer.from(encoded, 'base64').toString('utf16le')).toBe(script);
		expect(encoded).toMatch(/^[A-Za-z0-9+/]+=*$/);
		expect(WINDOWS_STORAGE_SCRIPT).toContain('Win32_DiskDrive');
		expect(WINDOWS_STORAGE_SCRIPT).toContain('Win32_LogicalDiskToPartition');
		expect(WINDOWS_PSDRIVE_SCRIPT).toContain('Get-PSDrive');
	});
});

describe('Linux 出站适配器：/proc/mounts 解析', () => {
	it('处理注释、空行、短行、CRLF、制表符与八进制转义', () => {
		const text = [
			'',
			'# comment line',
			'  # indented comment',
			'/dev/sda1 / ext4 rw,relatime 0 0',
			'/dev/sdb1 /media/My\\040Disk vfat rw 0 0',
			'/dev/sdc1\t/mnt/tab\tntfs\tro\t0\t0',
			'',
			'/dev/disk\\040one /mnt/three\\011col\\040x ext\\0404 rw 0 0',
			'short line',
			'two fields',
		].join('\r\n');
		expect(parseProcMounts(text)).toEqual([
			{ device: '/dev/sda1', path: '/', fsType: 'ext4' },
			{ device: '/dev/sdb1', path: '/media/My Disk', fsType: 'vfat' },
			{ device: '/dev/sdc1', path: '/mnt/tab', fsType: 'ntfs' },
			{ device: '/dev/disk one', path: '/mnt/three\tcol x', fsType: 'ext 4' },
		]);
	});

	it('空字符串没有条目', () => {
		expect(parseProcMounts('')).toEqual([]);
		expect(parseProcMounts('\n\n')).toEqual([]);
	});
});

describe('macOS 出站适配器：mount 输出解析', () => {
	it('解析 apfs / smbfs / devfs 与带空格的路径，忽略不可识别行', () => {
		const text = [
			'/dev/disk3s1s1 on / (apfs, local, read-only, journaled)',
			'//user@host/My Share on /Volumes/My Share (smbfs, nodev, mounted by user)',
			'devfs on /dev (devfs, local, nobrowse)',
			'',
			'not a mount entry',
			'  /dev/disk9s1   on   /Volumes/Trimmed   ( exfat , local )  ',
		].join('\r\n');
		expect(parseMacMountOutput(text)).toEqual([
			{ device: '/dev/disk3s1s1', path: '/', fsType: 'apfs' },
			{ device: '//user@host/My Share', path: '/Volumes/My Share', fsType: 'smbfs' },
			{ device: 'devfs', path: '/dev', fsType: 'devfs' },
			{ device: '/dev/disk9s1', path: '/Volumes/Trimmed', fsType: 'exfat' },
		]);
	});

	it('选项列表为空时文件系统类型回退为 unknown，空输出返回空数组', () => {
		expect(parseMacMountOutput('ghost on /mnt/empty ()\n')).toEqual([{ device: 'ghost', path: '/mnt/empty', fsType: 'unknown' }]);
		expect(parseMacMountOutput('')).toEqual([]);
	});
});
