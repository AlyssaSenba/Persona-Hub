import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { MemoryClient } from '../server/memory-client.ts';
import { MemoryStore } from '../server/memory.ts';
import { planModule } from '../server/modules/plan.ts';
import { generatePlanDraft, generateStageDraft } from '../server/plan-ai.ts';
import {
  normalizePlanDraft,
  PlanStore,
  planDateKey,
  shiftDateKey,
  type PlanFacts,
} from '../server/plan-store.ts';
import type {
  PlanCapacity,
  PlanGoal,
  PlanLanguageCapacity,
} from '../src/shared/types.ts';

function fixture() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'persona-plan-'));
  const memory = new MemoryStore(dir);
  const client = new MemoryClient(memory, planModule, () => true);
  let facts: PlanFacts = { focusMinutes: 0, languages: [] };
  const store = new PlanStore(memory, client, () => facts);
  return {
    store,
    memory,
    setFacts: (next: Partial<PlanFacts>) => {
      facts = { ...facts, ...next };
    },
    close: () => {
      try {
        memory.connection.close();
      } catch {
        // 已关闭
      }
      fs.rmSync(dir, { recursive: true, force: true });
    },
  };
}

function deck(overrides: Partial<PlanLanguageCapacity> = {}): PlanLanguageCapacity {
  return {
    deckId: 'ja-n5',
    name: '日语 N5',
    language: 'ja',
    total: 674,
    learned: 5,
    due: 0,
    newCount: 663,
    todayReviewed: 0,
    todayNew: 0,
    todayDue: 0,
    todayNewPlanned: 3,
    reviewRoom: 5,
    newRoom: 3,
    newGroupNo: 2,
    newGroupLabel: '第二组',
    newGroupTotal: 10,
    newGroupRemaining: 3,
    reviewGroups: [],
    ...overrides,
  };
}

function capacityOf(languages: PlanLanguageCapacity[], focusMinutes = 0): PlanCapacity {
  return {
    date: '2026-11-29',
    focusMinutes,
    languageReviews: languages.reduce((sum, entry) => sum + entry.todayReviewed, 0),
    languageNew: languages.reduce((sum, entry) => sum + entry.todayNew, 0),
    languages,
    recent: { days: 7, done: 0, total: 0, rolled: 0 },
    serverNow: '2026-11-29T06:00:00.000Z',
  };
}

function goalOf(store: PlanStore, title = '过完 N5 常用词'): PlanGoal {
  return store.addGoal({ title, horizon: '三个月内' }, 'chat');
}

test('每日计划草稿：条件夹取、非法目标丢弃、最多 6 条', () => {
  const goals = [
    {
      id: 'g1',
      title: '雅思 6.5',
      why: '',
      horizon: 'long',
      status: 'active' as const,
      source: 'manual' as const,
      createdAt: '',
      updatedAt: '',
    },
  ];
  const { draft, dropped } = normalizePlanDraft(
    {
      brief: '今天先把听力拉起来',
      items: [
        { title: '背 20 个雅思词', goalId: 'g1', conditionType: 'language_reviews', conditionTarget: 0 },
        { title: '精听一节', goalId: 'g1', conditionType: 'focus_minutes', conditionTarget: 999 },
        { title: '走路', goalId: 'missing', conditionType: 'manual', conditionTarget: 5 },
        { title: '', goalId: 'g1', conditionType: 'manual' },
      ],
    },
    goals,
    '2026-11-29',
  );
  assert.equal(draft.items.length, 3);
  assert.equal(dropped, 1);
  assert.equal(draft.items[0]?.conditionTarget, 1, '外语张数最少 1');
  assert.equal(draft.items[1]?.conditionTarget, 240, '专注上限 240');
  assert.equal(draft.items[2]?.goalId, undefined);
  assert.equal(draft.items[2]?.conditionTarget, 0);
});

test('带时长的待办自动改成专注条件', () => {
  const goals = [
    {
      id: 'g1',
      title: '英语提升',
      why: '',
      horizon: 'month',
      status: 'active' as const,
      source: 'manual' as const,
      createdAt: '',
      updatedAt: '',
    },
  ];
  const { draft } = normalizePlanDraft(
    {
      brief: '今天先做基线',
      items: [
        { title: '听力基线（40 分钟）', goalId: 'g1', conditionType: 'manual' },
        { title: '整理书桌', goalId: 'g1', conditionType: 'manual' },
        { title: '读一篇论文', notes: '预计 1 小时', goalId: 'g1', conditionType: 'manual' },
        { title: '记录今晚入睡时间', goalId: 'g1', conditionType: 'manual' },
      ],
    },
    goals,
    '2026-11-29',
  );
  assert.equal(draft.items[0]?.conditionType, 'focus_minutes');
  assert.equal(draft.items[0]?.conditionTarget, 40);
  assert.equal(draft.items[1]?.conditionType, 'manual');
  assert.equal(draft.items[2]?.conditionType, 'focus_minutes');
  assert.equal(draft.items[2]?.conditionTarget, 60);
  assert.equal(draft.items[3]?.conditionType, 'manual');
});

