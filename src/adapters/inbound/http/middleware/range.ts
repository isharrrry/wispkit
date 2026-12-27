/** 单个 `bytes=a-b` 区间，`end` 为闭区间。 */
export interface ByteRange {
	readonly start: number;
	readonly end: number;
}

export type RangeParseResult = { kind: 'none' } | { kind: 'range'; range: ByteRange } | { kind: 'invalid' };

/** 解析 `Range: bytes=...`，只支持单区间；`size` 为资源总字节数。 */
export function parseRange(header: string | undefined, size: number): RangeParseResult {
	if (!header || size <= 0) {
		return { kind: 'none' };
	}
	const match = /^bytes=(\d*)-(\d*)$/.exec(header.trim());
	if (!match) {
		return { kind: 'invalid' };
	}
	const [, startText = '', endText = ''] = match;
	if (startText === '' && endText === '') {
		return { kind: 'invalid' };
	}
	if (startText === '') {
		// 后缀区间：最后 N 字节
		const suffix = Number(endText);
		if (!Number.isFinite(suffix) || suffix <= 0) {
			return { kind: 'invalid' };
		}
		const start = Math.max(0, size - suffix);
		return { kind: 'range', range: { start, end: size - 1 } };
	}
	const start = Number(startText);
	if (!Number.isFinite(start) || start < 0 || start >= size) {
		return { kind: 'invalid' };
	}
	let end = endText === '' ? size - 1 : Number(endText);
	if (!Number.isFinite(end) || end < start) {
		return { kind: 'invalid' };
	}
	if (end >= size) {
		end = size - 1;
	}
	return { kind: 'range', range: { start, end } };
}
