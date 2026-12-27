import { randomBytes } from 'node:crypto';
import type { StandaloneHttpConfig, StandaloneRuntime } from '../../../application/standalone/index.js';
import { startServer, type RunningServer } from '../http/server.js';
import { parseArgs, UsageError } from './args.js';
import { present, renderHelp } from './presenters.js';

/** CLI 入口的依赖由宿主（main.ts）注入，适配器不 import composition。 */
export interface CliDeps {
	buildRuntime(platform: NodeJS.Platform): StandaloneRuntime;
	buildConfig(input: {
		platform: NodeJS.Platform;
		host: string;
		port: number;
		root: string;
		token: string;
		open: boolean;
		requestedView?: string;
		mediaRoot: string;
	}): StandaloneHttpConfig;
	mediaRoot: string;
}

/** 启动本地服务，打印可访问 URL，等待进程信号关闭。返回退出码。 */
export async function run(argv: readonly string[], cwd: string, platform: NodeJS.Platform, deps: CliDeps): Promise<number> {
	const command = parseArgs(argv, cwd);

	if (command.kind === 'help') {
		process.stdout.write(`${renderHelp()}\n`);
		return 0;
	}
	if (command.kind === 'version') {
		process.stdout.write(`${present(command).text}\n`);
		return 0;
	}

	const runtime = deps.buildRuntime(platform);
	const token = command.kind === 'web' ? (command.token ?? randomBytes(32).toString('hex')) : randomBytes(32).toString('hex');

	let root: string;
	let openUrl = '';
	let requestedView: string | undefined;

	if (command.kind === 'web') {
		root = command.root;
		requestedView = undefined;
	} else {
		const target = command.kind === 'open' ? command.filePath : command.target;
		const view = command.view;
		requestedView = view;
		let isDirectory = false;
		try {
			const stat = await runtime.fileSystem.stat(target);
			isDirectory = stat.isDirectory;
		} catch {
			// 目标不存在：交给 realpath 阶段报配置错误
		}
		root = isDirectory ? target : runtime.pathOps.dirname(target);
		openUrl = isDirectory
			? `/view?path=${encodeURIComponent(target)}&view=subtree`
			: `/view?path=${encodeURIComponent(target)}${view ? `&view=${encodeURIComponent(view)}` : ''}`;
	}

	let realRoot: string;
	try {
		realRoot = await runtime.fileSystem.realpath(root);
	} catch (error) {
		const reason = error instanceof Error ? error.message : String(error);
		process.stderr.write(`配置错误：无法访问根目录 ${root}（${reason}）\n`);
		return 3;
	}

	const config = deps.buildConfig({
		platform,
		host: command.kind === 'web' ? command.host : '127.0.0.1',
		port: command.kind === 'web' ? command.port : 0,
		root,
		token,
		open: command.kind === 'web' ? command.open : true,
		requestedView,
		mediaRoot: deps.mediaRoot,
	});

	let running: RunningServer;
	try {
		running = await startServer({ runtime, config, realRoot });
	} catch (error) {
		const reason = error instanceof Error ? error.message : String(error);
		process.stderr.write(`启动失败：${reason}\n`);
		return 4;
	}

	const finalUrl = command.kind === 'web'
		? running.url
		: `${running.url.replace(/\/$/, '')}${openUrl}`;
	process.stdout.write(`Wispkit 已启动：${finalUrl}\n`);

	if (command.kind === 'web' ? command.open : true) {
		void runtime.systemOpener.openPath(finalUrl).catch(() => {
			// 打开浏览器失败不影响服务运行，URL 已经打印。
		});
	}

	return await waitForShutdown(running);
}

function waitForShutdown(running: RunningServer): Promise<number> {
	return new Promise<number>(resolve => {
		let settled = false;
		const finish = (code: number): void => {
			if (settled) {
				return;
			}
			settled = true;
			void running.close().then(() => resolve(code));
		};
		process.once('SIGINT', () => finish(130));
		process.once('SIGTERM', () => finish(130));
	});
}

export { UsageError };