test('每日计划：生成→确认→专注条件自动完成→记忆事件', () => {
  const f = fixture();
  try {
    const goal = f.store.addGoal({ title: '雅思 6.5', horizon: 'long' }, 'chat');
    const saved = f.store.savePlan({
      date: planDateKey(),
      brief: '先背词再精听',
      source: 'model',
      items: [
        { title: '背 20 个词', goalId: goal.id, conditionType: 'language_reviews', conditionTarget: 20 },
        { title: '精听 30 分钟', goalId: goal.id, conditionType: 'focus_minutes', conditionTarget: 30 },
        { title: '整理书桌', conditionType: 'manual', conditionTarget: 0 },
      ],
    });
    assert.equal(saved.items.length, 3);
    assert.equal(saved.items.every((item) => item.status === 'open'), true);

    f.setFacts({
      languages: [deck({ deckId: 'ielts', name: '雅思', language: 'en', learned: 20, todayReviewed: 20 })],
    });
    let today = f.store.snapshot();
    assert.equal(today.plan?.items.find((item) => item.title.startsWith('背'))?.status, 'done');
    assert.equal(today.plan?.items.find((item) => item.title.startsWith('精听'))?.status, 'open');

    // 2.213 起专注条件只认归属到这条待办的会话。
    const listenItem = saved.items.find((item) => item.title.startsWith('精听'));
    assert.ok(listenItem);
    f.setFacts({ focusMinutes: 31, focusByPlanItem: { [listenItem.id]: 31 * 60 } });
    today = f.store.snapshot();
    assert.equal(today.plan?.items.find((item) => item.title.startsWith('精听'))?.status, 'done');
    assert.equal(
      today.plan?.items.find((item) => item.title.startsWith('精听'))?.completionSource,
      'auto',
    );

    const manual = today.plan?.items.find((item) => item.title === '整理书桌');
    assert.ok(manual);
    f.store.completeItem(manual.id, 'manual');
    today = f.store.snapshot();
    assert.equal(today.plan?.items.find((item) => item.id === manual.id)?.status, 'done');

    const events = f.memory.pendingEvents(30).map((event) => event.kind);
    assert.ok(events.includes('plan.generated'));
    assert.ok(events.includes('plan.completed'));
  } finally {
    f.close();
  }
});

test('每日计划：未完成顺延最多 3 次，之后标 rolled', () => {
  const f = fixture();
  try {
    f.store.addGoal({ title: '写小说', horizon: 'month' }, 'manual');
    f.store.savePlan({
      date: '2026-11-28',
      brief: '写 500 字',
      source: 'manual',
      items: [{ title: '写 500 字', conditionType: 'manual', conditionTarget: 0 }],
    });
    // 依次顺延到 29/30、12-01；每次从最近一份还有 open 的计划搬过来。
    for (const date of ['2026-11-29', '2026-11-30', '2026-12-01']) {
      f.store.carryOver(date);
    }
    const carried = f.store.getPlan('2026-12-01')?.items[0];
    assert.equal(carried?.rolloverCount, 3);
    // 第 4 次不再往后滚，标 rolled 留在原地。
    f.store.carryOver('2026-12-02');
    const rolled = f.store.getPlan('2026-12-01')?.items[0];
    assert.equal(rolled?.status, 'rolled');
  } finally {
    f.close();
  }
});

test('每日计划：可选放进日程，taskId 不被覆盖', () => {
  const f = fixture();
  try {
    const saved = f.store.savePlan({
      date: planDateKey(),
      brief: '写 500 字',
      source: 'manual',
      items: [{ title: '写 500 字', conditionType: 'manual', conditionTarget: 0 }],
    });
    const item = saved.items[0];
    assert.ok(item);
    assert.equal(f.store.setTaskId(item.id, 'task-1')?.taskId, 'task-1');
    assert.equal(f.store.setTaskId(item.id, 'task-2')?.taskId, 'task-1');
    assert.equal(f.store.getItem(item.id)?.taskId, 'task-1');
  } finally {
    f.close();
  }
});

