import * as assert from 'assert';
import * as fs from 'fs';
import * as path from 'path';
import {
	collectExplorerCommands,
	NATIVE_FILE_COMMANDS,
	SYSTEM_TERMINAL_COMMAND_ID,
	withSystemTerminalChildren,
} from '../../../../src/application/subtree/index.js';
import { planSystemTerminal, systemTerminalOptions, type SystemTerminalKind } from '../../../../src/application/shared/system-terminal.js';

/**
 * 子树宿主的「打开 / 移动」实现依赖宿主注入（`SubtreePanelHost`），不能在普通单测里
 * 实例化 vscode；这里用源码契约锁住几条**踩过一次的坑**，防止以后又改回同义但语义
 * 不对的内置命令。
 */
function providerSource(): string {
	return fs.readFileSync(path.join(import.meta.dirname, '..', '..', '..', '..', 'src', 'adapters', 'inbound', 'vscode', 'subtree', 'subtree-panel.ts'), 'utf8');
}

function compareSource(): string {
	return fs.readFileSync(path.join(import.meta.dirname, '..', '..', '..', '..', 'src', 'adapters', 'inbound', 'vscode', 'compare', 'compare-panel.ts'), 'utf8');
}

/** 取一个方法的函数体（从签名到下一个同级 `private` / `public` / `protected` 之间）。 */
function methodBody(source: string, signature: string): string {
	const start = source.indexOf(signature);
	assert.ok(start >= 0, `源码里应能定位 ${signature}`);
	const rest = source.slice(start + signature.length);
	const next = rest.search(/\n\t(?:private|public|protected) /);
	return next >= 0 ? rest.slice(0, next) : rest;
}

describe('subtreeProvider 打开 / 移动命令契约', () => {
	it('四条命令都有 fileAction 分支，前端才能走 native 通道', () => {
		const source = providerSource();
		for (const action of [
			'wispkit.subtree.openInTerminal',
			'wispkit.subtree.openInVSCode',
			'wispkit.subtree.openInSystemExplorer',
			'wispkit.subtree.moveTo',
		]) {
			assert.ok(source.includes(`case '${action}':`), `runFileAction 缺少 ${action} 分支`);
		}
	});

	it('「在内置终端打开」用宿主 createTerminal，不依赖「Open in Terminal」扩展', () => {
		const body = methodBody(providerSource(), 'private async openInTerminal(');
		assert.ok(body.includes('this.host.createTerminal('), '内置终端必须自己创建');
		assert.ok(!body.includes("executeCommand('openInTerminal'"),
			'不能反过来去调第三方扩展的 openInTerminal 命令');
		assert.ok(body.includes('cwd:'), '终端必须落在目标目录');
	});

	it('「在 VS Code 中打开」显式传 forceNewWindow，避免弹窗问「是否在新窗口打开」', () => {
		const body = methodBody(providerSource(), 'private async openInVSCode(');
		assert.ok(body.includes("executeCommand('vscode.openFolder'"), '应复用 openFolder');
		assert.ok(body.includes('{ forceNewWindow: true }'), '不传第二参会弹窗，与标签「在 VS Code 中打开」不符');
	});

	it('「在系统资源管理器中打开」走宿主 openWithSystem（打开目录本身）', () => {
		const body = methodBody(providerSource(), 'private async openInSystemExplorer(');
		assert.ok(body.includes('this.host.openWithSystem('), '必须直接交给操作系统，而不是 revealFileInOS');
		assert.ok(!body.includes('vscode.env.openExternal('),
			'openExternal 收的是 URI，Windows 上对目录 URI 会报 0x2「系统找不到指定的文件」');
		assert.ok(!body.includes('revealFileInOS'), 'revealFileInOS 是「定位选中文件」，语义不同');
	});

	it('「用默认应用打开」自己实现，不走内置 vscode.open', () => {
		const source = providerSource();
		assert.ok(source.includes("case 'wispkit.subtree.openDefault':"), 'runFileAction 缺少 openDefault 分支');
		const body = methodBody(source, 'private async openDefault(');
		assert.ok(body.includes('this.host.openWithSystem(target)'), '文件直接交给系统默认程序');
		assert.ok(!body.includes("executeCommand('vscode.open'"),
			'内置 vscode.open 要先过 getCommands 校验，缺失时整条静默消失');
	});

	it('「移动到…」选目录、拒绝移进自己、跨卷回退到复制 + 删除', () => {
		const body = methodBody(providerSource(), 'private async moveEntries(');
		assert.ok(body.includes('this.host.pickDirectory('), '目标是目录选择器');
		assert.ok(body.includes('destination === target'), '必须拒绝移动到它自己');
		assert.ok(body.includes('isInsideSubtree('), '必须拒绝把条目移动进它自己的子目录');
		assert.ok(body.includes('this.host.fs.rename('), '首选 rename（同一卷内最快）');
		assert.ok(body.includes('this.host.fs.copy('), '跨卷 rename 会失败，要回退到复制');
		assert.ok(body.includes('this.host.fs.delete('), '复制成功后才删源');
	});

	it('三个「打开」都用「文件取父目录、目录取自己」的同一口径', () => {
		const source = providerSource();
		const body = methodBody(source, 'private async folderFor(');
		assert.ok(body.includes('this.host.fs.stat('), '不能只靠缓存判断目录，条目可能已从树里消失');
		assert.ok(body.includes('pathOps.dirname('), '文件要落到它所在的目录');
		for (const signature of [
			'private async openInTerminal(',
			'private async openInVSCode(',
			'private async openInSystemExplorer(',
		]) {
			assert.ok(methodBody(source, signature).includes('this.folderFor('), `${signature} 应复用 folderFor`);
		}
	});
});

