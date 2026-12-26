import * as vscode from 'vscode';
import * as path from 'node:path';
import { t } from './i18n';
import { manifestPaths, parseManifest, resolveEntryPath, WISPKIT_VIEW_FOLDER, WISPKIT_VIEW_MANIFEST } from './subtree/wispkitView';

async function exists(target: string): Promise<boolean> {
	try {
		await vscode.workspace.fs.stat(vscode.Uri.file(target));
		return true;
	} catch {
		return false;
	}
}

async function readText(target: string): Promise<string> {
	const bytes = await vscode.workspace.fs.readFile(vscode.Uri.file(target));
	return Buffer.from(bytes).toString('utf8');
}

/**
 * 「展示」图标：在文件夹（或它的 `.WispkitView/` 子文件夹）里找 `Wispkit.json`，
 * 按配置里的 `entry` + `openWith` 打开。
 *
 * 任何一步失败都**明确告诉用户查了哪里、缺什么** —— 静默失败会让人以为图标坏了。
 */
export function registerWispkitView(context: vscode.ExtensionContext): vscode.Disposable {
	void context;

	return vscode.commands.registerCommand('wispkit.wispkitView.open', async (uri?: vscode.Uri) => {
		const target = uri ?? vscode.workspace.workspaceFolders?.[0]?.uri;
		if (!target) {
			void vscode.window.showWarningMessage(t('Wispkit：请从资源管理器里右键一个文件夹再点「展示」。'));
			return;
		}

		const folderPath = target.fsPath;
		const candidates = manifestPaths(folderPath);

		let manifestPath: string | undefined;
		for (const candidate of candidates) {
			if (await exists(candidate)) {
				manifestPath = candidate;
				break;
			}
		}
		if (!manifestPath) {
			void vscode.window.showWarningMessage(
				t('Wispkit：在 {folder} 里没找到配置文件。已查找：{candidates}', {
					folder: folderPath,
					candidates: `\n${candidates.map(candidate => `· ${candidate}`).join('\n')}`,
				}),
			);
			return;
		}

		let text: string;
		try {
			text = await readText(manifestPath);
		} catch (error) {
			void vscode.window.showWarningMessage(
				t('Wispkit：读不了 {path} —— {detail}', {
					path: manifestPath,
					detail: error instanceof Error ? error.message : String(error),
				}),
			);
			return;
		}

		const { manifest, error } = parseManifest(text);
		if (!manifest) {
			void vscode.window.showWarningMessage(t('Wispkit：{path} {reason}', {
				path: manifestPath,
				reason: error ?? t('配置无效。'),
			}));
			return;
		}

		const entryPath = resolveEntryPath(folderPath, manifest.entry);
		if (!entryPath) {
			void vscode.window.showWarningMessage(
				t('Wispkit：entry「{entry}」不是 {folder} 内的相对路径。', {
					entry: manifest.entry,
					folder: folderPath,
				}),
			);
			return;
		}
		if (!(await exists(entryPath))) {
			void vscode.window.showWarningMessage(t('Wispkit：入口文件不存在 —— {path}', { path: entryPath }));
			return;
		}

		try {
			await vscode.commands.executeCommand('vscode.openWith', vscode.Uri.file(entryPath), manifest.openWith);
		} catch (error) {
			const detail = error instanceof Error ? error.message : String(error);
			void vscode.window.showWarningMessage(
				t('Wispkit：viewType「{viewType}」打不开 {name} —— {detail}', {
					viewType: manifest.openWith,
					name: path.basename(entryPath),
					detail,
				}) + '\n'
				+ t('（可用的 Wispkit 视图：wispkit.html / wispkit.markdown / wispkit.image / wispkit.xaml / wispkit.text）'),
			);
			return;
		}

		if (manifest.title) {
			void vscode.window.showInformationMessage(t('Wispkit：{title}', { title: manifest.title }));
		}
	});
}

export { WISPKIT_VIEW_FOLDER, WISPKIT_VIEW_MANIFEST };
