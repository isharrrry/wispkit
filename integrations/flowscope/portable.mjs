// Bounded, read-only snapshot for runtimes without a native DuckDB binding.
// DatasetService and PlotService still own request normalization and limits.
import { randomUUID } from 'node:crypto';
import { open } from 'node:fs/promises';
import { failValidation, VIRTUAL_ROW_COLUMN } from '../../submodules/flow-scope/src/application/shared/query.ts';
import { downsampleLineSeries, sampleScatterSeries } from '../../submodules/flow-scope/src/application/plot/algorithms.ts';

const MAX_BYTES = 4 * 1024 * 1024;
const tooLarge = () => failValidation('FlowScope 轻量模式限 4 MiB、50000 行、200 列、250000 个单元格，请用桌面完整版打开');

async function readText(path) {
	const file = await open(path, 'r');
	try {
		const { size } = await file.stat();
		if (size > MAX_BYTES) tooLarge();
		const bytes = Buffer.alloc(size + 1);
		let n = 0;
		while (n < bytes.length) {
			const { bytesRead } = await file.read(bytes, n, bytes.length - n, n);
			if (!bytesRead) break;
			n += bytesRead;
		}
		if (n !== size) failValidation('源文件已变化，请重新打开');
		if (bytes.subarray(0, size).includes(0)) failValidation('请使用 UTF-8 编码的 CSV / TSV');
		try { return { size, text: new TextDecoder('utf-8', { fatal: true }).decode(bytes.subarray(0, size)) }; }
		catch { failValidation('请使用 UTF-8 编码的 CSV / TSV'); }
	} finally { await file.close(); }
}

// Quoted delimiters, doubled quotes and embedded newlines are data. Reject
// malformed records rather than silently shifting a measurement to another field.
function parse(text, delimiter) {
	const rows = [];
	let row = [], pos = 0;
	while (pos < text.length || row.length) {
		const start = pos;
		let field;
		if (text[pos] === '"') {
			pos++;
			for (;;) {
				const end = text.indexOf('"', pos);
				if (end === -1) failValidation('CSV / TSV 引号未闭合');
				pos = end + 1;
				if (text[pos] !== '"') break;
				pos++;
			}
			field = text.slice(start + 1, pos - 1).replaceAll('""', '"');
		} else {
			while (pos < text.length && text[pos] !== delimiter && text[pos] !== '\r' && text[pos] !== '\n') pos++;
			field = text.slice(start, pos);
			if (field.includes('"')) failValidation('CSV / TSV 引号格式错误');
		}
		const separator = text[pos++];
		if (separator === '\r' && text[pos] === '\n') pos++;
		if (!row.length && (text[start] === '\r' || text[start] === '\n')) continue;
		if (row.length >= 200) tooLarge();
		row.push(field);
		if (separator === delimiter) continue;
		if (separator && separator !== '\r' && separator !== '\n') failValidation('CSV / TSV 引号后缺少分隔符');
		if (rows.length && row.length !== rows[0].length) failValidation(`第 ${rows.length + 1} 条记录列数不一致`);
		if (rows.length > 50000 || rows.length * row.length > 250000) tooLarge();
		rows.push(row);
		row = [];
	}
	if (!rows.length) failValidation('文件中没有表格内容');
	return rows;
}

const numeric = value => /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(value.trim()) && Number.isFinite(Number(value));
const dateLike = value => /^\d{4}-\d\d-\d\d(?:[T ]\d\d:\d\d.*)?$/.test(value) && Number.isFinite(Date.parse(value));
const epoch = value => Date.parse(value.length > 10 && !/(?:z|[+-]\d\d:?\d\d)$/i.test(value) ? value.replace(' ', 'T') + 'Z' : value);

function infer(rows) {
	const headerless = rows[0].some(numeric) && rows[0].every(v => !v || numeric(v) || dateLike(v));
	const names = headerless ? rows[0].map((_, i) => `column${i}`) : rows.shift();
	if (rows.length > 50000 || rows.length * names.length > 250000) tooLarge();
	const used = new Set([VIRTUAL_ROW_COLUMN]);
	return names.map((raw, i) => {
		const base = raw.trim() || `column${i}`;
		if (base.length > 256) failValidation('列名超过 256 个字符');
		let name = base;
		for (let suffix = 2; used.has(name); suffix++) name = `${base}_${suffix}`;
		used.add(name);
		const values = rows.map(row => row[i]).filter(v => v !== '');
		let kind = 'string';
		if (values.length && values.every(v => numeric(v) || /^nan$/i.test(v))) kind = 'number';
		else if (values.length && values.every(v => /^(true|false)$/i.test(v))) kind = 'boolean';
		else if (values.length && values.every(dateLike)) kind = 'datetime';
		for (const row of rows) {
			if (row[i] === '') row[i] = null;
			else if (kind === 'number') row[i] = Number(row[i]);
			else if (kind === 'boolean') row[i] = row[i].toLowerCase() === 'true';
		}
		return { name, kind, nullable: values.length !== rows.length };
	});
}

