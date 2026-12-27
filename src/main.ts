import * as path from 'node:path';
import { run, UsageError } from './adapters/inbound/cli/run.js';
import { readStandaloneHttpConfig } from './composition/config.js';
import { buildStandaloneRuntime } from './composition/standalone.js';

// CJS bundle（out/wispkit.cjs）运行时提供 __dirname；ESM 源码下由 esbuild 转换为 CJS 后可用。
declare const __dirname: string;
const mediaRoot = path.join(__dirname, 'web');

void (async () => {
	try {
		const code = await run(process.argv.slice(2), process.cwd(), process.platform, {
			buildRuntime: buildStandaloneRuntime,
			buildConfig: readStandaloneHttpConfig,
			mediaRoot,
		});
		process.exitCode = code;
	} catch (error) {
		if (error instanceof UsageError) {
			process.stderr.write(`参数错误：${error.message}\n`);
			process.exitCode = 2;
		} else {
			process.stderr.write(`错误：${error instanceof Error ? error.message : String(error)}\n`);
			process.exitCode = 1;
		}
	}
})();
