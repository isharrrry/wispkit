import { t } from '../../../../application/shared/i18n/index.js';
import type { PathOps } from '../../../../application/shared/path-ops.js';
import {
	WISPKIT_VIEW_FOLDER,
	WISPKIT_VIEW_MANIFEST,
	manifestPaths,
	parseManifest,
	resolveEntryPath,
} from '../../../../application/subtree/index.js';

/**
 * 「展示」命令的宿主无关核心：找 `Wispkit.json`、解析、校验 entry 越界、按 viewType 打开。
 *
 * 不 import `vscode`：文件存在性 / 读文本 / 命令执行 / 提示全部经 `WispkitViewHost` 注入。
 * 真实 VS Code 装配见 `src/composition/domains/subtree.ts`；旧 `src/wispkitViewProvider.ts`
 * 仍保留旧导出 `registerWispkitView`，其内部经旧 shim 委托 `application/subtree` 的新核心。
 */

export interface WispkitViewHost {
	readonly pathOps: PathOps;
	readonly exists: (path: string) => Promise<boolean>;
	readonly readText: (path: string) => Promise<string>;
	readonly showWarning: (message: string) => void;
	readonly showInformation: (message: string) => void;
	readonly executeCommand: (command: string, ...args: unknown[]) => Promise<void>;
}

export { WISPKIT_VIEW_FOLDER, WISPKIT_VIEW_MANIFEST };

export async function openWispkitView(folderPath: string, host: WispkitViewHost): Promise<void> {
	const candidates = manifestPaths(folderPath, host.pathOps);

	let manifestPath: string | undefined;
	for (const candidate of candidates) {
		if (await host.exists(candidate)) {
			manifestPath = candidate;
			break;
		}
	}
	if (!manifestPath) {
		host.showWarning(
			t('Wispkit：在 {folder} 里没找到配置文件。已查找：{candidates}', {
				folder: folderPath,
				candidates: `\n${candidates.map(candidate => `· ${candidate}`).join('\n')}`,
			}),
		);
		return;
	}

	let text: string;
	try {
		text = await host.readText(manifestPath);
	} catch (error) {
		host.showWarning(
			t('Wispkit：读不了 {path} —— {detail}', {
				path: manifestPath,
				detail: error instanceof Error ? error.message : String(error),
			}),
		);
		return;
	}

	const { manifest, error } = parseManifest(text);
	if (!manifest) {
		host.showWarning(t('Wispkit：{path} {reason}', {
			path: manifestPath,
			reason: error ?? t('配置无效。'),
		}));
		return;
	}

	const entryPath = resolveEntryPath(folderPath, manifest.entry, host.pathOps);
	if (!entryPath) {
		host.showWarning(t('Wispkit：entry「{entry}」不是 {folder} 内的相对路径。', {
			entry: manifest.entry,
			folder: folderPath,
		}));
		return;
	}
	if (!(await host.exists(entryPath))) {
		host.showWarning(t('Wispkit：入口文件不存在 —— {path}', { path: entryPath }));
		return;
	}

	try {
		await host.executeCommand('vscode.openWith', entryPath, manifest.openWith);
	} catch (error) {
		const detail = error instanceof Error ? error.message : String(error);
		host.showWarning(
			t('Wispkit：viewType「{viewType}」打不开 {name} —— {detail}', {
				viewType: manifest.openWith,
				name: host.pathOps.basename(entryPath),
				detail,
			})
			+ '\n'
			+ t('（可用的 Wispkit 视图：wispkit.html / wispkit.markdown / wispkit.image / wispkit.xaml / wispkit.text）'),
		);
		return;
	}

	if (manifest.title) {
		host.showInformation(t('Wispkit：{title}', { title: manifest.title }));
	}
}
