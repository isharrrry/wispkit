import { parseExecutable, type PeParseResult } from './model/pe.js';

/**
 * PE/COFF（.exe / .dll）头部解析用例。
 *
 * 只读头部、节表与资源目录里的版本信息；任何越界或结构异常都收敛成 `ok:false`，
 * 绝不向调用方抛异常。
 */
export class ParseExecutable {
	public execute(bytes: Uint8Array): PeParseResult {
		return parseExecutable(bytes);
	}
}