test('真实容量硬校验：N5 只有 5 张已学卡时，“复习 30 张”被剔除', () => {
  const goals: PlanGoal[] = [
    {
      id: 'g1',
      title: '过完 N5 常用词',
      why: '',
      horizon: '三个月内',
      status: 'active',
      source: 'chat',
      createdAt: '',
      updatedAt: '',
    },
  ];
  const capacity = capacityOf([deck()]);
  const { draft, warnings } = normalizePlanDraft(
    {
      brief: '按 N5 目标安排',
      items: [
        {
          title: '复习 30 张 N5 常用词卡片',
          goalId: goals[0]!.id,
          conditionType: 'language_reviews',
          conditionTarget: 30,
          conditionDeck: 'ja-n5',
        },
        {
          title: '复习 5 张 N5 已学词卡',
          goalId: goals[0]!.id,
          conditionType: 'language_reviews',
          conditionTarget: 5,
          conditionDeck: 'ja-n5',
        },
        {
          title: '学 10 个 N5 新词',
          goalId: goals[0]!.id,
          conditionType: 'language_new',
          conditionTarget: 10,
          conditionDeck: 'ja-n5',
        },
      ],
    },
    goals,
    '2026-11-29',
    { capacity },
  );
  assert.equal(draft.items.length, 1, '只有 5 张那条成立');
  assert.match(warnings.join('\n'), /30/);
  assert.match(warnings.join('\n'), /5 张/);
  assert.match(draft.items[0]!.basis ?? '', /已学 5 张/);
});

test('可用时间硬校验：两条专注任务加起来超过今天可用就剔除', () => {
  const goals: PlanGoal[] = [
    {
      id: 'g1',
      title: '读论文',
      why: '',
      horizon: '三个月内',
      status: 'active',
      source: 'chat',
      createdAt: '',
      updatedAt: '',
    },
  ];
  const { draft, warnings } = normalizePlanDraft(
    {
      items: [
        { title: '精读 40 分钟', goalId: 'g1', conditionType: 'focus_minutes', conditionTarget: 40 },
        { title: '写作 30 分钟', goalId: 'g1', conditionType: 'focus_minutes', conditionTarget: 30 },
      ],
    },
    goals,
    '2026-11-29',
    { capacity: capacityOf([]), availableMinutes: 60 },
  );
  assert.equal(draft.items.length, 1);
  assert.match(warnings.join('\n'), /超过今天可用的 60 分钟/);
});

test('外语按组：复习往期只能整组，新词带今天组号', () => {
  const goal: PlanGoal = {
    id: 'g1',
    title: '过完 N5',
    why: '',
    horizon: '三个月内',
    status: 'active',
    source: 'chat',
    createdAt: '',
    updatedAt: '',
  };
  const capacity = capacityOf([
    deck({
      newRoom: 7,
      newGroupNo: 1,
      newGroupLabel: '第一组',
      newGroupTotal: 8,
      newGroupRemaining: 7,
      reviewGroups: [
        { number: 1, label: '第一组', total: 8, learned: 1, due: 0, todayReviewed: 0 },
        { number: 2, label: '第二组', total: 10, learned: 10, due: 0, todayReviewed: 0 },
      ],
    }),
  ]);
  const { draft, warnings } = normalizePlanDraft(
    {
      items: [
        {
          title: '背第一组（7 个新词）',
          goalId: goal.id,
          conditionType: 'language_new',
          conditionTarget: 7,
          conditionDeck: 'ja-n5',
        },
        {
          title: '背第一组（2 个新词）',
          goalId: goal.id,
          conditionType: 'language_new',
          conditionTarget: 2,
          conditionDeck: 'ja-n5',
        },
        {
          title: '复习第二组（10 张）',
          goalId: goal.id,
          conditionType: 'language_reviews',
          conditionTarget: 10,
          conditionDeck: 'ja-n5',
          conditionGroup: 2,
        },
        {
          title: '复习第二组（5 张）',
          goalId: goal.id,
          conditionType: 'language_reviews',
          conditionTarget: 5,
          conditionDeck: 'ja-n5',
          conditionGroup: 2,
        },
        {
          title: '复习第一组（8 张）',
          goalId: goal.id,
          conditionType: 'language_reviews',
          conditionTarget: 8,
          conditionDeck: 'ja-n5',
          conditionGroup: 1,
        },
        {
          title: '复习 10 张',
          goalId: goal.id,
          conditionType: 'language_reviews',
          conditionTarget: 10,
          conditionDeck: 'ja-n5',
        },
      ],
    },
    [goal],
    '2026-11-29',
    { capacity },
  );
  assert.equal(draft.items.length, 3);
  assert.equal(draft.items[0]?.conditionGroup, 1, '新词带今天这组的组号');
  assert.equal(draft.items[1]?.conditionGroup, 2);
  assert.equal(draft.items[2]?.conditionGroup, 2, '没写组号时按组总张数唯一匹配');
  assert.match(draft.items[1]?.basis ?? '', /第二组（共 10 张/);
  assert.match(warnings.join('\n'), /一组不能拆/);
  assert.match(warnings.join('\n'), /整组复习/);
  assert.match(warnings.join('\n'), /没学完/);
});

