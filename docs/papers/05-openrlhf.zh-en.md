# OpenRLHF 全文（中英对照）

> **OpenRLHF: An Easy-to-use, Scalable and High-performance RLHF Framework**
> Jian Hu†、Xibin Wu‡、Weixun Wang§、Xianyu†、Dehao Zhang、Yu Cao¶
> † OpenLLMAI Team、‡ ByteDance、§ Netease Fuxi AI Lab、¶ Alibaba Group
> arXiv:2405.11143v1｜HTML 版：https://arxiv.org/html/2405.11143v1
> 代码：https://github.com/OpenLLMAI/OpenRLHF
> 关键词：Reinforcement Learning from Human Feedback (RLHF)、Open-Source、Ray、DeepSpeed、vLLM、Alignment
>
> 本文是作者对照 arXiv HTML 版逐段转写的中英对照本：**引用块（`>`）为英文原文，紧随其后的常规段落为中文译文**。表格数值与命令保持原文；原文插图未内嵌，图注照译并标注 `［图 N］`。附录 D 的完整启动脚本较长（SFT / RM / PPO / DPO / KTO / RS / c-SFT 七类），此处只保留结构与关键参数，逐行脚本请查 arXiv 原文。
>
> 说明：用户所提 "openRLH" 在本目录中按 **OpenRLHF** 处理（arXiv 2405.11143）。

---

## 编者按（不属于论文原文）

放到本目录的语境里看，OpenRLHF 是"**训练侧**的地基"，而 Training-Free GRPO / PRIME 是"**不训练**的替代路线"。理解它的工程约束，才能理解为什么"免训练"路线有存在价值。

论文的第一句话就点出了痛点：PPO 一次要同时容纳**四个模型**——actor（策略）、critic（价值）、reward（奖励模型）、reference（参考策略）。70B 规模下，四个模型挤在同一批 GPU 上（DSChat / TRL 的做法）会因显存不足而严重低效。OpenRLHF 的解法是把调度重做：

| 问题 | 传统做法 | OpenRLHF 做法 |
|---|---|---|
| 四模型共置 | ZeRO 把四模型切分在同一批 GPU | **Ray** 把四个模型分散到不同节点，可自由合并/卸载 |
| 生成慢 | Hybrid Engine 生成 | **vLLM** 张量并行 + continuous batching + PagedAttention |
| 训练框架与生态割裂 | Megatron（不兼容 HuggingFace） | **DeepSpeed ZeRO-3** + HuggingFace 模型即插即用 |
| 权重同步 | — | ZeRO 引擎经 **NCCL** 同步到 vLLM 引擎 |

论文的核心数据是 Table 2：70B 模型上 1024 条 prompt 跑 1 个 PPO epoch，优化版 DSChat 需 10407 秒，OpenRLHF 需 4488.53 秒，**2.3 倍加速**；7B 上 1.82 倍，13B 上 2.5 倍。

对"AI伙伴"这类个人项目的意义：这套东西的价值在于**降低对齐门槛**——你不需要自己搭分布式训练，就能在 4×RTX4090 上跑 7B 的 PPO（Table 1 里明确列为特性）。但反向的启示同样明显：即便是工程优化到极致的框架，RLHF 仍然是"多 GPU + 长时训练"的重活。这正是 Training-Free GRPO 与 PRIME 试图绕开的部分。

---

## Abstract / 摘要

> As large language models (LLMs) continue to grow by scaling laws, reinforcement learning from human feedback (RLHF) has gained significant attention due to its outstanding performance. However, unlike pretraining or fine-tuning a single model, scaling reinforcement learning from human feedback (RLHF) for training large language models poses coordination challenges across four models. We present OpenRLHF, an open-source framework enabling efficient RLHF scaling.

随着 LLM 依缩放定律不断增长，基于人类反馈的强化学习（RLHF）因其出色表现而广受关注。然而，与预训练或微调**单个**模型不同，把 RLHF 扩展到训练大语言模型会带来**四个模型之间**的协同挑战。我们提出 **OpenRLHF**：一个能高效扩展 RLHF 的开源框架。

