import type { StorageListing } from './dto.js';
import { buildPosixStorageTree, buildWindowsStorageTree } from './model.js';
import type { StorageProbe } from './storage-probe.js';

export class ListStorage {
	public constructor(private readonly probe: StorageProbe) {}

	public async execute(): Promise<StorageListing> {
		const snapshot = await this.probe.probe();
		const devices = snapshot.kind === 'windows'
			? buildWindowsStorageTree(snapshot.snapshot)
			: buildPosixStorageTree(snapshot.mounts, { removable: snapshot.removable });
		return { devices };
	}
}
