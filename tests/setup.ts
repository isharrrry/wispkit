import { setLocale } from '../src/application/shared/i18n/index.js';

/**
 * 测试基线语言固定为简体中文。
 *
 * 既有断言写的是界面文案原文（`'剪贴板'`、`'已重命名为 x'`…），而简体中文的词表是空的、
 * key 即原文，所以把基线放在中文上，断言才能继续表达"用户看到的是什么"。
 * 专门验证多语言的用例（`i18n.test.ts`、`explorerCommandsLabels.test.ts` 里的 `groupCommands(…, 'en')`）
 * 自己显式切语言，不受这里影响。
 */
setLocale('zh-cn');
