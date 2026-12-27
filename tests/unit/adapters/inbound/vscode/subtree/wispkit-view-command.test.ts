import { describe, expect, it } from 'vitest';
import { createPosixPathOps } from '../../../../../../src/application/shared/path-ops.js';
import { openWispkitView } from '../../../../../../src/adapters/inbound/vscode/subtree/wispkit-view-command.js';
import type { WispkitViewHost } from '../../../../../../src/adapters/inbound/vscode/subtree/wispkit-view-command.js';

function makeHost(overrides: Partial<WispkitViewHost> = {}): WispkitViewHost & { warnings: string[]; infos: string[]; opened: unknown[][] } {
	const warnings: string[] = [];
	const infos: string[] = [];
	const opened: unknown[][] = [];
	return {
		pathOps: createPosixPathOps(),
		exists: async path => path.endsWith('Wispkit.json') || path.endsWith('index.html'),
		readText: async () => '{"entry":"index.html","openWith":"wispkit.html","title":"演示"}',
		showWarning: message => void warnings.push(message),
		showInformation: message => void infos.push(message),
		executeCommand: async (command, ...args) => void opened.push([command, ...args]),
		warnings,
		infos,
		opened,
		...overrides,
	};
}

describe('subtree 入站：展示命令', () => {
	it('找到清单、解析并 openWith 打开入口，显示标题', async () => {
		const host = makeHost();
		await openWispkitView('/proj', host);
		expect(host.opened[0]?.[0]).toBe('vscode.openWith');
		expect(host.opened[0]?.[1]).toBe('/proj/index.html');
		expect(host.opened[0]?.[2]).toBe('wispkit.html');
		expect(host.infos).toContain('Wispkit：演示');
	});

	it('找不到清单时给出可读原因（列出查找位置）', async () => {
		const host = makeHost({ exists: async () => false });
		await openWispkitView('/proj', host);
		expect(host.warnings[0]).toMatch(/没找到配置文件/);
		expect(host.warnings[0]).toContain('.WispkitView');
	});

	it('entry 越界时拒绝打开', async () => {
		const host = makeHost({ readText: async () => '{"entry":"../outside.html","openWith":"wispkit.html"}' });
		await openWispkitView('/proj', host);
		expect(host.warnings[0]).toMatch(/不是 .* 内的相对路径/);
		expect(host.opened).toHaveLength(0);
	});

	it('清单不是合法 JSON 时给出原因', async () => {
		const host = makeHost({ readText: async () => '{' });
		await openWispkitView('/proj', host);
		expect(host.warnings[0]).toMatch(/JSON/);
	});
});