test('外语按组：进度只算这一组，不拿整词表充数', () => {
  const f = fixture();
  try {
    const goal = goalOf(f.store);
    const saved = f.store.savePlan({
      date: planDateKey(),
      brief: '整组复习',
      source: 'manual',
      items: [
        {
          title: '复习第二组（10 张）',
          goalId: goal.id,
          conditionType: 'language_reviews',
          conditionTarget: 10,
          conditionDeck: 'ja-n5',
          conditionGroup: 2,
        },
      ],
    });
    assert.equal(saved.items[0]?.conditionGroup, 2);
    f.setFacts({
      languages: [
        deck({
          todayReviewed: 20,
          reviewGroups: [
            { number: 2, label: '第二组', total: 10, learned: 10, due: 0, todayReviewed: 5 },
          ],
        }),
      ],
    });
    let today = f.store.snapshot();
    assert.equal(today.plan?.items[0]?.status, 'open', '整词表 20 张不等于第二组 5 张');
    f.setFacts({
      languages: [
        deck({
          todayReviewed: 20,
          reviewGroups: [
            { number: 2, label: '第二组', total: 10, learned: 10, due: 0, todayReviewed: 10 },
          ],
        }),
      ],
    });
    today = f.store.snapshot();
    assert.equal(today.plan?.items[0]?.status, 'done');
  } finally {
    f.close();
  }
});

test('外语条件按词表核对：复习 N5 不能拿雅思的进度充数', () => {
  const f = fixture();
  try {
    const goal = goalOf(f.store);
    f.store.savePlan({
      date: planDateKey(),
      brief: '两张词表各一条',
      source: 'model',
      items: [
        {
          title: '复习 5 张 N5',
          goalId: goal.id,
          conditionType: 'language_reviews',
          conditionTarget: 5,
          conditionDeck: 'ja-n5',
        },
        {
          title: '复习 10 张雅思',
          goalId: goal.id,
          conditionType: 'language_reviews',
          conditionTarget: 10,
          conditionDeck: 'ielts',
        },
      ],
    });
    f.setFacts({
      languages: [
        deck(),
        deck({ deckId: 'ielts', name: '雅思', language: 'en', learned: 20, reviewRoom: 20, todayReviewed: 10 }),
      ],
    });
    const today = f.store.snapshot();
    assert.equal(today.plan?.items.find((item) => item.title.includes('N5'))?.status, 'open');
    assert.equal(today.plan?.items.find((item) => item.title.includes('雅思'))?.status, 'done');
    assert.equal(today.progress.byDeck['ielts']?.reviewed, 10);
    assert.equal(today.progress.byDeck['ja-n5']?.reviewed, 0);
  } finally {
    f.close();
  }
});

test('阶段：当前阶段决定任务归属，到期自动结束', () => {
  const f = fixture();
  try {
    const goal = goalOf(f.store);
    const stage = f.store.addStage({
      goalId: goal.id,
      title: '只读结构',
      focus: '不逐字翻译',
      startDate: '2026-11-01',
      endDate: '2026-11-30',
    });
    assert.equal(f.store.currentStage(goal.id, '2026-11-29')?.id, stage.id);
    const { draft } = normalizePlanDraft(
      {
        brief: '按当前阶段读结构',
        items: [{ title: '读结构', goalId: goal.id, conditionType: 'manual' }],
      },
      f.store.goals(),
      '2026-11-29',
      { stages: f.store.allStages(), capacity: capacityOf([]) },
    );
    assert.equal(draft.items[0]?.stageId, stage.id);
    const saved = f.store.savePlan({ ...draft, date: '2026-11-29' });
    assert.equal(saved.items[0]?.stageId, stage.id);
    f.store.advanceStages('2026-12-01');
    assert.equal(f.store.getStage(stage.id)?.status, 'done');
    assert.equal(f.store.currentStage(goal.id, '2026-12-01'), null);
    const after = normalizePlanDraft(
      { items: [{ title: '继续读结构', goalId: goal.id, conditionType: 'manual' }] },
      f.store.goals(),
      '2026-12-01',
      { stages: f.store.allStages(), capacity: capacityOf([]) },
    );
    assert.equal(after.draft.items.length, 0, '阶段结束后不再给这个目标排任务');
    assert.match(after.warnings.join('\n'), /没有进行中的阶段/);
    const renewal = normalizePlanDraft(
      {
        items: [{ title: '继续读段落', goalId: goal.id, conditionType: 'manual' }],
        stages: [
          {
            goalId: goal.id,
            title: '精读段落',
            focus: '每段一句话',
            startDate: '2026-12-01',
            endDate: '2026-12-31',
          },
        ],
      },
      f.store.goals(),
      '2026-12-01',
      { stages: f.store.allStages(), capacity: capacityOf([]) },
    );
    assert.equal(renewal.draft.items.length, 1, '旧阶段结束后可以接新阶段');
    assert.equal(renewal.draft.items[0]?.stageId, `new:${goal.id}`);
    assert.equal(renewal.draft.stages?.length, 1);
    const savedRenewal = f.store.savePlan({ ...renewal.draft, date: '2026-12-01' });
    const stages = f.store.stagesFor(goal.id);
    assert.equal(stages.length, 2, '旧阶段保留，新阶段接上');
    assert.equal(stages[0]?.status, 'done');
    assert.equal(stages[1]?.title, '精读段落');
    assert.equal(savedRenewal.items[0]?.stageId, stages[1]?.id);
    const events = f.memory.pendingEvents(30).map((event) => event.kind);
    assert.ok(events.includes('plan.stage'));
  } finally {
    f.close();
  }
});

