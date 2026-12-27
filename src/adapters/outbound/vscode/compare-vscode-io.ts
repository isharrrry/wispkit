import * as vscode from 'vscode';

/**
 * compare 面板在 VS Code 里执行命令 / 打开 diff / 写剪贴板的窄端口实现。
 * 与文件系统（`compare-file-system.ts`）拆开：文件系统走 `workspace.fs`，这里走
 * `commands` / `env.clipboard`。独立成类以便 compare 域组合根显式 new 与注入。
 */
export class VscodeCompareIo {
	/** 左右两个文件的 diff 呈现（`vscode.diff`）。 */
	public async diff(left: string, right: string, title: string): Promise<void> {
		await vscode.commands.executeCommand(
			'vscode.diff',
			vscode.Uri.file(left),
			vscode.Uri.file(right),
			title,
		);
	}

	public async executeCommand(command: string, ...args: unknown[]): Promise<void> {
		await vscode.commands.executeCommand(command, ...args);
	}

	public async getCommands(): Promise<readonly string[]> {
		return vscode.commands.getCommands(true);
	}

	public async writeClipboardText(text: string): Promise<void> {
		await vscode.env.clipboard.writeText(text);
	}
}
