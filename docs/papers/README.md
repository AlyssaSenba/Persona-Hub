# 论文对照本索引（arXiv HTML 原文 → 中英对照）

> 本目录是 **人工转写**的中英对照论文库：每篇论文都由作者对照 arXiv 官方 HTML 版逐段转写，**引用块是英文原文，紧随其后的段落是中文译文**，公式、表格数值、超参数、提示词模板均按原文保留（提示词保留英文以便直接复用）。
>
> 目的不是"翻译一遍"，而是让读者能**同时**看到原文措辞与中文理解，便于核对、引用与复现。

## 收录清单

| # | 文件 | 论文 | arXiv | 主题 | 完整度 |
|---|---|---|---|---|---|
| 01 | [01-training-free-grpo.zh-en.md](01-training-free-grpo.zh-en.md) | Training-Free Group Relative Policy Optimization | [2510.08191](https://arxiv.org/abs/2510.08191) | 免训练 GRPO（主线） | 全文：正文 + 附录 A/B/C + 参考文献 |
| 02 | [02-prime.zh-en.md](02-prime.zh-en.md) | PRIME: Training Free Proactive Reasoning via Iterative Memory Evolution for User-Centric Agent | [2604.07645](https://arxiv.org/abs/2604.07645) | 记忆演化的免训练框架（主线） | 全文：正文 + 附录 A–D + 参考文献 |
| 03 | [03-a-mem.zh-en.md](03-a-mem.zh-en.md) | A-Mem: Agentic Memory for LLM Agents | [2502.12110](https://arxiv.org/abs/2502.12110) | 智能体式记忆（卡片盒） | 正文 + 表 1/2/5 + 附录 B.2/B.4/C |
| 04 | [04-g-memory.zh-en.md](04-g-memory.zh-en.md) | G-Memory: Tracing Hierarchical Memory for Multi-Agent Systems | [2506.07398](https://arxiv.org/abs/2506.07398) | 多智能体分层图记忆 | 正文 + 表 1/2 + 附录要点 |
| 05 | [05-openrlhf.zh-en.md](05-openrlhf.zh-en.md) | OpenRLHF: An Easy-to-use, Scalable and High-performance RLHF Framework | [2405.11143](https://arxiv.org/abs/2405.11143) | RLHF 工程框架（训练侧地基） | 正文 + 附录 A/B/C + 附录 D 要点 |
| 06 | [06-comparison.md](06-comparison.md) | 横向对比与落地建议（编者撰写） | — | 五篇的关系与取舍 | — |

> 关于 "G-Mem"：arXiv 上没有标题恰为 *G-Mem* 的论文。本目录按 **G-Memory**（2506.07398）处理；另一候选 **G-MemLLM**（[2602.00015](https://arxiv.org/abs/2602.00015)，门控潜在记忆库，属模型结构类工作）未收录，如需可另文补写。

## PDF 版（带原论文插图）

`pdf/` 下是由本目录 Markdown 排版的 A4 打印版，**已插入 arXiv HTML 版的原论文插图**（架构图、流程图、结果曲线、案例图），并带页脚页码与 PDF 书签目录：

| 文件 | 页数 | 插图 |
|---|---|---|
| [00-index-and-comparison.pdf](pdf/00-index-and-comparison.pdf) | 6 | —（索引 + 横向对比） |
| [01-training-free-grpo.pdf](pdf/01-training-free-grpo.pdf) | 34 | Figure 1–3（AIME/Escalation 曲线、GRPO 对比、单步学习示例） |
| [02-prime.pdf](pdf/02-prime.pdf) | 28 | Figure 1（三区 + 三阶段记忆库，6 个 SVG 面板按原版 3×2 排列） |
| [03-a-mem.pdf](pdf/03-a-mem.pdf) | 21 | Figure 1(a)(b)（传统记忆 vs 智能体式记忆）、Figure 2（A-Mem 架构） |
| [04-g-memory.pdf](pdf/04-g-memory.pdf) | 21 | Figure 1、2、3、4、5、7（token 成本、总览、成本分析、敏感度、案例、附录成本） |
| [05-openrlhf.pdf](pdf/05-openrlhf.pdf) | 13 | Figure 1（Ray 架构）、Figure 3（PPO 工作流） |

> 少数图（如 A-Mem 的 Fig. 3/4 T-SNE 图、OpenRLHF 的 Fig. 2/4）在 arXiv HTML 版中**没有随文提供图片文件**，PDF 里对应位置保留了图注并加了一行说明，未做臆造。
> 原图版权归各论文作者所有，此处仅作阅读辅助；正式引用请使用 arXiv 原文。

## 转写方法（可复核）

1. **取原文**：从 arXiv 官方 HTML 版（`https://arxiv.org/html/<id>v1`）抓取，而不是 PDF——HTML 版的公式带 `alttext`，能完整还原 LaTeX。
2. **保结构**：章节编号、公式编号、表号、图号与原文一一对应；PDF 版把 arXiv HTML 版里的原图插到对应图注之后，Markdown 版则以 `［图 N］` + 图注标记位置。
3. **数值不近似**：表内数字、超参数、货币成本、token 数一律照抄；原文自相矛盾处（例如 TF-GRPO 正文把"表 1"写成"Table 3"）在译文中以"（按：…）"标注，不做静默修正。
4. **提示词不译**：附录中的 prompt 保留英文原文（可直接复制使用），另附中文说明其目的与关键约束。
5. **不补造**：HTML 抽取中缺失的单元格（如 A-Mem 表 1 的 Qwen2.5-1.5b/ReadAgent 某一列）以"—"标出，不用 PDF 之外的推测填充。

## 术语对照（跨篇统一）

| English | 中文 | 首次出现 |
|---|---|---|
| training-free / gradient-free | 免训练 / 无梯度 | 01, 02 |
| token prior | token 先验 | 01 |
| semantic advantage | 语义优势 | 01 |
| rollout | 轨迹采样（多路采样） | 01, 02 |
| group size $G$ | 组大小 | 01, 02 |
| experiential knowledge $\mathcal{E}$ / memory library $\mathcal{M}$ | 经验知识 / 记忆库 | 01, 02 |
| memory evolution | 记忆演化 | 02, 03 |
| insight / query / interaction graph | 洞见图 / 查询图 / 交互图 | 04 |
| Zettelkasten | 卡片盒笔记法 | 03 |
| credit assignment | 信用分配 | 02, 05 |
| rejection sampling | 拒绝采样 | 05 |
| ZeRO / Ray / vLLM | （保留原名） | 05 |

## 引用方式

引用时**以 arXiv 原文为准**。本目录只作阅读辅助；如发现转写与原文冲突，请以原文为准并（可选）在此修正。

```bibtex
@article{cai2025trainingfreegrpo,
  title   = {Training-Free Group Relative Policy Optimization},
  author  = {Cai, Yuzheng and Cai, Siqi and Shi, Yuchen and Xu, Zihan and others},
  journal = {arXiv preprint arXiv:2510.08191},
  year    = {2025}
}

@article{wang2026prime,
  title   = {PRIME: Training Free Proactive Reasoning via Iterative Memory Evolution for User-Centric Agent},
  author  = {Wang, Prince Zizhuang and Jiang, Shuli},
  journal = {arXiv preprint arXiv:2604.07645},
  year    = {2026}
}
```