/**
 * 子项由宿主按平台注入。这条链路任何一环断掉，界面上的「系统终端打开」就变成
 * 一个空白二级菜单 —— 比没有更糟。
 */
describe('「系统终端打开」的子项随平台下发', () => {
	function childrenFor(platform: NodeJS.Platform): readonly { id: string }[] {
		const commands = withSystemTerminalChildren(collectExplorerCommands([]), systemTerminalOptions(platform));
		const command = commands.find(item => item.id === SYSTEM_TERMINAL_COMMAND_ID);
		assert.ok(command, `命令表里必须有「系统终端打开」（${platform}）`);
		const children = command.children ?? [];
		assert.ok(children.length > 0, `${platform} 上必须带上子项，否则前端没有二级菜单可展开`);
		return children;
	}

	it('Windows 下发四项，两个管理员入口排在正常入口之后', () => {
		assert.deepStrictEqual(childrenFor('win32').map(child => child.id), [
			'windows-cmd',
			'windows-powershell',
			'windows-cmd-admin',
			'windows-powershell-admin',
		]);
	});

	it('每个子项的 kind 在 Windows 上都有真实启动计划', () => {
		for (const child of childrenFor('win32')) {
			assert.ok(
				planSystemTerminal(child.id as SystemTerminalKind, 'C:\\demo', 'win32').length > 0,
				`${child.id} 没有启动计划，点了会什么都不发生`,
			);
		}
	});

	it('macOS / Linux 各一项，且不含本平台用不了的条目', () => {
		assert.deepStrictEqual(childrenFor('darwin').map(child => child.id), ['macos-terminal']);
		assert.deepStrictEqual(childrenFor('linux').map(child => child.id), ['linux-terminal']);
	});
});

describe('对比浏览与子树共用同一份命令表', () => {
	/**
	 * 两个面板的命令都来自 `collectExplorerCommands()`，因此宿主侧的 `runFileAction`
	 * 必须逐条对齐。漏一个的后果就是界面上冒「未知操作：wispkit.subtree.openInVSCode」
	 * —— 这是用户实际报过的缺陷，所以用源码契约永久锁住。
	 */
	it('每个 native 命令在 comparePanel 里都有分支，不会落到「未知操作」', () => {
		const source = compareSource();
		for (const command of NATIVE_FILE_COMMANDS) {
			const needle = command.id === SYSTEM_TERMINAL_COMMAND_ID
				? `case '${SYSTEM_TERMINAL_COMMAND_ID}':`
				: `case '${command.id}':`;
			assert.ok(source.includes(needle), `comparePanel 缺少 ${command.id} 分支，前端会显示「未知操作」`);
		}
	});

	it('对比浏览前端会展开二级菜单，而不是把子项当父命令回传', () => {
		const source = fs.readFileSync(path.join(import.meta.dirname, '..', '..', '..', '..', 'media', 'compare.js'), 'utf8');
		assert.ok(source.includes('function commandChildItems('), '需要按 children 生成子菜单');
		assert.ok(source.includes("type: 'wispkit.compare.systemTerminal'"), '子项必须走独立消息类型');
		assert.ok(source.includes('commandChildItems(pane, command)'), '菜单项要挂上 children');
	});
});
