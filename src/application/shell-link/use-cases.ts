import { parseShellLink, type LnkParseResult } from './model/lnk.js';

/**
 * Windows 快捷方式（.lnk，Shell Link Binary File Format）解析用例。
 *
 * 结构不合法时返回 `ok:false` 并给出中文原因，不抛异常。
 */
export class ParseShellLink {
	public execute(bytes: Uint8Array): LnkParseResult {
		return parseShellLink(bytes);
	}
}
