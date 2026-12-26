/**
 * 词表汇总。新增一个域时在这里加一行 import 与展开 —— 各域文件互不重叠，
 * 多人/多代理并行迁移文案时不会互相覆盖。
 */
import { EN as commonEn, ES as commonEs } from './common';
import { EN as subtreeHostEn, ES as subtreeHostEs } from './subtreeHost';
import { EN as subtreeEn, ES as subtreeEs } from './subtree';
import { EN as compareEn, ES as compareEs } from './compare';
import { EN as graph3dEn, ES as graph3dEs } from './graph3d';
import { EN as mediaEn, ES as mediaEs } from './media';
import { EN as resourcesEn, ES as resourcesEs } from './resources';
import { EN as binaryEn, ES as binaryEs } from './binary';

export const EN: Readonly<Record<string, string>> = {
	...commonEn,
	...subtreeHostEn,
	...subtreeEn,
	...compareEn,
	...graph3dEn,
	...mediaEn,
	...resourcesEn,
	...binaryEn,
};

export const ES: Readonly<Record<string, string>> = {
	...commonEs,
	...subtreeHostEs,
	...subtreeEs,
	...compareEs,
	...graph3dEs,
	...mediaEs,
	...resourcesEs,
	...binaryEs,
};