test('已确认阶段不会被次日重新安排覆盖，仍能显示和编辑', () => {
  const f = fixture();
  try {
    const goal = goalOf(f.store, '三个月内读完一篇学术文章');
    const stage = f.store.addStage({
      goalId: goal.id,
      title: '只读结构',
      focus: '不逐字翻译',
      startDate: '2026-11-29',
      endDate: '2026-12-31',
    });
    f.store.savePlan({
      date: '2026-11-29',
      brief: '第一天',
      source: 'model',
      items: [
        { title: '读结构', goalId: goal.id, conditionType: 'manual', conditionTarget: 0 },
      ],
    });

    // 第二天：即使模型又给出一个阶段建议，已有 active 阶段也不能被替换。
    const next = normalizePlanDraft(
      {
        brief: '第二天',
        items: [{ title: '继续读结构', goalId: goal.id, conditionType: 'manual' }],
        stages: [
          {
            goalId: goal.id,
            title: 'AI 想覆盖的阶段',
            focus: '',
            startDate: '2026-11-30',
            endDate: '2026-12-15',
          },
        ],
      },
      f.store.goals(),
      '2026-11-30',
      { stages: f.store.allStages(), capacity: capacityOf([]) },
    );
    assert.equal(next.draft.stages?.length, 0, '已有 active 阶段时不再接受新阶段建议');
    assert.match(next.warnings.join('\n'), /已经有阶段/);
    f.store.savePlan({
      date: '2026-11-30',
      brief: '第二天',
      source: 'model',
      items: next.draft.items,
    });
    let stages = f.store.stagesFor(goal.id);
    assert.equal(stages.length, 1, '阶段没有被覆盖或重复插入');
    assert.equal(stages[0]?.id, stage.id);
    assert.equal(stages[0]?.title, '只读结构');

    // 仍可编辑：改标题/结束日，快照里也能看到。
    f.store.updateStage({ id: stage.id, title: '只读结构（改）', endDate: '2027-01-15' });
    const snapshot = f.store.snapshot('2026-12-01');
    assert.equal(snapshot.stages.find((entry) => entry.id === stage.id)?.title, '只读结构（改）');
    assert.equal(f.store.currentStage(goal.id, '2026-12-01')?.endDate, '2027-01-15');

    // 过期只是标 done，不删除；下次仍能显示并继续编辑。
    f.store.advanceStages('2027-02-01');
    stages = f.store.stagesFor(goal.id);
    assert.equal(stages.length, 1);
    assert.equal(stages[0]?.status, 'done');
    assert.equal(f.store.snapshot('2027-02-01').stages.length, 1);
    f.store.updateStage({ id: stage.id, title: '只读结构（已结束但还能改）' });
    assert.equal(f.store.getStage(stage.id)?.title, '只读结构（已结束但还能改）');
  } finally {
    f.close();
  }
});

test('阶段：没分阶段的目标可以在保存计划时一起建阶段并回填 stageId', () => {
  const f = fixture();
  try {
    const goal = goalOf(f.store, '三个月内读完一篇学术文章');
    const { draft } = normalizePlanDraft(
      {
        brief: '先只看结构',
        items: [{ title: '读引言结构', goalId: goal.id, conditionType: 'manual' }],
        stages: [
          {
            goalId: goal.id,
            title: '只读结构',
            focus: '不逐字翻译',
            startDate: '2026-11-29',
            endDate: '2026-12-31',
          },
          {
            goalId: goal.id,
            title: '精读段落',
            focus: '每段一句话',
            startDate: '2027-01-01',
            endDate: '2027-01-31',
          },
        ],
      },
      f.store.goals(),
      '2026-11-29',
      { stages: [], capacity: capacityOf([]) },
    );
    assert.equal(draft.items[0]?.stageId, `new:${goal.id}`);
    assert.equal(draft.stages?.length, 2);
    const saved = f.store.savePlan({ ...draft, date: '2026-11-29' });
    const stages = f.store.stagesFor(goal.id);
    assert.equal(stages.length, 2);
    assert.equal(saved.items[0]?.stageId, stages[0]!.id);
  } finally {
    f.close();
  }
});

