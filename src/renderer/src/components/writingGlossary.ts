export interface WritingGlossaryEntry {
  term: string;
  aliases: string[];
  plain: string;
  here: string;
  example?: string;
}

/** 写作房间的“大白话词典”；主界面不堆英文，只有这里解释。 */
export const WRITING_GLOSSARY: WritingGlossaryEntry[] = [
  {
    term: '作品',
    aliases: ['Project', '项目'],
    plain: '一本小说、一个短篇，或者一个写作项目。',
    here: '书架上的每一张卡片就是一个作品。',
  },
  {
    term: '卷 / 幕',
    aliases: ['Part', 'Act'],
    plain: '故事里的大段落，比如“第一卷”“第二幕”。',
    here: '可以跳过；不建卷也能直接写章和场景。',
  },
  {
    term: '章',
    aliases: ['Chapter'],
    plain: '读者看到的章节。',
    here: '一章下面可以有一个或多个场景。',
  },
  {
    term: '场景',
    aliases: ['Scene'],
    plain: '一个连续时间、地点里发生的一小段故事；写作的最小单元。',
    here: '正文写在场景里；一个场景可以很短。',
  },
  {
    term: '节拍',
    aliases: ['Beat'],
    plain: '场景里发生的一件事、一个转折或一个提示。',
    here: '写在场景上方，提醒你这一段要推进什么；不是正文。',
    example: '节拍：她第一次发现门没有锁。',
  },
  {
    term: '大纲',
    aliases: ['Outline'],
    plain: '先写“要发生什么”，不是正式正文。',
    here: '可以用场景节拍，也可以切到可选的大纲板。',
  },
  {
    term: '设定库',
    aliases: ['Codex', '设定'],
    plain: '人物、地点、物品、势力、概念的总称。',
    here: '写作时右边可以随时查，不用翻聊天记录。',
  },
  {
    term: '人物卡',
    aliases: ['Character'],
    plain: '这个人的名字、外貌、性格、动机、关系。',
    here: '第一版人物卡会放在设定库里。',
  },
  {
    term: '地点卡',
    aliases: ['Location'],
    plain: '这个地方长什么样、谁在这里、发生过什么。',
    here: '地点也可以和场景关联。',
  },
  {
    term: '情节线',
    aliases: ['Plotline', '主线', '支线'],
    plain: '故事里的一条线索，比如主线、感情线、悬疑线。',
    here: '第一版只做标题、状态和简单事件，不做复杂时间线。',
  },
  {
    term: '时间线',
    aliases: ['Timeline'],
    plain: '事件发生的先后顺序。',
    here: '第一版先不做；用场景顺序和情节线代替。',
  },
  {
    term: '草稿',
    aliases: ['Draft'],
    plain: '正在写、还没定稿的版本。',
    here: '每个场景的正文就是草稿；自动保存。',
  },
  {
    term: '修订',
    aliases: ['Revision'],
    plain: '对已经写好的内容再做修改。',
    here: '第一版不做修订历史界面；用每日备份和 Markdown 导出兜底。',
  },
  {
    term: '快照',
    aliases: ['Snapshot'],
    plain: '某一刻的备份，可以回头对比。',
    here: '第一版不做快照 UI；备份文件在数据目录里。',
  },
  {
    term: '导出',
    aliases: ['Compile', 'Export'],
    plain: '把写好的内容变成可以给别人看的文件。',
    here: '第一版导出 Markdown 目录版、单文件 Markdown 或 TXT。',
  },
  {
    term: '文稿树',
    aliases: ['Binder'],
    plain: '左边那棵目录树，按卷、章、场景排列。',
    here: '写作房间左边的树；只显示当前作品。',
  },
  {
    term: '卡片墙',
    aliases: ['Corkboard'],
    plain: '把场景做成一张张卡片，方便看整体结构。',
    here: '第一版不做卡片墙；先用文稿树和场景节拍。',
  },
  {
    term: '大纲表',
    aliases: ['Outliner'],
    plain: '用表格看每一章/场景的标题、摘要、字数。',
    here: '第一版不做单独大纲表；节拍和大纲板后续再加。',
  },
  {
    term: '检查器',
    aliases: ['Inspector'],
    plain: '右边那块详情面板，显示当前场景/设定的信息。',
    here: '右边按页签显示设定、情节、输入、笔记和 AI。',
  },
  {
    term: '正典',
    aliases: ['Canon', '既定事实'],
    plain: '已经定下、以后不能随便改的设定。',
    here: '写在设定库里；和临时灵感分开。',
  },
  {
    term: '视角',
    aliases: ['POV', 'Point of View'],
    plain: '这一段是谁的眼睛在看、谁在感受。',
    here: '场景可以标记视角人物；第一版先做手动标记。',
  },
  {
    term: '人物弧线',
    aliases: ['Character arc'],
    plain: '这个人物从故事开头到结尾发生了什么变化。',
    here: '人物卡里有一栏“人物弧线”；可以后补。',
  },
  {
    term: '梗概',
    aliases: ['Synopsis'],
    plain: '用一段话讲清这一章/这个场景发生了什么。',
    here: '章和场景都有梗概栏；导出时不放进正文。',
  },
];