> Unlike existing RLHF frameworks that co-locate four models on the same GPUs, OpenRLHF re-designs scheduling for the models beyond 70B parameters using Ray, vLLM, and DeepSpeed, leveraging improved resource utilization and diverse training approaches. Integrating seamlessly with Hugging Face, OpenRLHF provides an out-of-the-box solution with optimized algorithms and launch scripts, which ensures user-friendliness. OpenRLHF implements RLHF, DPO, rejection sampling, and other alignment techniques.

与把四个模型共置于同一批 GPU 上的现有 RLHF 框架不同，OpenRLHF 使用 **Ray、vLLM 与 DeepSpeed** 重新设计了 700 亿参数以上模型的调度，从而提升资源利用率并支持多样的训练方式。它与 Hugging Face 无缝集成，提供带优化算法与启动脚本的开箱即用方案，保证易用性。OpenRLHF 实现了 RLHF、DPO、拒绝采样（rejection sampling）等对齐技术。

> Empowering state-of-the-art LLM development, OpenRLHF's code is available at https://github.com/OpenLLMAI/OpenRLHF.

OpenRLHF 为前沿 LLM 开发提供支撑，代码见 https://github.com/OpenLLMAI/OpenRLHF。

---

## 1 Introduction / 引言

> Although large language models (LLM) have shown remarkable performance improvements following scaling laws, a critical challenge that intensifies with is aligning these models with human values and intentions. Reinforcement Learning from Human Feedback (RLHF) has emerged as a powerful technique to address this longstanding challenge. However, as models grow larger, RLHF typically requires maintaining multiple models and a more complex learning pipeline, leading to increased demands for memory and computational resources. To illustrate, Proximal Policy Optimization (PPO), a commonly used algorithm in RLHF, requires maintaining four models during training. As a result, as language models increase in size beyond 70 billion parameters, the computational resources and scheduling complexity required for training and coordinating these multiple models grow significantly, posing new demands and challenges for current framework designs.

尽管 LLM 依缩放定律表现出显著的性能提升，一个随之加剧的关键挑战是：把这些模型对齐到人类的价值观与意图。基于人类反馈的强化学习（RLHF）已成为应对这一长期挑战的强有力技术。然而随着模型变大，RLHF 通常需要维护多个模型、学习流水线也更复杂，导致显存与算力需求上升。举例来说，PPO 这一 RLHF 常用算法在训练期间需要维护**四个模型**。于是当语言模型规模超过 700 亿参数时，训练与协调这些多模型所需的算力与调度复杂度显著增长，对当前框架设计提出了新要求与新挑战。

> Existing open-source RLHF frameworks such as Transformer Reinforcement Learning (TRL), ColossalChat (CAIChat), and DeepSpeed-Chat (DSChat) rely on parallelization approaches like Zero Redundancy Optimizer (ZeRO) to co-locate the four models involved in RLHF training on the same GPU. However, as models continue to grow past 70 billion parameters, this scheduling approach becomes increasingly inefficient with limited GPU memory.

现有开源 RLHF 框架（如 TRL、ColossalChat (CAIChat)、DeepSpeed-Chat (DSChat)）依赖 ZeRO 这类并行化方案，把 RLHF 训练涉及的四个模型**共置**在同一批 GPU 上。然而当模型继续增长到 700 亿参数以上，这种调度方式在有限的 GPU 显存下变得越来越低效。

> To address the limitations of co-location, some frameworks like TRL compromise on memory usage by merging the actor and critic models or employing techniques like Low-Rank Adaptation (LoRA). However, these can reduce model performance, and the merged actor-critic architecture is incompatible with the recommended practice of initializing the critic model's weights using those of the reward model. An alternative solution for large models is to leverage tensor parallelism and pipeline parallelism techniques from NVIDIA Megatron. However, Megatron is not compatible with the popular Hugging Face library, and adapting new models requires extensive source code modifications, hindering usability.

为应对共置的局限，TRL 等框架在显存使用上做妥协：合并 actor 与 critic 模型，或采用 LoRA 之类技术。但这些做法可能降低模型性能，而且合并后的 actor-critic 架构与"用奖励模型权重初始化 critic 权重"这一推荐实践不兼容。大模型的另一条替代方案是利用 NVIDIA Megatron 的张量并行与流水并行的技术。然而 Megatron 与广受欢迎的 Hugging Face 库不兼容，适配新模型需要大量改源码，损害易用性。

