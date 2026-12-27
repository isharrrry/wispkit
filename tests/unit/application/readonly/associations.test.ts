import { describe, expect, it } from 'vitest';
import {
	DEFAULT_READONLY_GLOBS,
	HANDLED_ELSEWHERE,
	READONLY_VIEW_TYPE,
	associationsEqual,
	planApply,
	planRemove,
	readReadonlyGlobs,
} from '../../../../src/application/readonly/index.js';

describe('readonly/associations', () => {
	it('用户已有的其他条目原样保留，我们只占没有冲突的 glob', () => {
		const existing = { '*.foo': 'default', '*.txt': 'default' };
		const plan = planApply(existing, ['*.txt', '*.log']);
		expect(plan.next['*.foo']).toBe('default');
		expect(plan.next['*.txt']).toBe('default');
		expect(plan.next['*.log']).toBe(READONLY_VIEW_TYPE);
		expect(plan.applied).toEqual(['*.log']);
	});

	it('值已经是我们的 viewType 时仍记进 applied 且不产生写入', () => {
		const existing = { '*.txt': READONLY_VIEW_TYPE };
		const plan = planApply(existing, ['*.txt']);
		expect(plan.applied).toEqual(['*.txt']);
		expect(associationsEqual(existing, plan.next)).toBe(true);
	});

	it('planRemove 只删我们写过的，用户后来改过的保留', () => {
		expect(planRemove({ '*.ts': READONLY_VIEW_TYPE, '*.json': READONLY_VIEW_TYPE, '*.foo': 'default' }, ['*.ts', '*.json']))
			.toEqual({ '*.foo': 'default' });
		expect(planRemove({ '*.ts': 'default' }, ['*.ts'])).toEqual({ '*.ts': 'default' });
	});

	it('开一轮再关一轮回到用户原来的配置', () => {
		const original = { '*.foo': 'default' };
		const plan = planApply(original, ['*.ts', '*.log']);
		expect(associationsEqual(planRemove(plan.next, plan.applied), original)).toBe(true);
	});

	it('配置解析：非数组 / 空数组 / 全空白都回退默认集合', () => {
		expect(readReadonlyGlobs(undefined)).toEqual(DEFAULT_READONLY_GLOBS);
		expect(readReadonlyGlobs('*.ts')).toEqual(DEFAULT_READONLY_GLOBS);
		expect(readReadonlyGlobs([])).toEqual(DEFAULT_READONLY_GLOBS);
		expect(readReadonlyGlobs(['  ', ''])).toEqual(DEFAULT_READONLY_GLOBS);
		expect(readReadonlyGlobs([' *.ts ', '', '*.json'])).toEqual(['*.ts', '*.json']);
	});

	it('HANDLED_ELSEWHERE 排除其他 Wispkit 视图承载的类型，不排除普通文本', () => {
		for (const file of ['a.md', 'b.html', 'c.xaml', 'd.png', 'e.mp4']) {
			expect(HANDLED_ELSEWHERE.test(file)).toBe(true);
		}
		for (const file of ['a.ts', 'b.json', 'c.txt', 'd.log']) {
			expect(HANDLED_ELSEWHERE.test(file)).toBe(false);
		}
	});
});
