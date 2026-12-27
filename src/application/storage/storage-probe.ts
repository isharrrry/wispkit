import type { RawMountEntry, WindowsStorageSnapshot } from './model.js';

export type StorageSnapshot =
	| { readonly kind: 'windows'; readonly snapshot: WindowsStorageSnapshot }
	| {
		readonly kind: 'posix';
		readonly mounts: readonly RawMountEntry[];
		readonly removable?: ReadonlySet<string>;
	};

export interface StorageProbe {
	probe(): Promise<StorageSnapshot>;
}