> To enable easy RLHF training at scale, OpenRLHF redesigns model scheduling using Ray, vLLM, and DeepSpeed, enabling training of models beyond 70 billion parameters. OpenRLHF seamlessly integrates with Hugging Face Transformers and supports popular technologies such as Mixture of Experts (MoE), Jamba and QLoRA. Furthermore, OpenRLHF implements multiple alignment algorithms, including Direct Preference Optimization (DPO), Kahneman-Tversky optimization (KTO), conditional SFT, and rejection sampling, providing an accessible full-scale RLHF training framework. Table 1 compares popular RLHF frameworks.

为让大规模 RLHF 训练变得容易，OpenRLHF 用 Ray、vLLM、DeepSpeed 重新设计了模型调度，从而能训练 700 亿参数以上的模型。OpenRLHF 与 Hugging Face Transformers 无缝集成，并支持 MoE、Jamba、QLoRA 等流行技术。此外它实现了多种对齐算法，包括 DPO、KTO、条件 SFT（conditional SFT）与拒绝采样，提供了一个易上手的全规模 RLHF 训练框架。表 1 比较了流行的 RLHF 框架。

> **Table 1: RLHF frameworks comparison.** OpenRLHF supports multi-reward models using Ray, and accelerates popular HuggingFace models using vLLM. The compatibility with the Hugging Face library ensures the framework's user-friendliness. *Limited*: DSChat's HybridEngine only support a limited range of model architectures. In contrast, OpenRLHF supports all mainstream architectures including MoE using DeepSpeed and vLLM.

**表 1：RLHF 框架比较。** OpenRLHF 通过 Ray 支持多奖励模型，通过 vLLM 加速流行的 HuggingFace 模型；与 Hugging Face 库的兼容性保证了易用性。*Limited*：DSChat 的 HybridEngine 只支持有限的模型架构；相反，OpenRLHF 通过 DeepSpeed 与 vLLM 支持包括 MoE 在内的所有主流架构。

| Features | OpenRLHF | DSChat | CAIChat | TRL |
|---|---|---|---|---|
| **Full Fine-tuning / 全量微调** | | | | |
| Model Size: 70B PPO | ✓ | Limited | ✗ | ✗ |
| 7B PPO with 4 RTX4090 | ✓ | ✗ | ✗ | ✗ |
| 34B DPO with 8 A100 | ✓ | ✗ | ✗ | ✗ |
| **Ease of Use / 易用性** | | | | |
| Compatible with HuggingFace | ✓ | ✓ | ✓ | ✓ |
| **Training Techniques / 训练技术** | | | | |
| QLoRA | ✓ | ✗ | ✗ | ✓ |
| MoE in PPO | ✓ | ✗ | ✗ | ✗ |
| Jamba in DPO | ✓ | ✗ | ✗ | ✓ |
| Unmerged Actor-Critic | ✓ | ✓ | ✓ | ✗ |
| Inference Engine in PPO | ✓ | ✓ | ✗ | ✗ |
| **Alignment Algorithms / 对齐算法** | | | | |
| PPO Implementation Tricks | ✓ | ✗ | ✗ | ✓ |
| Multiple Reward Models | ✓ | ✗ | ✗ | ✗ |
| DPO | ✓ | ✗ | ✓ | ✓ |
| KTO | ✓ | ✗ | ✗ | ✓ |
| Rejection Sampling | ✓ | ✗ | ✗ | ✓ |
| Conditional SFT | ✓ | ✗ | ✗ | ✗ |

---

## 2 Design of OpenRLHF / OpenRLHF 的设计

> ［图 1］OpenRLHF 的 Ray 架构。RLHF 中的四个模型由 Ray 分布到不同 GPU 上，也可自由合并或卸载以节省 GPU。vLLM 用于加速 actor 生成。OpenRLHF 使用 NVIDIA 集合通信库（NCCL）把 ZeRO 引擎的权重同步到 vLLM 引擎。
> Figure 1: Ray Architecture of OpenRLHF.

> **Table 2: The average time (seconds) it took to train 1024 prompts with 1 PPO epoch using the Optimized DSChat and OpenRLHF.** More details are in Appendix A.

**表 2：用优化版 DSChat 与 OpenRLHF 训练 1024 条 prompt、跑 1 个 PPO epoch 的平均耗时（秒）。** 详见附录 A。