test('AI 直接分阶段：只出草稿，确认后写入，已有阶段不覆盖', async () => {
  const goal: PlanGoal = {
    id: 'g1',
    title: '一个月内把未命名小说推进到告白',
    why: '把主线推到关键节点',
    horizon: '这个月',
    status: 'active',
    source: 'chat',
    createdAt: '',
    updatedAt: '',
  };
  let prompt = '';
  const today = planDateKey();
  const stage1End = shiftDateKey(today, 16);
  const stage2Start = shiftDateKey(today, 17);
  const stage2End = shiftDateKey(today, 41);
  const stage3Start = shiftDateKey(today, 42);
  const stage3End = shiftDateKey(today, 62);
  const draft = await generateStageDraft(goal, [], {
    complete: async (_key, messages) => {
      prompt = messages.map((message) => message.content).join('\n');
      return JSON.stringify({
        stages: [
          {
            goalId: 'g1',
            title: '定告白场景',
            focus: '确定告白发生的地点、时间和在场人',
            startDate: today,
            endDate: stage1End,
          },
          {
            goalId: 'g1',
            title: '铺情绪线',
            focus: '从误会到松动，安排三次情绪转折',
            startDate: stage2Start,
            endDate: stage2End,
          },
          {
            goalId: 'g1',
            title: '写告白正文',
            focus: '完成告白场景并读一遍顺不顺',
            startDate: stage3Start,
            endDate: stage3End,
          },
        ],
      });
    },
    resolveKey: () => ({ key: 'test-key' }),
    isDemoMode: () => false,
    budgetBlocked: () => false,
  });
  assert.match(prompt, /一个月内把未命名小说推进到告白/);
  assert.equal(draft.goalId, 'g1');
  assert.equal(draft.stages.length, 3);
  assert.equal(draft.stages[0]?.startDate, today);

  const f = fixture();
  try {
    const storedGoal = goalOf(f.store, goal.title);
    const stages = draft.stages.map((stage) => ({ ...stage, goalId: storedGoal.id }));
    const created = f.store.addStages(storedGoal.id, stages);
    assert.equal(created.length, 3);
    assert.equal(f.store.stagesFor(storedGoal.id).length, 3);
    assert.equal(f.store.snapshot(today).stages.length, 3);
    assert.throws(
      () => f.store.addStages(storedGoal.id, stages),
      /已经有阶段/,
      '有 active 阶段时不能再覆盖/追加',
    );
    assert.equal(f.store.stagesFor(storedGoal.id).length, 3);
  } finally {
    f.close();
  }
});

test('重新安排只替换未完成；已完成留在当天归档', () => {
  const f = fixture();
  try {
    const goal = goalOf(f.store);
    f.store.savePlan({
      date: '2026-11-30',
      brief: '从昨天顺延',
      source: 'manual',
      items: [
        { title: '已完成的顺手事', goalId: goal.id, conditionType: 'manual', conditionTarget: 0 },
        { title: '没做完的事', goalId: goal.id, conditionType: 'manual', conditionTarget: 0 },
      ],
    });
    const before = f.store.getPlan('2026-11-30')!;
    const done = before.items.find((item) => item.title === '已完成的顺手事')!;
    f.store.completeItem(done.id, 'manual');

    f.store.savePlan({
      date: '2026-11-30',
      brief: '重新安排',
      source: 'manual',
      items: [
        { title: '新安排的事', goalId: goal.id, conditionType: 'manual', conditionTarget: 0 },
      ],
    });
    const after = f.store.getPlan('2026-11-30')!;
    const titles = after.items.map((item) => item.title);
    assert.ok(titles.includes('已完成的顺手事'), '已完成的任务不能被重新安排删掉');
    assert.ok(titles.includes('新安排的事'));
    assert.equal(titles.includes('没做完的事'), false, '未完成的任务被新计划替换');
    assert.equal(
      after.items.find((item) => item.title === '已完成的顺手事')?.status,
      'done',
    );
    assert.equal(after.brief, '重新安排');
  } finally {
    f.close();
  }
});

