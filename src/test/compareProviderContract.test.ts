import * as assert from 'assert';
import * as fs from 'fs';
import * as path from 'path';

/**
 * 对比视图宿主侧靠 `vscode` 驱动，单测里起不来；用源码契约锁住
 * 「读目录失败也必须回包」这条 —— 前端只有收到 level 才会结束「正在打开…」，
 * 宿主静默失败等于让用户永远等下去（这条是真实故障，不是假想）。
 */
function providerSource(): string {
	return fs.readFileSync(path.join(__dirname, '..', '..', 'src', 'compareProvider.ts'), 'utf8');
}

function methodBody(source: string, signature: string): string {
	const start = source.indexOf(signature);
	assert.ok(start >= 0, `源码里应能定位 ${signature}`);
	const rest = source.slice(start + signature.length);
	const next = rest.search(/\n\t(?:private|public|protected) /);
	return next >= 0 ? rest.slice(0, next) : rest;
}

describe('compareProvider 读层级回包契约', () => {
	it('读取抛异常时回一条带 error 的 level 消息，而不是让前端一直等', () => {
		const body = methodBody(providerSource(), 'private async postLevel(');
		assert.ok(body.includes('try {'), '必须包 try/catch');
		assert.ok(body.includes('wispkit.compare.level'), '失败也要回同一种消息类型');
		assert.ok(/error:\s*t\(/.test(body), 'catch 分支要给出可诊断的错误文案');
	});

	it('成功路径与失败路径都只发一条 level 消息（不能重复推送）', () => {
		const body = methodBody(providerSource(), 'private async postLevel(');
		const posts = body.match(/postMessage\(/g) ?? [];
		assert.strictEqual(posts.length, 2, 'catch 一条 + 正常一条，正好两条');
	});
});
