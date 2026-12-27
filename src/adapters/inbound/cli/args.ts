/**
 * CLI 参数解析：纯函数，不读 `process.env`、不启动服务。退出码语义由 `presenters` 决定。
 * token 默认值不在这里生成（需要 `node:crypto`），由入口注入。
 */

export class UsageError extends Error {
	public constructor(message: string) {
		super(message);
		this.name = 'UsageError';
	}
}

export interface OpenCommand {
	readonly kind: 'open';
	readonly filePath: string;
	readonly view?: string;
	readonly web: boolean;
}

export interface WebCommand {
	readonly kind: 'web';
	readonly root: string;
	readonly port: number;
	readonly host: string;
	readonly open: boolean;
	readonly token?: string;
}

export interface ServeCommand {
	readonly kind: 'serve';
	readonly target: string;
	readonly view?: string;
}

export interface HelpCommand {
	readonly kind: 'help';
}

export interface VersionCommand {
	readonly kind: 'version';
}

export type CliCommand = OpenCommand | WebCommand | ServeCommand | HelpCommand | VersionCommand;

const ALLOWED_HOSTS = new Set(['127.0.0.1', 'localhost', '[::1]', '::1']);

function nextValue(argv: readonly string[], index: number, flag: string): string {
	const value = argv[index + 1];
	if (typeof value !== 'string' || value.startsWith('--')) {
		throw new UsageError(`选项 ${flag} 需要一个值`);
	}
	return value;
}

function parsePort(raw: string): number {
	const port = Number(raw);
	if (!Number.isInteger(port) || port < 0 || port > 65535) {
		throw new UsageError(`端口非法：${raw}（应为 0-65535）`);
	}
	return port;
}

function parseHost(raw: string): string {
	if (!ALLOWED_HOSTS.has(raw)) {
		throw new UsageError(`主机只允许 127.0.0.1 / localhost / [::1]，收到：${raw}`);
	}
	return raw;
}

interface CommonFlags {
	port: number;
	host: string;
	open: boolean;
	token?: string;
	view?: string;
	root?: string;
}

function parseCommonFlags(argv: readonly string[], index: number, initial: CommonFlags): { next: number; flags: CommonFlags } {
	let cursor = index;
	const out: CommonFlags = { ...initial };
	while (cursor < argv.length) {
		const arg = argv[cursor];
		if (arg === '--port') {
			out.port = parsePort(nextValue(argv, cursor, '--port'));
			cursor += 2;
			continue;
		}
		if (arg === '--host') {
			out.host = parseHost(nextValue(argv, cursor, '--host'));
			cursor += 2;
			continue;
		}
		if (arg === '--root') {
			out.root = nextValue(argv, cursor, '--root');
			cursor += 2;
			continue;
		}
		if (arg === '--open') {
			out.open = true;
			cursor += 1;
			continue;
		}
		if (arg === '--token') {
			out.token = nextValue(argv, cursor, '--token');
			cursor += 2;
			continue;
		}
		if (arg === '--view') {
			out.view = nextValue(argv, cursor, '--view');
			cursor += 2;
			continue;
		}
		throw new UsageError(`未知选项：${arg}`);
	}
	return { next: cursor, flags: out };
}

/**
 * 解析命令行。`--help` / `--version` 可出现在任意位置，优先于其它参数。
 * `cwd` 用于 `web` 的默认 root。
 */
export function parseArgs(argv: readonly string[], cwd: string): CliCommand {
	const args = [...argv];
	if (args.length === 0 || args.includes('--help') || args.includes('-h')) {
		return { kind: 'help' };
	}
	if (args.includes('--version') || args.includes('-V')) {
		return { kind: 'version' };
	}

	const command = args[0];
	if (command === undefined) {
		return { kind: 'help' };
	}

	if (command === 'web') {
		const parsed = parseCommonFlags(args, 1, { port: 0, host: '127.0.0.1', open: false });
		const rest = args.slice(parsed.next);
		if (rest.length > 0) {
			throw new UsageError(`web 子命令不接受位置参数：${rest.join(' ')}`);
		}
		const root = parsed.flags.root ?? cwd;
		return { kind: 'web', root, port: parsed.flags.port, host: parsed.flags.host, open: parsed.flags.open, token: parsed.flags.token };
	}

	if (command === 'open' || command === 'serve') {
		const filePath = args[1];
		if (typeof filePath !== 'string' || filePath.startsWith('--')) {
			throw new UsageError(`${command} 需要一个文件或目录路径`);
		}
		const parsed = parseCommonFlags(args, 2, { port: 0, host: '127.0.0.1', open: false });
		const rest = args.slice(parsed.next);
		if (rest.length > 0) {
			throw new UsageError(`未知参数：${rest.join(' ')}`);
		}
		if (command === 'open') {
			return { kind: 'open', filePath, view: parsed.flags.view, web: false };
		}
		return { kind: 'serve', target: filePath, view: parsed.flags.view };
	}

	throw new UsageError(`未知子命令：${command}`);
}