test('昨天已完成的计划保留在最近归档，不显示今天的未完成', () => {
  const f = fixture();
  try {
    const today = planDateKey();
    const yesterday = shiftDateKey(today, -1);
    const older = shiftDateKey(today, -10);
    f.store.savePlan({
      date: yesterday,
      brief: '昨天',
      source: 'manual',
      items: [{ title: '昨天完成的事', conditionType: 'manual', conditionTarget: 0 }],
    });
    const yesterdayItem = f.store.getPlan(yesterday)!.items[0]!;
    f.store.completeItem(yesterdayItem.id, 'manual');

    f.store.savePlan({
      date: older,
      brief: '更早',
      source: 'manual',
      items: [{ title: '更早完成的事', conditionType: 'manual', conditionTarget: 0 }],
    });
    f.store.completeItem(f.store.getPlan(older)!.items[0]!.id, 'manual');

    f.store.savePlan({
      date: today,
      brief: '今天',
      source: 'manual',
      items: [{ title: '今天还没做的事', conditionType: 'manual', conditionTarget: 0 }],
    });

    const snapshot = f.store.snapshot(today);
    assert.ok(
      snapshot.archive.some((item) => item.title === '昨天完成的事'),
      '昨天的完成记录在最近归档里',
    );
    assert.equal(
      snapshot.archive.some((item) => item.title === '更早完成的事'),
      false,
      '超过 7 天不进最近归档，但数据仍在库里',
    );
    assert.equal(
      snapshot.archive.some((item) => item.title === '今天还没做的事'),
      false,
      '今天的未完成不在历史归档里',
    );
    assert.equal(snapshot.plan?.items[0]?.status, 'open');
  } finally {
    f.close();
  }
});

test('AI 生成：提示词带真实容量，做不到的任务被拦下并写原因', async () => {
  const goal: PlanGoal = {
    id: 'g1',
    title: '过完 N5 常用词',
    why: '',
    horizon: '三个月内',
    status: 'active',
    source: 'chat',
    createdAt: '',
    updatedAt: '',
  };
  let prompt = '';
  const draft = await generatePlanDraft(
    { availableMinutes: 60 },
    {
      goals: [goal],
      stages: [],
      capacity: capacityOf([deck()]),
      calendarLines: [],
      taskLines: [],
      existing: [],
      now: new Date('2026-11-29T06:00:00'),
    },
    {
      complete: async (_key, messages) => {
        prompt = messages.map((message) => message.content).join('\n');
        return JSON.stringify({
          brief: '今天先过 N5',
          items: [
            {
              title: '复习 30 张 N5 常用词卡片',
              goalId: 'g1',
              conditionType: 'language_reviews',
              conditionTarget: 30,
              conditionDeck: 'ja-n5',
            },
            {
              title: '复习 5 张 N5 已学词卡',
              goalId: 'g1',
              conditionType: 'language_reviews',
              conditionTarget: 5,
              conditionDeck: 'ja-n5',
            },
            { title: '整理书桌', goalId: 'g1', conditionType: 'manual', conditionTarget: 0 },
          ],
          stages: [
            {
              goalId: 'g1',
              title: '只学常用词',
              focus: '每天 3 个新词',
              startDate: '2026-11-29',
              endDate: '2026-12-31',
            },
          ],
        });
      },
      resolveKey: () => ({ key: 'test-key' }),
      isDemoMode: () => false,
      budgetBlocked: () => false,
    },
  );
  assert.match(prompt, /今天这组新词 3 个（第二组/);
  assert.match(prompt, /还剩 3 张没学/);
  assert.equal(draft.items.length, 2);
  assert.equal(draft.items.some((item) => item.title.includes('30 张')), false);
  assert.match((draft.warnings ?? []).join('\n'), /30/);
  assert.equal(draft.stages?.length, 1);
});

test('跨天历史：按范围只读返回，含未完成，日期有上限', () => {
  const f = fixture();
  try {
    const today = planDateKey();
    const yesterday = shiftDateKey(today, -1);
    f.store.savePlan({
      date: yesterday,
      brief: '昨天',
      source: 'manual',
      items: [
        { title: '昨天完成的事', conditionType: 'manual', conditionTarget: 0 },
        { title: '昨天没做完的事', conditionType: 'manual', conditionTarget: 0 },
      ],
    });
    const items = f.store.getPlan(yesterday)!.items;
    f.store.completeItem(items[0]!.id);
    const history = f.store.history(shiftDateKey(today, -7), yesterday);
    assert.equal(history.length, 2);
    assert.equal(history[0]?.status, 'done');
    assert.equal(history[1]?.status, 'open');
    // 只读：查完状态不变，也没被搬到今天。
    const after = f.store.getPlan(yesterday)!.items;
    assert.equal(after.filter((item) => item.status === 'open').length, 1);
    assert.throws(() => f.store.history(yesterday, shiftDateKey(today, 1)), /今天以前/);
    assert.throws(() => f.store.history(yesterday, shiftDateKey(today, -30)), /开始日期/);
    assert.throws(() => f.store.history(shiftDateKey(today, -200), today), /180/);
    assert.throws(() => f.store.history('bad', today), /YYYY-MM-DD/);
  } finally {
    f.close();
  }
});

