import { ParseExecutable } from '../../../../application/executable/index.js';
import {
	ParseShellLink,
	diffShortcutEdits,
	hasShortcutEdits,
	type BinaryFileGateway,
	type ShellLinkSettings,
	type ShortcutEditForm,
	type ShortcutWriter,
	type SystemOpener,
} from '../../../../application/shell-link/index.js';
import { t } from '../../../../application/shared/i18n/index.js';
import { describeExecutable, describeShellLink } from '../../../../ui/binary-view/describe.js';
import { renderBinaryPage } from '../../../../ui/binary-view/page.js';
import type { BinaryKind } from './view-types.js';

/** 解析前先挡掉超大文件：整份读进内存再解析，没有流式处理的必要。 */
export const MAX_BINARY_BYTES = 256 * 1024 * 1024;

export interface BinaryPageChrome {
	readonly title: string;
	readonly nonce: string;
	readonly csp: string;
	readonly runtimeScript: string;
	readonly runtimeStyle: string;
	readonly statusText?: string;
	readonly statusLevel?: 'ok' | 'error' | 'info';
}

export interface BinaryPresenterDependencies {
	readonly platform: NodeJS.Platform;
	readonly settings: ShellLinkSettings;
	readonly systemOpener: SystemOpener;
	readonly shortcutWriter: ShortcutWriter;
	readonly fileGateway: BinaryFileGateway;
}

export type BinarySaveResult = { readonly text: string; readonly level: 'ok' | 'error' | 'info' };

/**
 * `.lnk` / `.exe` 属性页的核心逻辑：读文件 → 解析 → 描述 → 渲染，以及保存与系统打开。
 *
 * 不 import `vscode`，所有宿主能力经端口注入，因此可以直接用 fake 单测；
 * 真正碰 `vscode` 的 `BinaryEditorProvider` 只是它的薄壳。
 */
export class BinaryPresenter {
	public constructor(private readonly deps: BinaryPresenterDependencies) {}

	public async openWithSystem(path: string): Promise<void> {
		await this.deps.systemOpener.openWithSystem(path);
	}

	public async buildPage(kind: BinaryKind, path: string, chrome: BinaryPageChrome): Promise<string> {
		const base = {
			title: chrome.title,
			csp: chrome.csp,
			nonce: chrome.nonce,
			runtimeScript: chrome.runtimeScript,
			runtimeStyle: chrome.runtimeStyle,
			kind,
			statusText: chrome.statusText,
			statusLevel: chrome.statusLevel,
		};

		let bytes: Uint8Array;
		try {
			const stat = await this.deps.fileGateway.stat(path);
			if (stat.size > MAX_BINARY_BYTES) {
				return renderBinaryPage({
					...base,
					subtitle: t('文件太大'),
					sections: [],
					notices: [],
					error: t('文件 {size} 字节，超过 {limit} 字节的解析上限。', { size: stat.size, limit: MAX_BINARY_BYTES }),
				});
			}
			bytes = await this.deps.fileGateway.read(path);
		} catch (error) {
			return renderBinaryPage({
				...base,
				subtitle: t('无法读取'),
				sections: [],
				notices: [],
				error: t('读取失败：{reason}', { reason: error instanceof Error ? error.message : String(error) }),
			});
		}

		if (kind === 'lnk') {
			const parsed = new ParseShellLink().execute(bytes);
			if (!parsed.ok) {
				return renderBinaryPage({
					...base,
					subtitle: t('不是可识别的 Windows 快捷方式'),
					sections: [],
					notices: [],
					error: parsed.error,
				});
			}
			const targetPath = parsed.value.targetPath ?? parsed.value.environmentTarget;
			const probe = targetPath ? await this.deps.fileGateway.probe(targetPath) : undefined;
			const described = describeShellLink(parsed.value, probe, {
				allowEdit: this.deps.settings.allowEdit,
				platform: this.deps.platform,
			});
			return renderBinaryPage({
				...base,
				subtitle: described.subtitle,
				sections: described.sections,
				notices: described.notices,
				form: described.form,
			});
		}

		const parsed = new ParseExecutable().execute(bytes);
		if (!parsed.ok) {
			return renderBinaryPage({
				...base,
				subtitle: t('不是可识别的 PE 可执行文件'),
				sections: [],
				notices: [],
				error: parsed.error,
			});
		}
		const described = describeExecutable(parsed.value);
		return renderBinaryPage({
			...base,
			subtitle: described.subtitle,
			sections: described.sections,
			notices: described.notices,
		});
	}

	public async saveShortcut(path: string, form: ShortcutEditForm): Promise<BinarySaveResult> {
		if (this.deps.platform !== 'win32') {
			return { text: t('只有 Windows 能改写快捷方式。'), level: 'error' };
		}
		const bytes = await this.deps.fileGateway.read(path);
		const parsed = new ParseShellLink().execute(bytes);
		if (!parsed.ok) {
			return { text: t('无法读取现有快捷方式：{reason}', { reason: parsed.error }), level: 'error' };
		}
		const current = parsed.value;
		const edits = diffShortcutEdits(form, {
			targetPath: current.targetPath ?? current.environmentTarget,
			arguments: current.arguments,
			workingDirectory: current.workingDirectory,
			description: current.name,
		});
		if (!hasShortcutEdits(edits)) {
			return { text: t('没有需要保存的改动。'), level: 'info' };
		}
		try {
			await this.deps.shortcutWriter.rewrite(path, edits);
		} catch (error) {
			return { text: t('保存失败：{reason}', { reason: error instanceof Error ? error.message : String(error) }), level: 'error' };
		}
		return { text: t('已保存，属性已刷新。'), level: 'ok' };
	}
}
