# 第三方数据与许可

本项目包含以下第三方内容。应用代码本身未选择开源许可证；下列内容保留各自许可与署名。

## 雅思词汇（`server/decks/ielts.json`）

- 来源：[hefengxian/ielts-vocabulary](https://github.com/hefengxian/ielts-vocabulary) 的 `vocabulary.txt`
- 许可：MIT License，Copyright (c) 2023 Frank
- 用途：转换为 `server/decks/ielts.json`（提取词条、词性、中文释义、例句；按单词去重、按字母排序）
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
