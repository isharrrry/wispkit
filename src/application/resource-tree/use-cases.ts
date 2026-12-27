import { t } from '../shared/i18n/index.js';
import { serializeStore, type ResourceTreeStore } from './model.js';
import { classifyExternalChange } from './storage-core.js';
import type { FolderStateCache } from './folder-state-cache.js';
import type { OverwriteConfirm, ResourceTreeRepository } from './ports.js';

export interface CommitOutcome {
	readonly ok: boolean;
	readonly store: ResourceTreeStore;
	readonly lastPersistedText: string | undefined;
}

/**
 * 「提交变更」编排：写入前先读磁盘、按规范化文本分类外部修改、必要时经确认端口
 * 询问用户，确认后才原子覆盖；任何一步失败都保留当前内存树。
 *
 * 这是从旧 provider 的 `commit()` 中抽出的可测试业务编排：宿主差异（对话框、文件
 * 系统）都经端口注入，核心只负责决策顺序。
 */
export class CommitResourceTree {
	public constructor(
		private readonly repository: ResourceTreeRepository,
		private readonly confirm: OverwriteConfirm,
	) {}

	public async execute(
		current: ResourceTreeStore,
		next: ResourceTreeStore,
		lastPersistedText: string | undefined,
	): Promise<CommitOutcome> {
		if (next === current) {
			return { ok: false, store: current, lastPersistedText };
		}
		const resolution = this.repository.resolve();
		if (resolution.error || !resolution.path) {
			return { ok: false, store: current, lastPersistedText };
		}
		const disk = await this.repository.read();
		if (disk.error) {
			const allowed = await this.confirm.confirm({ kind: 'modified', detail: disk.error });
			if (!allowed) {
				return { ok: false, store: current, lastPersistedText };
			}
		} else {
			const diskText = disk.exists ? serializeStore(disk.store) : undefined;
			const kind = classifyExternalChange(lastPersistedText, diskText);
			if (kind !== 'none') {
				const detail = kind === 'deleted'
					? t('文件已不存在')
					: t('内容与扩展上次确认的版本不同');
				const allowed = await this.confirm.confirm({ kind, detail });
				if (!allowed) {
					return { ok: false, store: current, lastPersistedText };
				}
			}
		}
		await this.repository.write(next);
		return { ok: true, store: next, lastPersistedText: serializeStore(next) };
	}
}

/**
 * 「探测文件夹状态」编排：把缓存刷新封装成对宿主机不可见的用例入口。
 * 状态是否变化（决定要不要重绘树）由返回值给出。
 */
export class ProbeFolderStates {
	public constructor(private readonly cache: FolderStateCache) {}

	public async execute(paths: Iterable<string>, options: { force?: boolean } = {}): Promise<boolean> {
		return this.cache.refresh(paths, options);
	}
}
