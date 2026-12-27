import { NodeSystemOpener } from './shell-link-open.js';

/**
 * 用操作系统的关联程序打开一个**绝对路径**：目录 → 文件管理器，文件 → 默认程序。
 *
 * 为什么不用 `vscode.env.openExternal`：它收的是 URI，Windows 上对
 * `file:///d%3A/...` 这种目录 URI 走 ShellExecute 时会报「系统找不到指定的文件 (0x2)」
 * —— 实测就出现在「在系统资源管理器中打开」上，路径明明是存在的。
 * `Start-Process` 是 ShellExecute 的薄封装，直接吃路径，没有 URI 编码这一层，
 * 行为和资源管理器里双击一致。
 *
 * 失败会抛出（spawn 都没起来、命令不存在），由调用方包成可见的错误；
 * 目标程序自己退出不算失败。
 */
const opener = new NodeSystemOpener(process.platform);

export async function openPathWithSystem(targetPath: string): Promise<void> {
	await opener.openWithSystem(targetPath);
}
