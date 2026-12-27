import { VscodeSubtreeFileSystem } from './subtree-file-system.js';
import type { SubtreeFileSystem } from '../../../application/subtree/index.js';

/**
 * compare 面板的 `workspace.fs` 端口实现：与子树浏览共用同一套 VS Code 文件系统
 * （远程 / 虚拟工作区同样可用）。独立成类只为让 compare 域的组合根有明确的新适配器。
 */
export class VscodeCompareFileSystem extends VscodeSubtreeFileSystem implements SubtreeFileSystem {}
