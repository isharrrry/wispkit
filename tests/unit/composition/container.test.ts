import { describe, expect, it } from 'vitest';
import { ListStorage } from '../../../src/application/storage/index.js';
import type { StorageProbe } from '../../../src/application/storage/index.js';
import { readRuntimeConfig } from '../../../src/composition/config.js';
import { buildContainer } from '../../../src/composition/container.js';
import { DarwinStorageProbe } from '../../../src/adapters/outbound/storage/darwin-storage-probe.js';
import { LinuxStorageProbe } from '../../../src/adapters/outbound/storage/linux-storage-probe.js';
import { WindowsStorageProbe } from '../../../src/adapters/outbound/storage/windows-storage-probe.js';

function probeOf(container: ReturnType<typeof buildContainer>): StorageProbe {
	return (container.listStorage as unknown as { readonly probe: StorageProbe }).probe;
}

describe('composition：运行时配置与容器装配', () => {
	it('readRuntimeConfig 返回冻结的 platform 配置，默认取当前进程平台', () => {
		const config = readRuntimeConfig('darwin');
		expect(config).toEqual({ platform: 'darwin' });
		expect(Object.isFrozen(config)).toBe(true);
		expect(readRuntimeConfig().platform).toBe(process.platform);
	});

	it('readRuntimeConfig 缺少 platform 时立即抛错', () => {
		expect(() => readRuntimeConfig('' as NodeJS.Platform)).toThrow('运行时配置缺少 platform');
	});

	it.each([
		['win32', WindowsStorageProbe],
		['darwin', DarwinStorageProbe],
		['linux', LinuxStorageProbe],
		['freebsd', LinuxStorageProbe],
	])('buildContainer(%s) 为 ListStorage 注入 %o 对应的出站适配器', (platform, Probe) => {
		const container = buildContainer({ platform: platform as NodeJS.Platform });
		expect(container.listStorage).toBeInstanceOf(ListStorage);
		expect(probeOf(container)).toBeInstanceOf(Probe);
	});

	it('每个容器拥有独立的用例与探测适配器实例，不共享可变探测状态', () => {
		const first = buildContainer({ platform: 'win32' });
		const second = buildContainer({ platform: 'win32' });
		expect(first.listStorage).not.toBe(second.listStorage);
		expect(probeOf(first)).not.toBe(probeOf(second));
	});
});
