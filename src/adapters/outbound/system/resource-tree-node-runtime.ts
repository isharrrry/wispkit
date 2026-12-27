import { randomUUID } from 'node:crypto';
import { setIdGenerator, setPathOps, setTempNameFactory } from '../../../application/resource-tree/index.js';
import type { IdGenerator, TempNameFactory } from '../../../application/resource-tree/index.js';
import { pathOpsForPlatform } from './node-path-ops.js';

/**
 * Node 宿主的资源树运行时：id 用 `crypto.randomUUID`，临时文件后缀带 pid + 时间 + 随机熵，
 * 路径语义用 win32 / posix `PathOps`。composition 与旧兼容 shim 在启动时调用
 * `configureNodeResourceTreeRuntime` 绑定到 application 核心的注入点。
 */

let nodeTempFactory: TempNameFactory | undefined;

export function createNodeIdGenerator(): IdGenerator {
	return { nextId: prefix => `${prefix}-${randomUUID()}` };
}

export function createNodeTempNameFactory(): TempNameFactory {
	if (!nodeTempFactory) {
		let sequence = 0;
		nodeTempFactory = {
			next() {
				sequence += 1;
				return `${process.pid.toString(36)}-${Date.now().toString(36)}-${sequence.toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
			},
		};
	}
	return nodeTempFactory;
}

export function configureNodeResourceTreeRuntime(platform: NodeJS.Platform): void {
	setPathOps(pathOpsForPlatform(platform));
	setIdGenerator(createNodeIdGenerator());
	setTempNameFactory(createNodeTempNameFactory());
}