test('阶段都结束后可以接着分：从最后一个结束日之后开始', async () => {
  const f = fixture();
  try {
    const today = planDateKey();
    const goal = f.store.addGoal({ title: '把小说推进到告白', horizon: 'month' }, 'manual');
    const firstStage = f.store.addStage({
      goalId: goal.id,
      title: '梳理人物关系',
      focus: '写大纲',
      startDate: shiftDateKey(today, -20),
      endDate: shiftDateKey(today, -1),
    });
    f.store.setStageStatus(firstStage.id, 'done');

    let prompt = '';
    const draft = await generateStageDraft(goal, f.store.stagesFor(goal.id), {
      complete: async (_key, messages) => {
        prompt = messages.map((message) => message.content).join('\n');
        return JSON.stringify({
          stages: [
            {
              goalId: goal.id,
              title: '铺情绪线',
              focus: '安排三次转折',
              startDate: today,
              endDate: shiftDateKey(today, 20),
            },
            {
              goalId: goal.id,
              title: '写告白正文',
              focus: '写完读一遍',
              startDate: shiftDateKey(today, 21),
              endDate: shiftDateKey(today, 40),
            },
          ],
        });
      },
      resolveKey: () => ({ key: 'test-key' }),
      isDemoMode: () => false,
      budgetBlocked: () => false,
    });
    assert.match(prompt, /已有阶段到/);
    assert.match(prompt, /新阶段最早开始日/);
    assert.equal(draft.stages[0]?.startDate, today);
    assert.equal(draft.stages.length, 2);

    const created = f.store.addStages(goal.id, draft.stages);
    assert.equal(created.length, 2);
    const stages = f.store.stagesFor(goal.id);
    assert.equal(stages.length, 3, '旧 done 阶段保留，新阶段接在后面');
    assert.equal(stages[0]?.status, 'done');
    assert.equal(stages[1]?.title, '铺情绪线');
  } finally {
    f.close();
  }
});

test('重新安排不会把今天已完成的待办再加一遍', () => {
  const f = fixture();
  try {
    const date = planDateKey();
    const saved = f.store.savePlan({
      date,
      brief: '第一次',
      source: 'manual',
      items: [{ title: '记录今晚入睡时间', conditionType: 'manual', conditionTarget: 0 }],
    });
    f.store.completeItem(saved.items[0]!.id, 'manual');

    f.store.savePlan({
      date,
      brief: '重新安排',
      source: 'manual',
      items: [
        { title: '记录今晚入睡时间', conditionType: 'manual', conditionTarget: 0 },
        { title: '读一篇论文', conditionType: 'manual', conditionTarget: 0 },
      ],
    });
    const items = f.store.getPlan(date)!.items;
    assert.equal(items.filter((item) => item.title === '记录今晚入睡时间').length, 1);
    assert.equal(items.find((item) => item.title === '记录今晚入睡时间')?.status, 'done');
    assert.equal(items.some((item) => item.title === '读一篇论文' && item.status === 'open'), true);

    // 全是已经完成过的条目：直接拒绝，不把今天的计划清空。
    assert.throws(
      () =>
        f.store.savePlan({
          date,
          brief: '全重复',
          source: 'manual',
          items: [{ title: '记录今晚入睡时间', conditionType: 'manual', conditionTarget: 0 }],
        }),
      /已经完成/,
    );
  } finally {
    f.close();
  }
});

test('专注待办按自己的归属判定，不再拿当天总分钟互借', () => {
  const f = fixture();
  try {
    const saved = f.store.savePlan({
      date: planDateKey(),
      brief: '两条专注',
      source: 'manual',
      items: [
        { title: '写大纲', conditionType: 'focus_minutes', conditionTarget: 30 },
        { title: '读论文', conditionType: 'focus_minutes', conditionTarget: 20 },
      ],
    });
    const [outline, paper] = saved.items;
    assert.ok(outline && paper);

    // 当天总专注 35 分钟，全部归属“写大纲”：读论文不能被顺手勾掉。
    f.setFacts({ focusMinutes: 35, focusByPlanItem: { [outline.id]: 35 * 60 } });
    let snap = f.store.snapshot();
    assert.equal(snap.plan?.items.find((item) => item.id === outline.id)?.status, 'done');
    assert.equal(snap.plan?.items.find((item) => item.id === paper.id)?.status, 'open');
    assert.equal(snap.progress.byItem?.[outline.id], 35);
    assert.equal(snap.progress.byItem?.[paper.id], 0);

    // 只有这段属于读论文才勾它。
    f.setFacts({
      focusMinutes: 55,
      focusByPlanItem: { [outline.id]: 35 * 60, [paper.id]: 20 * 60 },
    });
    snap = f.store.snapshot();
    assert.equal(snap.plan?.items.find((item) => item.id === paper.id)?.status, 'done');
    assert.equal(snap.progress.byItem?.[paper.id], 20);
  } finally {
    f.close();
  }
});


