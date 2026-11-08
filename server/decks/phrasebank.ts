import type { DeckWord } from '../language-decks.ts';

/**
 * Academic Phrasebank 精选句式（36 条）。
 *
 * 内容改编自 University of Manchester 的 Academic Phrasebank
 * (https://www.phrasebank.manchester.ac.uk/)，仅供个人学习使用。
 * 这里只保留通用句式，并补中文写作情境和自写例句；不复制原页面版式。
 */
export const PHRASEBANK_WORDS: DeckWord[] = [
  // Introducing work
  {
    lemma: 'X is a major contributor to …',
    phonetic: '',
    meaning: '引言｜说明重要性：指出 X 对某个问题或现象有重要影响。',
    example: 'Air pollution is a major contributor to respiratory disease in urban areas.',
    tags: ['phrasebank', 'Introducing work', 'importance'],
  },
  {
    lemma: 'X has been the subject of much debate in recent years.',
    phonetic: '',
    meaning: '引言｜引出争议：说明某个话题近年一直有争论。',
    example: 'The use of artificial intelligence in education has been the subject of much debate in recent years.',
    tags: ['phrasebank', 'Introducing work', 'debate'],
  },
  {
    lemma: 'This essay examines the extent to which …',
    phonetic: '',
    meaning: '引言｜说明文章目的：考察某现象影响到什么程度。',
    example: 'This essay examines the extent to which social media affects academic performance.',
    tags: ['phrasebank', 'Introducing work', 'purpose'],
  },
  {
    lemma: 'The aim of this study is to …',
    phonetic: '',
    meaning: '引言｜陈述研究目的：直接说明本研究要做什么。',
    example: 'The aim of this study is to identify the main causes of procrastination among university students.',
    tags: ['phrasebank', 'Introducing work', 'aim'],
  },
  {
    lemma: 'This paper argues that …',
    phonetic: '',
    meaning: '引言｜提出论点：明确本文要论证的核心观点。',
    example: 'This paper argues that urban green spaces should be treated as essential public infrastructure.',
    tags: ['phrasebank', 'Introducing work', 'argument'],
  },
  {
    lemma: 'The significance of X lies in …',
    phonetic: '',
    meaning: '引言｜说明研究价值：解释为什么这个课题值得研究。',
    example: "The significance of this study lies in its focus on first-year students' writing development.",
    tags: ['phrasebank', 'Introducing work', 'significance'],
  },

  // Referring to sources
  {
    lemma: 'Recent research has shown that …',
    phonetic: '',
    meaning: '引用｜概述近期研究：引出较新的研究结论。',
    example: 'Recent research has shown that spaced practice improves long-term retention.',
    tags: ['phrasebank', 'Referring to sources', 'recent research'],
  },
  {
    lemma: 'According to Smith (2020), …',
    phonetic: '',
    meaning: '引用｜引述作者观点：把某个观点归到具体作者和年份。',
    example: 'According to Smith (2020), feedback is most effective when it is specific and timely.',
    tags: ['phrasebank', 'Referring to sources', 'citation'],
  },
  {
    lemma: 'A number of studies have investigated …',
    phonetic: '',
    meaning: '引用｜综述多篇研究：说明已有多项研究关注某个问题。',
    example: 'A number of studies have investigated the relationship between sleep and academic performance.',
    tags: ['phrasebank', 'Referring to sources', 'literature'],
  },
  {
    lemma: 'X has been widely documented in the literature.',
    phonetic: '',
    meaning: '引用｜说明共识：某现象在文献中已有大量记录。',
    example: 'The benefits of formative assessment have been widely documented in the literature.',
    tags: ['phrasebank', 'Referring to sources', 'consensus'],
  },
  {
    lemma: 'However, little research has examined …',
    phonetic: '',
    meaning: '引用｜指出研究空白：转折说明某方面还缺少研究。',
    example: 'However, little research has examined how international students use academic phrase banks.',
    tags: ['phrasebank', 'Referring to sources', 'gap'],
  },
  {
    lemma: 'This view is supported by …',
    phonetic: '',
    meaning: '引用｜支持观点：用证据或研究支撑前面的看法。',
    example: 'This view is supported by longitudinal data from three British universities.',
    tags: ['phrasebank', 'Referring to sources', 'support'],
  },

  // Describing methods
  {
    lemma: 'Data were collected through …',
    phonetic: '',
    meaning: '方法｜说明数据来源：交代用了什么方式收集数据。',
    example: 'Data were collected through semi-structured interviews with twenty students.',
    tags: ['phrasebank', 'Describing methods', 'data collection'],
  },
  {
    lemma: 'A total of X participants were recruited from …',
    phonetic: '',
    meaning: '方法｜说明样本：交代参与人数和来源。',
    example: 'A total of 120 participants were recruited from three secondary schools.',
    tags: ['phrasebank', 'Describing methods', 'sample'],
  },
  {
    lemma: 'This study employed a mixed-methods design.',
    phonetic: '',
    meaning: '方法｜说明研究设计：指出同时使用量和质的方法。',
    example: 'This study employed a mixed-methods design combining a survey and follow-up interviews.',
    tags: ['phrasebank', 'Describing methods', 'design'],
  },
  {
    lemma: 'The data were analysed using …',
    phonetic: '',
    meaning: '方法｜说明分析方法：交代数据处理或统计方法。',
    example: 'The data were analysed using thematic analysis.',
    tags: ['phrasebank', 'Describing methods', 'analysis'],
  },
  {
    lemma: 'Participants were asked to …',
    phonetic: '',
    meaning: '方法｜说明任务：描述被试在实验中做了什么。',
    example: 'Participants were asked to write a 200-word summary of the lecture.',
    tags: ['phrasebank', 'Describing methods', 'procedure'],
  },
  {
    lemma: 'To ensure reliability, …',
    phonetic: '',
    meaning: '方法｜说明信度：交代为保证结果可靠采取的措施。',
    example: 'To ensure reliability, two researchers coded the transcripts independently.',
    tags: ['phrasebank', 'Describing methods', 'reliability'],
  },

  // Reporting results
  {
    lemma: 'The results show that …',
    phonetic: '',
    meaning: '结果｜报告主要发现：直接引出结果。',
    example: 'The results show that students who used the phrase bank wrote more coherent introductions.',
    tags: ['phrasebank', 'Reporting results', 'findings'],
  },
  {
    lemma: 'As can be seen in Figure X, …',
    phonetic: '',
    meaning: '结果｜引用图表：把读者引向图表中的关键信息。',
    example: 'As can be seen in Figure 1, participation increased steadily over the semester.',
    tags: ['phrasebank', 'Reporting results', 'figure'],
  },
  {
    lemma: 'A significant difference was found between …',
    phonetic: '',
    meaning: '结果｜报告差异：说明两组之间存在显著差异。',
    example: 'A significant difference was found between the two groups in terms of writing accuracy.',
    tags: ['phrasebank', 'Reporting results', 'difference'],
  },
  {
    lemma: 'The majority of participants reported that …',
    phonetic: '',
    meaning: '结果｜报告多数意见：概括大多数人的反馈。',
    example: 'The majority of participants reported that the workshops were useful.',
    tags: ['phrasebank', 'Reporting results', 'majority'],
  },
  {
    lemma: 'Only a small proportion of X …',
    phonetic: '',
    meaning: '结果｜报告少数情况：强调只有少部分人/数据符合某情况。',
    example: 'Only a small proportion of students had used the resource before.',
    tags: ['phrasebank', 'Reporting results', 'minority'],
  },
  {
    lemma: 'These findings suggest that …',
    phonetic: '',
    meaning: '结果｜谨慎解释：从结果推出初步结论，语气比 prove 弱。',
    example: 'These findings suggest that explicit phrase instruction may support academic writing.',
    tags: ['phrasebank', 'Reporting results', 'interpretation'],
  },

  // Discussing findings
  {
    lemma: 'This finding is consistent with …',
    phonetic: '',
    meaning: '讨论｜与已有研究一致：说明你的发现和前人研究相符。',
    example: 'This finding is consistent with earlier work on collaborative writing.',
    tags: ['phrasebank', 'Discussing findings', 'agreement'],
  },
  {
    lemma: 'One possible explanation for this is …',
    phonetic: '',
    meaning: '讨论｜解释原因：提出一个可能的解释，留有余地。',
    example: 'One possible explanation for this is that students had more time to plan.',
    tags: ['phrasebank', 'Discussing findings', 'explanation'],
  },
  {
    lemma: 'These results may be explained by …',
    phonetic: '',
    meaning: '讨论｜解释结果：用某个因素解释结果，语气谨慎。',
    example: 'These results may be explained by differences in prior knowledge.',
    tags: ['phrasebank', 'Discussing findings', 'explanation'],
  },
  {
    lemma: 'It is possible that …',
    phonetic: '',
    meaning: '讨论｜谨慎推测：避免把话说死，表示一种可能性。',
    example: "It is possible that the questionnaire did not capture students' full experience.",
    tags: ['phrasebank', 'Discussing findings', 'caution'],
  },
  {
    lemma: 'This study has several limitations.',
    phonetic: '',
    meaning: '讨论｜指出局限：引出研究不足，后面通常接具体限制。',
    example: 'This study has several limitations, including its small sample size.',
    tags: ['phrasebank', 'Discussing findings', 'limitations'],
  },
  {
    lemma: 'Further research is needed to …',
    phonetic: '',
    meaning: '讨论｜后续研究：指出未来需要验证或扩展的方向。',
    example: 'Further research is needed to examine whether these effects persist over time.',
    tags: ['phrasebank', 'Discussing findings', 'future research'],
  },

  // Writing conclusions
  {
    lemma: 'In conclusion, …',
    phonetic: '',
    meaning: '结论｜总结全文：收束全文，给出最终判断。',
    example: 'In conclusion, the study shows that structured feedback improves revision quality.',
    tags: ['phrasebank', 'Writing conclusions', 'summary'],
  },
  {
    lemma: 'This study has shown that …',
    phonetic: '',
    meaning: '结论｜重申发现：用完成时回顾本研究的主要发现。',
    example: 'This study has shown that peer review can support both confidence and accuracy.',
    tags: ['phrasebank', 'Writing conclusions', 'findings'],
  },
  {
    lemma: 'The findings have important implications for …',
    phonetic: '',
    meaning: '结论｜说明意义：指出研究对实践/政策/教学的启示。',
    example: 'The findings have important implications for the design of academic writing courses.',
    tags: ['phrasebank', 'Writing conclusions', 'implications'],
  },
  {
    lemma: 'Taken together, these results suggest that …',
    phonetic: '',
    meaning: '结论｜综合结论：把多项结果合起来得出一个判断。',
    example: 'Taken together, these results suggest that practice alone is not sufficient.',
    tags: ['phrasebank', 'Writing conclusions', 'synthesis'],
  },
  {
    lemma: 'Further work should focus on …',
    phonetic: '',
    meaning: '结论｜后续方向：建议下一步研究重点。',
    example: 'Further work should focus on longer-term outcomes.',
    tags: ['phrasebank', 'Writing conclusions', 'future work'],
  },
  {
    lemma: 'Despite these limitations, …',
    phonetic: '',
    meaning: '结论｜转折收束：承认局限后强调研究仍有价值。',
    example: 'Despite these limitations, the study offers a useful starting point for future research.',
    tags: ['phrasebank', 'Writing conclusions', 'limitations'],
  },
];
