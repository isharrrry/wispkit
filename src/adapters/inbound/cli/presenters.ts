import type { CliCommand } from './args.js';

export const WISPKIT_VERSION = '0.2.20';

export const HELP_TEXT = `Wispkit 独立本地浏览工具

用法:
  wispkit open <文件> [--view <视图>]   启动本地服务并用浏览器打开该文件
  wispkit web [--root <目录>] [--port <端口>] [--host <主机>] [--open] [--token <token>]
                                        启动本地 Web 服务浏览目录
  wispkit serve <文件|目录> [--view <视图>]
                                        open 的别名：打开独立 shell
  wispkit --help | -h                  显示帮助
  wispkit --version | -V               显示版本

选项:
  --view   视图种类：markdown|mermaid|image|video|html|xaml|readonly|binary|graph3d|subtree|compare|storage|treemd|drawcode|flowscope|convert
  --root   允许浏览的根目录（web 子命令；默认当前目录）
  --port   监听端口（默认 0 = 随机）
  --host   绑定主机（仅 127.0.0.1 / localhost / [::1]）
  --open   启动后自动用默认浏览器打开
  --token  会话 token（默认随机生成）

退出码: 0 成功 · 2 参数错误 · 3 配置错误 · 4 启动失败 · 130 被中断`;

export function renderHelp(): string {
	return HELP_TEXT;
}

export function renderVersion(): string {
	return `wispkit ${WISPKIT_VERSION}`;
}

/** 把解析结果映射成退出码与要打印的文本。 */
export function present(command: CliCommand): { exitCode: number; text: string } {
	switch (command.kind) {
		case 'help':
			return { exitCode: 0, text: renderHelp() };
		case 'version':
			return { exitCode: 0, text: renderVersion() };
		default:
			return { exitCode: 0, text: '' };
	}
}
