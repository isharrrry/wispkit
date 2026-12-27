import { describe, expect, it, vi } from 'vitest';
import { StorageEnumerationError } from '../../../../../src/application/storage/index.js';
import {
	WindowsStorageProbe,
	WINDOWS_PSDRIVE_SCRIPT,
	WINDOWS_STORAGE_SCRIPT,
} from '../../../../../src/adapters/outbound/storage/windows-storage-probe.js';

const GIB = 1024 ** 3;
const MIB = 1024 ** 2;

const CIM_JSON = JSON.stringify({
	disks: [{ deviceId: '\\\\.\\PHYSICALDRIVE0', index: 0, model: 'System Disk', mediaType: 'Fixed', interfaceType: 'NVMe', size: GIB }],
	partitions: [{ deviceId: 'Disk #0, Partition #0', diskIndex: 0, index: 0, name: 'Primary', size: GIB, type: 'GPT: Basic Data' }],
	volumes: [{ deviceId: 'C:', driveType: 3, label: 'WIN', size: GIB, freeSpace: 512 * MIB }],
	diskPartitions: [{ disk: '\\\\.\\PHYSICALDRIVE0', partition: 'Disk #0, Partition #0' }],
	partitionVolumes: [{ partition: 'Disk #0, Partition #0', volume: 'C:' }],
});

const PSDRIVE_JSON = JSON.stringify({
	disks: [],
	partitions: [],
	volumes: [{ deviceId: 'C:', driveType: 3, label: 'Fallback OS', size: GIB, freeSpace: 512 * MIB }],
	diskPartitions: [],
	partitionVolumes: [],
});

interface Call {
	readonly script: string;
	readonly timeoutMs: number | undefined;
}

describe('WindowsStorageProbe 出站适配器', () => {
	it('首选 CIM 成功时返回 windows 快照，不触发备用脚本', async () => {
		const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
		const calls: Call[] = [];
		const probe = new WindowsStorageProbe((script, timeoutMs) => {
			calls.push({ script, timeoutMs });
			return Promise.resolve(CIM_JSON);
		});
		const snapshot = await probe.probe();
		expect(snapshot.kind).toBe('windows');
		if (snapshot.kind === 'windows') {
			expect(snapshot.snapshot.disks).toHaveLength(1);
			expect(snapshot.snapshot.volumes[0]?.label).toBe('WIN');
		}
		expect(calls).toEqual([{ script: WINDOWS_STORAGE_SCRIPT, timeoutMs: undefined }]);
		expect(warn).not.toHaveBeenCalled();
	});

	it('CIM 调用失败时告警并退化为 Get-PSDrive，备用脚本超时为 10 秒', async () => {
		const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
		const primaryError = new Error('CIM down');
		const calls: Call[] = [];
		const probe = new WindowsStorageProbe((script, timeoutMs) => {
			calls.push({ script, timeoutMs });
			return calls.length === 1 ? Promise.reject(primaryError) : Promise.resolve(PSDRIVE_JSON);
		});
		const snapshot = await probe.probe();
		expect(calls).toEqual([
			{ script: WINDOWS_STORAGE_SCRIPT, timeoutMs: undefined },
			{ script: WINDOWS_PSDRIVE_SCRIPT, timeoutMs: 10_000 },
		]);
		expect(snapshot).toMatchObject({
			kind: 'windows',
			snapshot: {
				disks: [],
				partitions: [],
				volumes: [{ deviceId: 'C:', driveType: 3, label: 'Fallback OS' }],
				diskPartitions: [],
				partitionVolumes: [],
			},
		});
		expect(warn).toHaveBeenCalledTimes(1);
		expect(warn).toHaveBeenCalledWith('[wispkit-storage] CIM 枚举失败，退化为 Get-PSDrive：', primaryError);
	});

	it('首选输出不是合法 JSON 时同样降级到 Get-PSDrive（与迁移前行为一致）', async () => {
		const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
		const calls: string[] = [];
		const probe = new WindowsStorageProbe((script) => {
			calls.push(script);
			return Promise.resolve(calls.length === 1 ? '{broken json' : PSDRIVE_JSON);
		});
		const snapshot = await probe.probe();
		expect(calls).toEqual([WINDOWS_STORAGE_SCRIPT, WINDOWS_PSDRIVE_SCRIPT]);
		expect(snapshot).toMatchObject({ kind: 'windows', snapshot: { volumes: [{ label: 'Fallback OS' }] } });
		expect(warn).toHaveBeenCalledTimes(1);
	});

	it('备用输出也不是合法 JSON 时抛出带两次失败原因的 StorageEnumerationError', async () => {
		const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
		let count = 0;
		const probe = new WindowsStorageProbe(() => {
			count += 1;
			return Promise.resolve(count === 1 ? '{bad primary' : '{bad fallback');
		});
		const failure: unknown = await probe.probe().then(
			() => undefined,
			(error: unknown) => error,
		);
		expect(failure).toBeInstanceOf(StorageEnumerationError);
		expect(failure).toBeInstanceOf(Error);
		expect((failure as Error).name).toBe('StorageEnumerationError');
		expect((failure as Error).message).toMatch(/^无法枚举系统存储器：.+；备用方式也失败：.+$/s);
		expect(warn).toHaveBeenCalledTimes(1);
	});

	it('两条路径都失败时保留 stderr 摘要，并抛出 StorageEnumerationError', async () => {
		const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
		const primary = new Error('CIM 不可用');
		const fallback = Object.assign(new Error('Get-PSDrive 不可用'), { stderr: '  access denied  \n' });
		let count = 0;
		const probe = new WindowsStorageProbe(() => {
			count += 1;
			return Promise.reject(count === 1 ? primary : fallback);
		});
		const failure: unknown = await probe.probe().then(
			() => undefined,
			(error: unknown) => error,
		);
		expect(failure).toBeInstanceOf(StorageEnumerationError);
		expect(failure).toMatchObject({
			name: 'StorageEnumerationError',
			message: '无法枚举系统存储器：CIM 不可用；备用方式也失败：Get-PSDrive 不可用（access denied）',
		});
		expect(warn).toHaveBeenCalledWith('[wispkit-storage] CIM 枚举失败，退化为 Get-PSDrive：', primary);
	});

	it('失败原因不是 Error 时也能生成可诊断的消息', async () => {
		const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
		let count = 0;
		const probe = new WindowsStorageProbe(() => {
			count += 1;
			return Promise.reject(count === 1 ? 'CIM raw failure' : 'PSDrive raw failure');
		});
		await expect(probe.probe()).rejects.toMatchObject({
			name: 'StorageEnumerationError',
			message: '无法枚举系统存储器：CIM raw failure；备用方式也失败：PSDrive raw failure',
		});
		expect(warn).toHaveBeenCalledTimes(1);
	});
});
