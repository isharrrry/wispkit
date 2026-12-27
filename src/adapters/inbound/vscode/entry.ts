import type * as vscode from 'vscode';
import { activateVscode, deactivateVscode } from '../../../composition/vscode.js';

/**
 * VS Code 扩展入口（EX-01 多宿主薄入口）：只做类型导入与组合根委托，
 * 不 import `vscode` 运行时值、不承载任何装配或业务判断。
 */
export function activate(context: vscode.ExtensionContext): void {
	activateVscode(context);
}

export function deactivate(): void {
	deactivateVscode();
}
