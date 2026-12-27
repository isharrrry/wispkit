import * as assert from 'assert';
import {
	collectExplorerCommands,
	groupCommands,
	humanizeCommandIdFull,
	nlsKeyCandidates,
	resolveCommandLabel,
	resolveExtensionDisplayName,
} from '../../../../src/application/subtree/index.js';
import { readJson } from '../../../helpers/manifest.js';

const WISPKIT_ID = 'harrrry.wispkit';

function extensionCommands(packageJson: unknown, nls?: Record<string, string>, id = WISPKIT_ID) {
	return collectExplorerCommands([{ id, packageJson, nls }]).filter(command => command.kind === 'extension');
}

describe('扩展提供：标题解析', () => {
	it('本仓清单里的每条菜单命令都解析出可读标题，且不留占位符 / id / nls key 名', () => {
		const commands = extensionCommands(readJson('package.json'), readJson('package.nls.json'));
		assert.ok(commands.length > 0, 'package.json 应当贡献了 explorer/context 菜单项');

		for (const command of commands) {
			assert.ok(command.label.trim().length > 0, `${command.id} 缺标题`);
			assert.notStrictEqual(command.label, command.id, `${command.id} 把 command id 当成了标题`);
			assert.ok(!command.label.includes('%'), `${command.id} 的标题里还留着 %占位符%：${command.label}`);
			assert.ok(
				!/^(title|open|command)$/i.test(command.label),
				`${command.id} 退化成无信息量的短名「${command.label}」`,
			);
		}
	});

	it('中文 nls 里每条占位符都有对应词条（否则中文界面会退回英文或派生名）', () => {
		const packageJson = readJson('package.json');
		const nlsZh = readJson('package.nls.zh-cn.json');
		const used = new Set<string>();
		const collect = (value: any): void => {
			if (typeof value === 'string') {
				for (const match of value.matchAll(/%([^%]+)%/g)) {
					used.add(match[1]!);
				}
			} else if (Array.isArray(value)) {
				value.forEach(collect);
			} else if (value && typeof value === 'object') {
				Object.values(value).forEach(collect);
			}
		};
		collect(packageJson);

		const missing = [...used].filter(key => typeof nlsZh[key] !== 'string' || !nlsZh[key].trim());
		assert.deepStrictEqual(missing, [], `package.nls.zh-cn.json 缺少这些键：${missing.join(', ')}`);
	});

	it('清单 key 查不到时，按 command id 反推常见 nls key 形态', () => {
		const nls = { 'command.subtree.open.title': '浏览子树' };
		assert.strictEqual(resolveCommandLabel('%command.doesNotExist%', 'wispkit.subtree.open', nls), '浏览子树');
	});

	it('nls 缺失时用 id 派生，而不是拿 nls key 派生（key 往往只剩一个 Title）', () => {
		assert.strictEqual(resolveCommandLabel('%command.subtree.open.title%', 'wispkit.subtree.open'), 'Open');
	});

	it('同一扩展内派生名撞车时，用完整 id 补足区分度', () => {
		const packageJson = {
			contributes: {
				menus: {
					'explorer/context': [
						{ command: 'wispkit.subtree.open' },
						{ command: 'wispkit.wispkitView.open' },
						{ command: 'wispkit.graph3d.open' },
					],
				},
			},
		};
		const labels = extensionCommands(packageJson).map(command => command.label);
		assert.deepStrictEqual(labels, ['Subtree Open', 'Wispkit View Open', 'Graph3d Open']);
	});

	it('不会因为补足区分度而制造重复', () => {
		const packageJson = {
			contributes: {
				menus: {
					'explorer/context': [
						{ command: 'demo.open' },
						{ command: 'demo.close' },
					],
				},
			},
		};
		const labels = extensionCommands(packageJson).map(command => command.label);
		assert.strictEqual(new Set(labels).size, labels.length);
	});

	it('nlsKeyCandidates 覆盖常见命名形态', () => {
		const candidates = nlsKeyCandidates('wispkit.subtree.open');
		assert.ok(candidates.includes('command.subtree.open.title'));
		assert.ok(candidates.includes('subtree.open.title'));
		assert.ok(candidates.includes('wispkit.subtree.open.title'));
		assert.ok(candidates.includes('wispkit.subtree.open'));
		assert.deepStrictEqual(nlsKeyCandidates(''), []);
	});

	it('humanizeCommandIdFull 去掉发布者段，保留其余段', () => {
		assert.strictEqual(humanizeCommandIdFull('wispkit.subtree.open'), 'Subtree Open');
		assert.strictEqual(humanizeCommandIdFull('solo'), 'Solo');
		assert.strictEqual(humanizeCommandIdFull(''), '未命名命令');
	});
});

describe('扩展提供：按扩展分组', () => {
	it('分组标题用扩展显示名', () => {
		const packageJson = { displayName: 'Demo Toolkit', contributes: { menus: { 'explorer/context': [{ command: 'demo.a' }] } } };
		const commands = extensionCommands(packageJson, undefined, 'demo.ext');
		assert.strictEqual(commands[0]!.groupLabel, 'Demo Toolkit');
	});

	it('displayName 是占位符时按 nls 解析，缺失退回 name，再退回 id', () => {
		assert.strictEqual(
			resolveExtensionDisplayName({ displayName: '%ext.displayName%' }, 'a.b', { 'ext.displayName': '本地化名' }),
			'本地化名',
		);
		assert.strictEqual(resolveExtensionDisplayName({ displayName: '%missing%', name: 'pkg-name' }, 'a.b'), 'pkg-name');
		assert.strictEqual(resolveExtensionDisplayName({}, 'a.b'), 'a.b');
	});

	it('不同扩展各成一组，且排在固定分组之后', () => {
		const one = { displayName: 'Ext One', contributes: { menus: { 'explorer/context': [{ command: 'one.a' }] } } };
		const two = { displayName: 'Ext Two', contributes: { menus: { 'explorer/context': [{ command: 'two.b' }] } } };
		const commands = collectExplorerCommands([
			{ id: 'one', packageJson: one },
			{ id: 'two', packageJson: two },
		]).filter(command => command.group === 'edit' || command.kind === 'extension');

		const groups = groupCommands(commands);
		const extensionGroups = groups.filter(group => group.group === 'extension');
		assert.deepStrictEqual(extensionGroups.map(group => group.label), ['Ext One', 'Ext Two']);
		assert.deepStrictEqual(extensionGroups.map(group => group.key), ['extension:one', 'extension:two']);
		// 「编辑」等在扩展分组之前
		const firstExtension = groups.findIndex(group => group.group === 'extension');
		assert.ok(firstExtension > 0);
		assert.ok(groups.slice(0, firstExtension).every(group => group.group !== 'extension'));
	});

	it('固定分组标题可翻译，扩展分组标题保持扩展名原样', () => {
		const commands = extensionCommands({
			displayName: 'Ext One',
			contributes: { menus: { 'explorer/context': [{ command: 'one.a' }] } },
		}, undefined, 'one');

		const groups = groupCommands([...commands], 'en');
		assert.strictEqual(groups.find(group => group.group === 'extension')?.label, 'Ext One');
	});
});