function compare(a, b) { return a === b ? 0 : a < b ? -1 : 1; }
function predicate({ column, op, value }, index, kinds) {
	const i = index.get(column);
	const date = kinds.get(column) === 'datetime';
	const target = date && typeof value === 'string' ? epoch(value) : value;
	const needle = String(value).toLowerCase();
	return (row, n) => {
		const cell = column === VIRTUAL_ROW_COLUMN ? n : row[i];
		if (op === 'is_null') return cell === null;
		if (op === 'not_null') return cell !== null;
		if (cell === null) return false;
		if (op === 'contains') return String(cell).toLowerCase().includes(needle);
		if (op === 'starts_with') return String(cell).toLowerCase().startsWith(needle);
		const v = date ? epoch(cell) : cell;
		switch (op) {
			case 'eq': return v === target;
			case 'neq': return v !== target;
			case 'lt': return v < target;
			case 'lte': return v <= target;
			case 'gt': return v > target;
			case 'gte': return v >= target;
			default: return false;
		}
	};
}

function summary(column, kind, cells) {
	const values = cells.filter(v => v !== null && !Number.isNaN(v));
	const count = values.length;
	const nanCount = cells.filter(Number.isNaN).length;
	const base = { column, kind, count, nanCount, nullCount: cells.length - count - nanCount };
	if (kind !== 'number') {
		const freq = new Map();
		for (const v of values) freq.set(String(v), (freq.get(String(v)) ?? 0) + 1);
		const topValues = [...freq].sort(([a, x], [b, y]) => y - x || compare(a, b)).slice(0, 5)
			.map(([value, count]) => ({ value, count }));
		return { ...base, distinct: freq.size, topValues };
	}
	values.sort((a, b) => a - b);
	const quantile = p => {
		if (!count) return null;
		const pos = (count - 1) * p, left = Math.floor(pos), fraction = pos - left;
		return values[left] * (1 - fraction) + values[Math.ceil(pos)] * fraction;
	};
	const mean = count ? values.reduce((sum, v) => sum + v / count, 0) : null;
	const stddev = count ? Math.sqrt(values.reduce((sum, v) => sum + (v - mean) ** 2 / count, 0)) : null;
	return { ...base, distinct: new Set(values).size, min: values[0] ?? null, max: values.at(-1) ?? null,
		mean, stddev, median: quantile(.5), p05: quantile(.05), p95: quantile(.95) };
}

function extent(values) {
	let min = Infinity, max = -Infinity;
	for (const value of values) { min = Math.min(value, min); max = Math.max(value, max); }
	return values.length ? [min, max] : [null, null];
}
function axis(values, bins) {
	const [min, max] = extent(values);
	const edges = values.length ? Array.from({ length: bins + 1 }, (_, i) => min * (1 - i / bins) + max * (i / bins)) : [];
	const bucket = v => {
		if (max === min) return 0;
		const ratio = Number.isFinite(max - min) ? (v - min) / (max - min) : (v / 2 - min / 2) / (max / 2 - min / 2);
		return Math.min(bins - 1, Math.floor(ratio * bins));
	};
	return { edges, bucket, min, max };
}

