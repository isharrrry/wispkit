import * as assert from 'assert';
import * as fs from 'fs';
import * as path from 'path';

/**
 * 对比视图宿主侧靠宿主注入驱动，单测里起不来；用源码契约锁住
 * 「读目录失败也必须回包」这条 —— 前端只有收到 level 才会结束「正在打开…」，
 * 宿主静默失败等于让用户永远等下去（这条是真实故障，不是假想）。
 *
 * compare 域迁移后，读层级走 `ReadSubtreeLevel` 用例（失败不抛异常、返回 error 字段），
 * 面板在 `postLevel` 里把 `result.error` 原样回传；越界路径在 `handleRead` 直接回 error level。
 */
function panelSource(): string {
	return fs.readFileSync(path.join(import.meta.dirname, '..', '..', '..', '..', 'src', 'adapters', 'inbound', 'vscode', 'compare', 'compare-panel.ts'), 'utf8');
}

function methodBody(source: string, signature: string): string {
	const start = source.indexOf(signature);
	assert.ok(start >= 0, `源码里应能定位 ${signature}`);
	const rest = source.slice(start + signature.length);
	const next = rest.search(/\n\t(?:private|public|protected) /);
	return next >= 0 ? rest.slice(0, next) : rest;
}

describe('comparePanel 读层级回包契约', () => {
	it('读层级经 ReadSubtreeLevel 用例，失败把 error 字段回进 level 消息', () => {
		const body = methodBody(panelSource(), 'private async postLevel(');
		assert.ok(body.includes('this.readLevel.execute('), '读层级必须走用例，而不是面板自己直接 IO');
		assert.ok(body.includes("type: 'wispkit.compare.level'"), '回包必须用 level 消息类型');
		assert.ok(body.includes('error: result.error'), '失败要把用例的 error 字段原样回传，不能吞掉');
	});

	it('成功路径与失败路径都只发一条 level 消息（不能重复推送）', () => {
		const body = methodBody(panelSource(), 'private async postLevel(');
		const posts = body.match(/postMessage\(/g) ?? [];
		assert.strictEqual(posts.length, 1, 'postLevel 只回一条 level 消息');
	});

	it('路径越界 / 为空时在 handleRead 直接回 error level，前端不会一直等', () => {
		const body = methodBody(panelSource(), 'private async handleRead(');
		assert.ok(body.includes("type: 'wispkit.compare.level'"), '越界也要回 level 消息');
		assert.ok(body.includes('error:'), '越界要给出可诊断的 error 文案');
	});
});
