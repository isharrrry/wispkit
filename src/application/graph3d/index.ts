/**
 * 3D 图业务包唯一出口。
 *
 * 除了用例、DTO、错误、端口之外，这里还把浏览器 webview 与 ui 层要复用的
 * 纯算法 / 核心类型作为**受控公开出口**（`export *` 自 `model/`）：它们是纯函数 /
 * 纯数据，不依赖 Node / vscode，esbuild 只打包被用到的符号。这是为浏览器共享的
 * 破例（EX-02），不代表允许其它业务包深导入本包 model 内部文件。
 */
export { Graph3dError } from './errors.js';
export type { LoadGraphElementsRequest } from './dto.js';
export type { NodeImageReader } from './node-image-reader.js';
export { AttachNodeImages, LoadGraphElements, attachNodeImages } from './use-cases.js';

export * from './model/types.js';
export * from './model/ascii.js';
export * from './model/mermaid.js';
export * from './model/markdown-elements.js';
export * from './model/mermaid-file.js';
export * from './model/merge.js';
export * from './model/layout.js';
export * from './model/text-layout.js';
export * from './model/selection.js';
export * from './model/sources.js';
export * from './model/node-image.js';
