import type { ViewKind } from './model.js';

export interface ViewDescriptor {
	readonly kind: ViewKind;
	readonly filePath: string;
	readonly title: string;
	readonly isDirectory: boolean;
}
