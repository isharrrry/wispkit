import { realpathSync, statSync } from 'node:fs';
import type { StandaloneHttpConfig } from '../application/standalone/index.js';

export interface RuntimeConfig {
	readonly platform: NodeJS.Platform;
}

export function readRuntimeConfig(platform: NodeJS.Platform = process.platform): RuntimeConfig {
	if (!platform) {
		throw new Error('运行时配置缺少 platform');
	}
	return Object.freeze({ platform });
}

export type { StandaloneHttpConfig };

/** 独立工具的 HTTP 配置校验与冻结（核心 DTO 类型在 application/standalone）。 */
export function readStandaloneHttpConfig(input: {
	platform: NodeJS.Platform;
	host: string;
	port: number;
	root: string;
	token: string;
	open: boolean;
	requestedView?: string;
	mediaRoot: string;
}): StandaloneHttpConfig {
	if (!input.host || !input.root || !input.token) {
		throw new Error('独立工具配置缺少 host / root / token');
	}
	if (!Number.isInteger(input.port) || input.port < 0 || input.port > 65535) {
		throw new Error('独立工具端口非法');
	}
	return Object.freeze({
		platform: input.platform,
		host: input.host,
		port: input.port,
		root: input.root,
		token: input.token,
		open: input.open,
		requestedView: input.requestedView,
		mediaRoot: input.mediaRoot,
		sandboxHtml: process.env.WISPKIT_SANDBOX_HTML === '1',
		extraRoots: (process.env.WISPKIT_EXTRA_ROOTS ?? '')
			.split(';')
			.map(part => part.trim())
			.flatMap(part => {
				if (!part) { return []; }
				try {
					// Match fs.promises.realpath, including Windows 8.3 aliases.
					const canonical = realpathSync.native(part);
					return statSync(canonical).isDirectory() ? [canonical] : [];
				} catch { return []; }
			}),
	});
}
