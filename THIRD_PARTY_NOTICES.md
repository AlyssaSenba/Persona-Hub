# 第三方数据与许可

本项目包含以下第三方内容。应用代码本身未选择开源许可证；下列内容保留各自许可与署名。

## CodeMirror（写作编辑器）

- 用途：写作模块的 Markdown/纯文本编辑器（`@codemirror/state`、`@codemirror/view`、`@codemirror/commands`）
- 许可：MIT License，Copyright (c) by Marijn Haverbeke and others
- 说明：作为 npm 依赖引入，前端 bundle 内含其代码；完整许可见 `node_modules/@codemirror/*/LICENSE`。

## 雅思词汇（`server/decks/ielts.json`）

- 来源：[hefengxian/ielts-vocabulary](https://github.com/hefengxian/ielts-vocabulary) 的 `vocabulary.txt`
- 许可：MIT License，Copyright (c) 2023 Frank
- 用途：转换为 `server/decks/ielts.json`（提取词条、词性、中文释义、例句、11 个主题分类；按单词去重、按字母排序）
- 修改说明：仅做格式转换、去重、排序和字段裁剪；未改动词义内容；**不包含**原项目的音频、图片和页面代码
- 规模：1,625 个词条、11 个主题分类（自然地理、植物研究、动物保护、太空探索、学校教育、科技发明、文化历史、语言演化、时尚潮流、娱乐运动、物品材料）

### MIT License（原文）

```text
MIT License

Copyright (c) 2023 Frank

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

## 英语音标（`server/decks/ielts-phonetics.json`）

- 来源：[open-dict-data/ipa-dict](https://github.com/open-dict-data/ipa-dict) 的 `data/en_US.txt`
- 许可：MIT License，Copyright (c) 2016 dohliam
- 用途：用 `scripts/build-ielts-phonetics.mjs` 给雅思词表匹配音标，只取每个词的第一个读音
- 修改说明：只保留与 `ielts.json` 词条同名的条目，字段裁剪为 `单词 → /音标/`；词典里的多读音、词性标注没有保留
- 说明：音标是美式（en_US）；没有匹配到的 40 个词（含原词表的拼写变体）保持空字符串，UI 只在有音标时显示

### MIT License（原文）

```text
The MIT License (MIT)

Copyright (c) 2016 dohliam

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

## 日语词库、汉字与语法（`server/decks/ja-n5.json`、`src/shared/ja-kanji-n5.json`、`src/shared/ja-grammar-n5n3.json`）

- 用途：日语 N5 **674 词**（词形、假名、罗马音、英文释义、词性、例句、振假名、主题标签）、**84 个 N5 汉字**（音读/训读、英文释义、例词、画数/部首）、**280 个 N5–N3 语法点**（接续、英中释义、振假名例句）；用于日语词汇、汉字、语法、阅读和主题筛选页。
- 数据不是 JLPT 官方内容：JLPT 2010 年后不公布官方词表/语法表，N5–N3 分级来自 OpenJLPT 等社区整理，只能当近似参考。

### OpenJLPT

- 来源：[evanclan/OpenJLPT](https://github.com/evanclan/OpenJLPT)
- 许可：**CC BY-SA 4.0**（[许可说明](https://creativecommons.org/licenses/by-sa/4.0/)）；数据与项目代码同许可，版权归 OpenJLPT 贡献者
- 用途：N5 词条（词形/读音/罗马音/英文释义/词性/例句/振假名）、84 个 N5 汉字、280 个 N5–N3 语法点
- 修改说明：只抽取 N5 词条与 N5–N3 语法；并入日中词库的中文释义；按 Kanjium 词频排序后去掉频次字段；补中文释义、例句中文和主题标签；中文内容见下方“AI 初译”。未改写日文原句
- 同许可要求：本仓库中由 OpenJLPT 数据衍生的 `server/decks/ja-n5.json`、`src/shared/ja-kanji-n5.json`、`src/shared/ja-grammar-n5n3.json` 继续按 **CC BY-SA 4.0** 提供；应用的其他代码未选择开源许可证，不在该许可范围内

### Tatoeba

- 来源：[Tatoeba](https://tatoeba.org/)（经 OpenJLPT 引入日文例句）
- 许可：**CC BY 2.0 FR**（部分句子为 CC0；[许可说明](https://creativecommons.org/licenses/by/2.0/fr/)）
- 用途：日语例句的日文原文
- 修改说明：例句中文不是 Tatoeba 官方译文，而是本项目用 DeepSeek 生成的 AI 初译（标注“待校对”）；日文原句未改动

### Japanese-Chinese-thesaurus

- 来源：[lxl66566/Japanese-Chinese-thesaurus](https://github.com/lxl66566/Japanese-Chinese-thesaurus)
- 许可：**Unlicense（公有领域）**（[许可说明](https://unlicense.org/)）
- 用途：中文词义（674 词中 577 条原生覆盖）与部分语法中文解释
- 修改说明：清理词性/读音标记、截断过长释义、与 AI 补译合并；未改动词义内容

### Kanjium

- 来源：[mifunetoshiro/kanjium](https://github.com/mifunetoshiro/kanjium) 的 `data/source_files/raw/wikipedia_freq.txt`
- 许可：**CC BY-SA 4.0**
- 用途：只用维基百科词频给 N5 词条排序；频次数值不随应用分发，导出/安装包里没有该文件

### JMdict

- 来源：[JMdict](https://www.edrdg.org/jmdict/j_jmdict.html)（Electronic Dictionary Research and Development Group）
- 许可：**CC BY-SA 4.0**
- 用途：OpenJLPT 词条中的英文释义/词性包含源自 JMdict 的内容；本项目没有直接下载或再分发 JMdict 原文件
- 说明：JMdict 由 EDRDG 维护，使用其内容需保留 EDRDG 与贡献者的署名；如再分发日语词条，请同时保留 OpenJLPT 与 JMdict 的许可说明

### AI 初译（DeepSeek）

- 生成方式：`scripts/fill-ja-content.mts` 在**构建时**调用 DeepSeek `deepseek-flash`，运行时不调用模型
- 范围：97 条缺中文的词义、664 条例句中文、218 条语法中文解释、674 个主题标签
- 标注：数据文件与 UI 都标注“AI 初译，待校对”；2026-11-26 已人工抽查 40 个词条与 40 个语法点并修正明显错误，**仍不是全量人工审校**
- 许可：这些中文译文由本项目生成，不额外声明第三方许可；引用时请保留“AI 初译，待校对”的说明

## Academic Phrasebank 精选句式（`server/decks/phrasebank.ts`）

- 来源：[University of Manchester Academic Phrasebank](https://www.phrasebank.manchester.ac.uk/)
- 版权：Academic Phrasebank is the Intellectual Property of the University of Manchester；Copyright © 2023 The University of Manchester
- 用途：精选 52 条通用学术句式，按 6 个论文部分与 8 个通用写作功能整理成词表
- 修改说明：只保留通用句式框架，补中文写作情境和自写英文例句；未复制官网版式、图片或完整分类，例句不是官网原句
- 说明：本项目仅作个人学习用途；如再分发或商用，请先向 University of Manchester 确认授权

## 雅思写作讲义（用户提供，仅本机）

- 来源：用户自己的雅思 Task 2 课程讲义（`Writing handouts-p主题观点-2.docx`、`2.大作文话题词.docx`、`3.大作文基础词汇.docx`）
- 用途：解析成 `data/ielts-writing/corpus.json`，只在「外语 → 雅思 → 写作 → 素材」里供本人学习
- 边界：**不随仓库、安装包或便携包分发**；`data/` 已被 `.gitignore` 忽略，构建脚本不复制该目录；原始讲义与解析结果只在用户本机
- 版权：归讲义作者/课程方；本项目不声明任何再分发许可
