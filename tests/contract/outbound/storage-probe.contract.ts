import { describe, expect, it } from 'vitest';
import { ListStorage } from '../../../src/application/storage/index.js';
import type {
	StorageDeviceNode,
	StorageProbe,
	StorageSnapshot,
} from '../../../src/application/storage/index.js';

export interface StorageProbeHarness {
	readonly probe: StorageProbe;
	readonly expectedKind: StorageSnapshot['kind'];
	readonly expectedDeviceIds: readonly string[];
	readonly expectedMountPaths: readonly string[];
}

function assertDeviceTree(devices: readonly StorageDeviceNode[]): void {
	const deviceIds = devices.map(device => device.id);
	expect(new Set(deviceIds).size).toBe(deviceIds.length);

	const allNodeIds: string[] = [...deviceIds];
	for (const device of devices) {
		expect(device.type).toBe('storageDevice');
		expect(device.id).toMatch(/^storage:/);
		expect(device.name.length).toBeGreaterThan(0);
		expect(device.description.length).toBeGreaterThan(0);
		expect(device.children.length).toBeGreaterThan(0);
		expect(['disk', 'removable', 'network', 'optical', 'other']).toContain(device.kind);

		for (const child of device.children) {
			allNodeIds.push(child.id);
			expect(child.id).toMatch(/^storage:/);
			if (child.type === 'folder') {
				expect(child.storageMount).toBe(true);
				expect(child.children).toEqual([]);
				expect(child.path.length).toBeGreaterThan(0);
				expect(child.name.length).toBeGreaterThan(0);
				expect(child.sizeText.length).toBeGreaterThan(0);
				expect(child.tooltipText.length).toBeGreaterThan(0);
			} else {
				expect(child.type).toBe('storageInfo');
				expect(child.children).toEqual([]);
			}
		}
	}
	expect(new Set(allNodeIds).size).toBe(allNodeIds.length);
}

/**
 * 所有 StorageProbe 出站实现共用的端口契约。
 * 新增平台实现时，必须新建一个 *.contract.test.ts 调用本函数。
 */
export function storageProbeContract(name: string, create: () => StorageProbeHarness): void {
	describe(`StorageProbe 出站契约：${name}`, () => {
		it('probe() 返回与平台原始格式一致的合法 StorageSnapshot', async () => {
			const harness = create();
			const snapshot = await harness.probe.probe();
			expect(snapshot.kind).toBe(harness.expectedKind);
			if (snapshot.kind === 'windows') {
				expect(Array.isArray(snapshot.snapshot.disks)).toBe(true);
				expect(Array.isArray(snapshot.snapshot.partitions)).toBe(true);
				expect(Array.isArray(snapshot.snapshot.volumes)).toBe(true);
				expect(Array.isArray(snapshot.snapshot.diskPartitions)).toBe(true);
				expect(Array.isArray(snapshot.snapshot.partitionVolumes)).toBe(true);
			} else {
				expect(Array.isArray(snapshot.mounts)).toBe(true);
				expect(snapshot.removable === undefined || snapshot.removable instanceof Set).toBe(true);
			}
		});

		it('ListStorage 只经端口消费快照，产出结构完整的设备树并包含预期的设备与挂载点', async () => {
			const harness = create();
			let probeCalls = 0;
			const port: StorageProbe = {
				probe: async () => {
					probeCalls += 1;
					return harness.probe.probe();
				},
			};
			const listing = await new ListStorage(port).execute();
			expect(probeCalls).toBe(1);
			assertDeviceTree(listing.devices);

			const deviceIds = listing.devices.map(device => device.id);
			for (const id of harness.expectedDeviceIds) {
				expect(deviceIds).toContain(id);
			}
			const mountPaths = listing.devices
				.flatMap(device => device.children)
				.filter(child => child.type === 'folder')
				.map(child => child.path);
			for (const path of harness.expectedMountPaths) {
				expect(mountPaths).toContain(path);
			}
		});

		it('重复 probe() 返回等价快照，不因上一次调用污染下一次结果', async () => {
			const { probe } = create();
			const first = await probe.probe();
			const second = await probe.probe();
			expect(second).toEqual(first);
		});
	});
}
