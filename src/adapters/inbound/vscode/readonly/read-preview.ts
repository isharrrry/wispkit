import type { ReadonlyPreview, ReadTextPreview } from '../../../../application/readonly/index.js';

export interface ReadonlyEditorDependencies {
	readonly readPreview: ReadTextPreview;
}

/** 只读视图的读取路径：统一经 `ReadTextPreview` 用例，避免入站绕过端口。 */
export async function readReadonlyPreview(
	deps: ReadonlyEditorDependencies,
	fsPath: string,
	maxBytes: number,
	maxLines: number,
): Promise<ReadonlyPreview> {
	return deps.readPreview.execute(fsPath, maxBytes, maxLines);
}