| Size | NVIDIA A800 GPUs | Optimized DSChat | OpenRLHF | Speedup |
|---|---|---|---|---|
| 7B | 16 | 855.09 | 471.11 | 1.82× |
| 13B | 32 | 1528.93 | 608.93 | 2.5× |
| 34B | 32 | 3634.98 | 1526.4 | 2.4× |
| 70B | 32 | 10407.0 | 4488.53 | 2.3× |

### 2.1 Scheduling Optimization / 调度优化

> Scaling RLHF training to larger models requires efficiently allocating at least four component models (actor, critic, reward, reference) across multiple GPUs due to the memory limit of each accelerator (e.g., under 80 GB for NVIDIA A100). OpenRLHF innovates on model scheduling by leveraging the Ray for model placement and fine-grained orchestration. Meanwhile, inference-optimised libraries such as vLLM and training-optimised libraries such as deepspeed are managed by the Ray-based scheduler. OpenRLHF distributes the four models across multiple GPUs instead of co-locating them on the same GPU, as illustrated in Figure 1.

把 RLHF 训练扩展到更大模型，需要高效地把至少四个组件模型（actor、critic、reward、reference）分配到多块 GPU 上，因为单卡显存有限（如 NVIDIA A100 不到 80 GB）。OpenRLHF 在模型调度上创新：用 **Ray** 做模型放置与细粒度编排。同时，vLLM 这类推理优化库与 DeepSpeed 这类训练优化库都由基于 Ray 的调度器管理。OpenRLHF 把四个模型**分布**到多块 GPU 上，而不是共置于同一块，如图 1 所示。

> This design naturally supports multi-reward models during RLHF training process for different algorithm implementations choice. Algorithm engineers would be able to quickly build-up various alignment strategies such as usefulness and harmfulness separation without concerning the detail of the underlying data flow.

该设计天然支持 RLHF 训练中的**多奖励模型**（如图 2），以适应不同算法实现的选择。算法工程师可以快速搭建各种对齐策略——例如把"有用性"与"有害性"分开建模——而不必操心底层数据流的细节。

> Our scheduler design also allows flexible model merging or offloading strategies using Ray and DeepSpeed. For example, the actor-reference or critic-reward models can be merged to save GPU resources.

我们的调度器设计还允许借助 Ray 与 DeepSpeed 灵活地合并或卸载模型。例如可以把 actor-reference 或 critic-reward 合并，以节省 GPU 资源。

> Besides the benefits of highly customisable algorithm implementation, the scheduler improves the overall training performance by optimally orchestrating GPUs. More details will be discussed in the next section, but scheduler optimisation is the cornerstone for further efficiency improvements.

除带来高度可定制的算法实现之外，调度器还通过最优地编排 GPU 提升整体训练性能。细节将在下一节展开，但可以说：调度优化是进一步提升效率的基石。

> ［图 2］RLHF 生成阶段的流程图：OpenRLHF 的设计支持多个模型的灵活放置与多样的算法实现。
> Figure 2: Flow diagram of RLHF in generation stage.

### 2.2 Performance Optimization / 性能优化

> The performance of RLHF algorithms depends on both training and inference efficiency. From the profiling result, the primary bottleneck is at PPO sample generation stage (as shown in Figure 2) which takes up 80% of overall training time. This is due to in the generation stage, the autoregressive decoding complexity is at $O(n^2)$ and it is also memory-bound. To further accelerate sample generation and support larger LLM such as 70B models that can't located in a single GPU, OpenRLHF leverages vLLM's tensor parallelism and other advanced techniques (e.g., continuous batching and paged attention) for the generation, as shown in Figure 1.

RLHF 算法的性能取决于训练效率与推理效率。从 profiling 结果看，主要瓶颈在 **PPO 样本生成阶段**（如图 2），占整体训练时间的 **80%**。这是因为生成阶段的自回归解码复杂度为 $O(n^2)$，且受显存带宽约束（memory-bound）。为进一步加速样本生成、并支持无法放入单卡的更大 LLM（如 70B），OpenRLHF 在生成时利用 vLLM 的张量并行与其他先进技术（如 continuous batching 与 PagedAttention），如图 1 所示。

> In the RLHF generation and learning stage, OpenRLHF employs the following techniques as additional improvements:

在 RLHF 的生成与学习阶段，OpenRLHF 还采用以下技术作为额外改进：

