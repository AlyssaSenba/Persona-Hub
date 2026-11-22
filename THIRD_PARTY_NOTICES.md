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

## Academic Phrasebank 精选句式（`server/decks/phrasebank.ts`）

- 来源：[University of Manchester Academic Phrasebank](https://www.phrasebank.manchester.ac.uk/)
- 版权：Academic Phrasebank is the Intellectual Property of the University of Manchester；Copyright © 2023 The University of Manchester
- 用途：精选 52 条通用学术句式，按 6 个论文部分与 8 个通用写作功能整理成词表
- 修改说明：只保留通用句式框架，补中文写作情境和自写英文例句；未复制官网版式、图片或完整分类，例句不是官网原句
- 说明：本项目仅作个人学习用途；如再分发或商用，请先向 University of Manchester 确认授权
