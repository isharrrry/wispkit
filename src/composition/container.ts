import { ListStorage } from '../application/storage/index.js';
import type { StorageProbe } from '../application/storage/index.js';
import { DarwinStorageProbe } from '../adapters/outbound/storage/darwin-storage-probe.js';
import { LinuxStorageProbe } from '../adapters/outbound/storage/linux-storage-probe.js';
import { WindowsStorageProbe } from '../adapters/outbound/storage/windows-storage-probe.js';
import type { RuntimeConfig } from './config.js';

export interface Container {
	readonly listStorage: ListStorage;
}

export function buildContainer(config: RuntimeConfig): Container {
	return { listStorage: new ListStorage(createStorageProbe(config.platform)) };
}

function createStorageProbe(platform: NodeJS.Platform): StorageProbe {
	if (platform === 'win32') {
		return new WindowsStorageProbe();
	}
	if (platform === 'darwin') {
		return new DarwinStorageProbe();
	}
	return new LinuxStorageProbe();
}