> - Offloading Adam optimizer states to CPU frees up GPU memory for large inference batch size, which enhances efficiency and avoids memory bottlenecks in generation. Pinned memory and gradient accumulation are applied to mitigate GPU-CPU communication overhead during gradient aggregation.

- 把 **Adam 优化器状态卸载到 CPU**，从而腾出 GPU 显存以支撑更大的推理 batch，提升效率并规避生成阶段的显存瓶颈。使用 **pinned memory 与梯度累积**来缓解梯度聚合期间的 GPU–CPU 通信开销。

> - Employing Flash Attention 2 accelerates Transformer model training.

- 采用 **FlashAttention 2** 加速 Transformer 训练。

> - Remove redundant padding from training samples using PyTorch tensor slicing.

- 用 PyTorch 张量切片**去掉训练样本中的冗余 padding**。

> ［图 3］RLHF 学习阶段的流程图：两个可学习模型由 OpenRLHF 调度，以最大化整体训练吞吐。
> Figure 3: Flow diagram of RLHF in learning stage.

> The remaining three models shown in Figure 2 use ZeRO stage 3 (sharding the model, gradients, and optimizer). OpenRLHF synchronizes the weights between the ZeRO and vLLM engines using NVIDIA NCCL and the vLLM weight loader, ensuring fast and simple integration. We compare the performance of OpenRLHF with our carefully tuned DSChat in Table 2 and Appendix A.

图 2 中其余三个模型使用 **ZeRO stage 3**（切分模型、梯度与优化器）。OpenRLHF 使用 NVIDIA NCCL 与 vLLM 的 weight loader 在 ZeRO 引擎与 vLLM 引擎之间同步权重，保证集成快速简单。我们在表 2 与附录 A 中比较了 OpenRLHF 与精心调优的 DSChat 的性能。

### 2.3 Training Stability / 训练稳定性

> Reinforcement learning (RL) algorithms like PPO can be prone to instability when training large language models (LLMs). We have verified the implementation details to our best effort and the general inference and learning procedure has been shown in Figure 2 and 3 for reference. Furthermore, OpenRLHF applies several tricks to stabilize training in the PPO implementation, as detailed in Appendix B. Our RL implementation with stabilization tricks is evaluated by the training stability and convergence of OpenRLHF in Appendix C.

PPO 这类强化学习算法在训练 LLM 时容易不稳定。我们尽最大努力核对了实现细节，图 2 与图 3 给出总体推理与学习流程供参考。此外，OpenRLHF 在 PPO 实现中应用了若干稳定训练的 trick（详见附录 B）。带稳定化 trick 的 RL 实现，其训练稳定性与收敛性在附录 C 中评估。

### 2.4 Ease of Use / 易用性

> For user-friendliness, OpenRLHF provides one-click trainable scripts for supported algorithms, fully compatible with the Hugging Face library for specifying model and dataset names or paths. Below is the minimum configuration for RLHF training of the Llama2 70B model:

为便于使用，OpenRLHF 为所支持的算法提供一键可训脚本，完全兼容 Hugging Face 库（用模型名/路径与数据集名/路径指定）。下面是 Llama2 70B 做 RLHF 训练的最小配置：

```bash
ray job submit -- python3 examples/train_ppo_ray.py \
    --ref_num_nodes 1 \        # number of nodes (ref)
    --reward_num_nodes 1 \     # number of nodes (reward)
    --critic_num_nodes 1 \     # number of nodes (critic)
    --actor_num_nodes 1 \      # number of nodes (actor)
    --vllm_num_engines 4 \     # number of vLLM nodes
    --vllm_tensor_parallel_size 4 \  # vLLM tensor_parallel size
    --pretrain meta-llama/Llama-2-70b-chat-hf \      # pre-trained model name or path
    --reward_pretrain meta-llama/Llama-2-70b-chat-hf \  # reward model name or path
    --prompt_data Open-Orca/OpenOrca                  # datasets name or path
```

> Code Snippet 1: PPO scripts for 70B LLama-2

代码片段 1：70B Llama-2 的 PPO 脚本

> We provide usage scripts for all supported algorithms in the Appendix D.

我们在附录 D 中提供了所有支持算法的使用脚本。

---

## 3 Conclusion / 结论

