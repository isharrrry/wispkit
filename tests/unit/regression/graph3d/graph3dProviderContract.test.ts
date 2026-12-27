import * as assert from 'assert';
import * as fs from 'fs';
import * as path from 'path';

/**
 * provider 依赖 vscode，不能在单测里实例化；这里锁定「打开」与「刷新」
 * 都必须走同一条图片解析管线，避免以后只在其中一条路径上挂图片。
 *
 * graph3d 域迁移后，注册逻辑在入站适配器，图片 IO 在出站 `NodeImageReader`
 * 实现（经 composition 注入），所以本契约分别读这两处源码。
 */
function inboundProviderSource(): string {
	return fs.readFileSync(path.join(import.meta.dirname, '..', '..', '..', '..', 'src', 'adapters', 'inbound', 'vscode', 'graph3d', 'provider.ts'), 'utf8');
}

function outboundReaderSource(): string {
	return fs.readFileSync(path.join(import.meta.dirname, '..', '..', '..', '..', 'src', 'adapters', 'outbound', 'vscode', 'graph3d-node-image-reader.ts'), 'utf8');
}

describe('graph3dProvider 图片解析契约', () => {
	it('打开与刷新共用 loadElements，且都经过 attachNodeImages', () => {
		const source = inboundProviderSource();
		assert.ok(source.includes('attachNodeImages'), 'loadElements 必须挂图片');
		assert.strictEqual((source.match(/await loadElements\(/g) ?? []).length, 2,
			'初始打开与刷新都要调用 loadElements（缺一个就会有一条路径没有图片）');
	});

	it('图片 IO 面向 NodeImageReader 端口，出站实现走 workspace.fs 的异步 stat / readFile', () => {
		const inbound = inboundProviderSource();
		assert.ok(inbound.includes('NodeImageReader'), '入站必须面向图片读取端口而不是直接 IO');
		assert.ok(!/vscode\.workspace\.fs\.stat/.test(inbound), '入站不得直接依赖 workspace.fs 具体实现');

		const outbound = outboundReaderSource();
		assert.ok(outbound.includes('vscode.workspace.fs.stat'), '存在性检查必须用异步 stat');
		assert.ok(outbound.includes('vscode.workspace.fs.readFile'), '图片内容必须用异步 readFile');
		assert.ok(outbound.includes('vscode.FileType.File'), '目录不能当成图片文件读取');
	});
});