export async function createPortableRepository() {
	let dataset = null, rows = [], index, kinds;
	function select(id, { filters }) {
		if (!dataset || dataset.id !== id) failValidation('数据集不存在');
		const conditions = filters.map(f => predicate(f, index, kinds));
		const found = [];
		for (let n = 0; n < rows.length; n++) if (conditions.every(test => test(rows[n], n))) found.push(n);
		return found;
	}
	return {
		async importFile({ sourcePath, fileName, format }) {
			if (!['csv', 'tsv'].includes(format)) failValidation('FlowScope 轻量模式仅支持 CSV / TSV，请使用桌面完整版打开此格式');
			const { size, text } = await readText(sourcePath);
			const parsed = parse(text, format === 'csv' ? ',' : '\t');
			const columns = infer(parsed);
			index = new Map(columns.map(({ name }, i) => [name, i]));
			kinds = new Map(columns.map(({ name, kind }) => [name, kind]));
			rows = parsed;
			dataset = { id: randomUUID(), name: fileName, format, formatLabel: `${format.toUpperCase()} · 兼容模式`,
				sourceMode: 'external', indexStatus: 'disabled', createdAt: new Date().toISOString(), sizeBytes: size,
				tables: [{ name: 'data', columns, rowCount: rows.length }] };
			return dataset;
		},
		async get(id) { return dataset?.id === id ? dataset : null; },
		async list() { return dataset ? [dataset] : []; },
		async close() { dataset = null; rows = []; },
		async query(id, q) {
			const found = select(id, q);
			const { offset, limit, columns } = q;
			if (q.sort.length) found.sort((a, b) => {
				for (const { column, direction } of q.sort) {
					const i = index.get(column), x = rows[a][i], y = rows[b][i];
					if (x === y) continue;
					if (x === null || y === null) return x === null ? 1 : -1;
					const diff = kinds.get(column) === 'datetime' ? epoch(x) - epoch(y) : compare(x, y);
					if (diff) return direction === 'desc' ? -diff : diff;
				}
				return 0;
			});
			return { offset, limit, columns, total: found.length, table: q.table.name,
				rows: found.slice(offset, offset + limit).map(n => columns.map(c => rows[n][index.get(c)])) };
		},
		async stats(id, q) {
			const found = select(id, q);
			return q.columns.map(c => summary(c, kinds.get(c), found.map(n => rows[n][index.get(c)])));
		},
		async series(id, q) {
			const found = select(id, q);
			const x = n => {
				if (q.x === VIRTUAL_ROW_COLUMN) return n;
				const cell = rows[n][index.get(q.x)];
				return q.xKind === 'datetime' && cell !== null ? epoch(cell) : cell;
			};
			const y = n => rows[n][index.get(q.y)];
			const valid = n => Number.isFinite(x(n)) && Number.isFinite(y(n));
			const pairs = found.filter(valid);
			const [xMin, xMax] = extent(pairs.map(x)), [yMin, yMax] = extent(pairs.map(y));
			const viewX = q.xMin === null ? null : [q.xMin, q.xMax];
			const window = viewX ? found.filter(n => Number.isFinite(x(n)) && x(n) >= q.xMin && x(n) <= q.xMax) : found;
			const visible = window.some(valid) ? window.filter(n => Number.isFinite(x(n))) : [];
			if (q.kind === 'line') visible.sort((a, b) => x(a) - x(b));
			const sample = q.kind === 'line' ? downsampleLineSeries : sampleScatterSeries;
			const result = sample(visible.map(x), visible.map(n => Number.isFinite(y(n)) ? y(n) : null), q.points);
			return { ...result, xMin, xMax, yMin, yMax, viewX, table: q.table.name, kind: q.kind, xKind: q.xKind,
				xColumn: q.x, yColumn: q.y, totalRawCount: found.length, rawCount: window.length,
				returnedCount: result.x.length, resolution: !result.x.length ? 'empty' : result.sampled ? 'envelope' : 'raw' };
		},
		async histogram(id, q) {
			const cells = select(id, q).map(n => rows[n][index.get(q.column)]);
			const values = cells.filter(Number.isFinite);
			const { edges, bucket, min, max } = axis(values, q.bins);
			const bins = !values.length ? 0 : min === max ? 1 : q.bins;
			const counts = Array(bins).fill(0);
			for (const value of values) counts[bucket(value)]++;
			const nanCount = cells.filter(Number.isNaN).length;
			return { table: q.table.name, column: q.column, bins, counts, min, max, count: values.length,
				nanCount, nullCount: cells.length - values.length - nanCount,
				edges: bins && min === max ? [min - .5, max + .5] : edges };
		},
		async heatmap(id, q) {
			const { binsX, binsY } = q;
			const x = n => rows[n][index.get(q.x)], y = n => rows[n][index.get(q.y)];
			const pairs = select(id, q).filter(n => Number.isFinite(x(n)) && Number.isFinite(y(n)));
			const xs = axis(pairs.map(x), binsX), ys = axis(pairs.map(y), binsY);
			const counts = Array.from({ length: binsY }, () => Array(binsX).fill(0));
			let maxCount = 0;
			for (const n of pairs) maxCount = Math.max(maxCount, ++counts[ys.bucket(y(n))][xs.bucket(x(n))]);
			return { table: q.table.name, xColumn: q.x, yColumn: q.y, binsX, binsY, counts, maxCount,
				total: pairs.length, xEdges: xs.edges, yEdges: ys.edges };
		},
	};
}