> We introduce OpenRLHF, an open-source framework enabling full-scale RLHF training of models with over 70B parameters, by distributing models across GPUs via Ray and optimizing efficiency leveraging vLLM. OpenRLHF also implements multiple alignment algorithms. Seamless integration with HuggingFace provides out-of-the-box usability.

我们提出 OpenRLHF：一个开源框架，通过 Ray 把模型分布到多块 GPU、并借助 vLLM 优化效率，从而支持 700 亿参数以上模型的全规模 RLHF 训练。OpenRLHF 还实现了多种对齐算法；与 HuggingFace 的无缝集成带来开箱即用的可用性。

---

## Appendix A Performance Benchmark / 附录 A 性能基准

> In Tables 3 and 4, we present the configurations used for the RLHF performance experiments. We train the LLaMA2 models using NVIDIA A800 GPUs with NVLINK for data transfer. We optimized DSChat's performance to the greatest extent possible by employing techniques such as enabling Adam offload, along with reward model (RM) and reference model (Ref) offload to increase the micro-batch size during the inference stage and avoid out-of-memory issues. We even fixed some bugs in DSChat to enable the Hybrid Engine (HE) for LLaMA2.

表 3 与表 4 给出 RLHF 性能实验所用的配置。我们用 NVIDIA A800 GPU（NVLINK 传输）训练 LLaMA2 模型。我们尽可能把 DSChat 的性能调到最优：启用 Adam offload，并对奖励模型（RM）与参考模型（Ref）做 offload，以增大推理阶段的 micro-batch、避免 OOM。我们甚至修复了 DSChat 中的一些 bug，以便为 LLaMA2 启用 Hybrid Engine（HE）。

**表 3：OpenRLHF 配置**（表中数字为分配给各模型的 GPU 数；所有模型均启用 Adam offload。DP：数据并行度；TP：张量并行度；MBS：单 GPU 的 micro batch size）

| Size | Total GPUs | Actor | Critic | Ref | RM | vLLM Engine |
|---|---|---|---|---|---|---|
| 7B | 16 | 4 | 4 | 2 | 2 | DP=4, TP=1, MBS=16 |
| 13B | 32 | 8 | 8 | 4 | 4 | DP=8, TP=1, MBS=8 |
| 34B | 32 | 8 | 8 | 4 | 4 | DP=4, TP=2, MBS=8 |
| 70B | 32 | 4 | 4 | 4 | 4 | DP=4, TP=4, MBS=4 |

**表 4：DSChat 配置**（Optimizer 列统一为 Adam Offload + Pinned Memory；Reward 与 Reference 模型为 ZeRO-3 + Param Offload + Pinned Memory）

| Size | Total GPUs | Hybrid Engine |
|---|---|---|
| 7B | 16 | DP=16, TP=1, MBS=8 |
| 13B | 32 | DP=32, TP=1, MBS=4 |
| 34B | 32 | DP=4, TP=8, MBS=4 |
| 70B | 32 | DP=4, TP=8, MBS=2 |

**表 5：OpenRLHF 中各 PPO 阶段耗时（秒，1024 prompts、1 个 PPO epoch）**

| Size | GPUs | Generation | vLLM Weights Sync | Get Logits, Reward | Training | Total |
|---|---|---|---|---|---|---|
| 7B | 16 | 262.96 | 4.32 | 32.7 | 171.13 | 471.11 |
| 13B | 32 | 372.14 | 10.03 | 29.58 | 197.18 | 608.93 |
| 34B | 32 | 720.50 | 35.47 | 326.00 | 444.43 | 1526.40 |
| 70B | 32 | 2252.79 | 111.65 | 323.38 | 1800.71 | 4488.53 |

**表 6：优化版 DSChat 中各 PPO 阶段耗时（秒，同上设置）**

| Size | GPUs | Generation | HE Weights Sync | Get Logits, Reward | Training | Total |
|---|---|---|---|---|---|---|
| 7B | 16 | 590.157 | 65.573 | 73.68 | 125.68 | 855.09 |
| 13B | 32 | 1146.614 | 156.356 | 87.28 | 138.68 | 1528.93 |
| 34B | 32 | 1736.024 | 434.006 | 443.12 | 1021.83 | 3634.98 |
| 70B | 32 | 3472.68 | 1157.56 | 2013.44 | 3763.32 | 10407.00 |

