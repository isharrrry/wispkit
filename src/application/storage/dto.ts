import type { StorageDeviceNode } from './model.js';

export interface StorageListing {
	readonly devices: readonly StorageDeviceNode[];
}