> Table 5 and 6 illustrate the detailed time consumption of each stage of PPO in OpenRLHF and Optimized DSChat, respectively. Despite not fully optimizing the PPO performance of OpenRLHF, such as consolidating the actor and reference models nodes, as well as the critic and reward models nodes to reduce GPU resources, the experimental results demonstrate that OpenRLHF still exhibits considerable performance advantages.

表 5 与表 6 分别给出 OpenRLHF 与优化版 DSChat 中各 PPO 阶段的详细耗时。尽管我们尚未把 OpenRLHF 的 PPO 性能完全优化（例如把 actor 与 reference 节点合并、把 critic 与 reward 节点合并以省 GPU），实验结果仍表明 OpenRLHF 具有可观的性能优势。

> The performance advantages of OpenRLHF over DSChat primarily stem from vLLM and Ray. On the one hand, the generation acceleration of vLLM is substantially better than that of Hybrid Engine. On the other hand, Ray distributes the model across different nodes, which may seem to reduce GPU utilization. However, it avoids excessive model splitting and offloading, thereby saving GPU memory and reducing communication overhead. This allows for an increase in the micro-batch size per GPU and the size of matrix multiplication in tensor parallelism, improving overall performance.

OpenRLHF 相对 DSChat 的性能优势主要来自 vLLM 与 Ray。一方面，vLLM 的生成加速远优于 Hybrid Engine；另一方面，Ray 把模型分布到不同节点——这看似会降低 GPU 利用率，但它避免了过度的模型切分与 offload，从而节省显存、降低通信开销。这允许增大单 GPU 的 micro-batch 与张量并行中的矩阵乘法规模，进而提升整体性能。

---

## Appendix B PPO Implementation Tricks / 附录 B PPO 实现技巧

> To stabilize PPO training, some key techniques were applied in the PPO implementation:

为稳定 PPO 训练，PPO 实现中应用了以下关键技术：

> - Predict reward only on the end-of-text token of the sequence.
> - Use token-level reinforcement learning for language models.
> - Use Kullback–Leibler (KL) divergence loss term in PPO.
> - Use pre-trained loss term in PPO, tuned based on a relative scale of the policy loss.
> - Apply reward normalization for training stability.
> - Apply distributed advantage normalization with global statistics.
> - Use the Linear Warmup Cosine Annealing learning rate scheduler.

- 只在序列的**结束符（end-of-text）** 位置预测奖励；
- 对语言模型使用 **token 级**强化学习；
- 在 PPO 中使用 **KL 散度**损失项；
- 在 PPO 中使用**预训练损失项**，并按策略损失的相对尺度调优；
- 做**奖励归一化**以稳定训练；
- 用全局统计量做**分布式优势归一化**；
- 使用**线性 warmup + 余弦退火**的学习率调度。

---

## Appendix C Training Stability and Convergence / 附录 C 训练稳定性与收敛

> We evaluated the training convergence of the OpenRLHF framework based on the LLaMA2 7B model, where the supervised fine-tuning (SFT) stage utilized a 50k dataset from OpenOrca, and the preference dataset for training the reward model was a mixture of around 200k samples from the Anthropic HH, LMSys Arena, and Open Assistant datasets. The Proximal Policy Optimization (PPO) training used 80k prompts randomly sampled from these previous datasets. Direct Policy Optimization (DPO) training used the same dataset as the reward model training.

我们基于 LLaMA2 7B 评估 OpenRLHF 框架的训练收敛性。SFT 阶段使用 OpenOrca 的 5 万条数据；训练奖励模型所用的偏好数据集是 Anthropic HH、LMSys Arena 与 Open Assistant 三个数据集约 20 万条样本的混合。PPO 训练使用从上述数据集中随机采样的 8 万条 prompt；DPO 训练使用与奖励模型训练相同的数据集。

> ［图 4］PPO 训练曲线（(a) 奖励、(b) 回复长度、(c) KL、(d) return、(e) 策略损失、(f) critic 损失）。
> Figure 4: PPO training curves.

> To stabilize the PPO training, we use a low learning rate $5e^{-7}$ for the actor model and a higher learning rate $9e^{-6}$ for the critic model. The PPO epoch is set to 1, the rollout batch size is 1024, the clip range is $0.2$, and the mini-batch size is 128. For DPO, we set the learning rate to $5e^{-7}$, batch size to 128, and $\beta$ to 0.1.

为稳定 PPO 训练，actor 模型用较低学习率 $5e^{-7}$，critic 模型用较高学习率 $9e^{-6}$。PPO epoch 设为 1，rollout batch size 为 1024，clip range 为 $0.2$，mini-batch size 为 128。DPO 方面，学习率 $5e^{-7}$、batch size 128、$\beta=0.1$。

> Thanks to the implementation tricks and previous hyper-parameters for PPO, Figure 4 shows the PPO training curves, where the reward and return value rise steadily, and the Kullback–Leibler (KL) divergence and loss values remain stable. Table 7 presents the evaluation results on AlpacaEval. The winning rates indicate that the PPO model and DPO model outperform the SFT model, and the PPO model outperforms the DPO model. This may be because DPO is more sensitive to out-of-distribution samples.

得益于上述实现技巧与 PPO 超参，图 4 的训练曲线显示奖励与 return 稳步上升，KL 散度与损失值保持稳定。表 7 给出 AlpacaEval 上的评测结果：胜率表明 PPO 模型与 DPO 模型都优于 SFT 模型，且 PPO 优于 DPO。这可能是因为 DPO 对分布外样本更敏感。

> **Table 7: AlpacaEval results using GPT-4.** We evaluated the win rates of PPO and DPO against the SFT model using the 160 prompts from the MT Bench and Vicuna Bench.

**表 7：使用 GPT-4 的 AlpacaEval 结果。** 用 MT Bench 与 Vicuna Bench 的 160 条 prompt，评估 PPO 与 DPO 相对 SFT 模型的胜率。

| Algorithm | Win Rate (%) | Standard Error | Average Length |
|---|---|---|---|
| PPO vs SFT | 63.52 | 3.83 | 2165 |
| DPO vs SFT | 60.06 | 3.83 | 1934 |

---

## Appendix D Supported Algorithms And Usage / 附录 D 支持的算法与用法

> 附录 D 逐一给出 SFT、奖励模型训练、PPO、DPO、KTO、拒绝采样微调（Rejection Sampling Finetuning）与条件 SFT 的启动脚本。其共同结构是：一条 `deepspeed` 或 `ray job submit` 命令 + 一组参数（`--pretrain`、`--dataset`、`--input_key`、`--output_key`、`--zero_stage`、`--learning_rate`、`--max_len`、`--strategy` 等）。下面给出各算法的用途与关键参数要点，完整脚本请查 arXiv 原文附录 D。

**D.1.1 监督微调（SFT）**：引导预训练模型遵循人类指令，通常作为对齐的前置步骤。典型命令（节选）：

```bash
deepspeed train_sft.py \
    --pretrain {Pre-trained model name or path} \
    --dataset {SFT dataset name} \
    --input_key {SFT dataset input key} \
    --output_key {SFT dataset response key} \
    --zero_stage 2 \
    ...
```

**D.1.2 奖励模型训练（RM）**：用偏好对训练奖励模型，使其能给"更好的回复"更高分。

**D.2 PPO**：完整 RLHF 流程（actor + critic + reward + reference），70B 需配合 Ray 与 vLLM（见代码片段 1）。

**D.3 DPO**：直接用偏好对优化策略，无需显式奖励模型与 critic。

**D.4 KTO（Kahneman-Tversky Optimization）**：只需要"好/坏"二元标签而非成对偏好。

**D.5 拒绝采样微调（Rejection Sampling Finetuning）**：从模型采样多条回复，用奖励模型筛选出高质量样本再做 SFT——是"无需 RL 的 RL 近似"。

**D.6 条件 SFT（Conditional SFT）**：在 SFT 数据中注入"质量条件"，使模型在推理时可通过提示条件控制输出质量。

> 这条附录对理解本目录另外几篇论文的关系很有帮助：**PPO/GRPO 属"参数空间"路线**（需要 critic、奖励模型、多 GPU）；**DPO/KTO/拒绝采样**是"更轻的对齐近似"；而 **Training-Free GRPO / PRIME** 是"完全不动参数"的极端一端——把"采样 + 评分 + 筛选"的思路从训练搬到了推理期的上下文里。

---

> 引用本文时请以 arXiv 原文为准：<https://arxiv.org/abs/2405.11143>。本对照本为人工转写，若与原文冲突，以原文为准。
