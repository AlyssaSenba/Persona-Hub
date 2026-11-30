import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { PlanDraft, PlanToday } from '@shared/types';
import { TodayPlanPanel } from '../../src/renderer/src/components/TodayPlanPanel';

const capacity = {
  date: '2026-11-29',
  focusMinutes: 10,
  languageReviews: 0,
  languageNew: 0,
  languages: [
    {
      deckId: 'ja-n5',
      name: '日语 N5',
      language: 'ja' as const,
      total: 674,
      learned: 5,
      due: 0,
      newCount: 663,
      todayReviewed: 0,
      todayNew: 0,
      todayDue: 0,
      todayNewPlanned: 7,
      reviewRoom: 5,
      newRoom: 7,
      newGroupNo: 1,
      newGroupLabel: '第一组',
      newGroupTotal: 8,
      newGroupRemaining: 7,
      reviewGroups: [
        {
          number: 1,
          label: '第一组',
          total: 8,
          learned: 1,
          due: 0,
          todayReviewed: 0,
        },
        {
          number: 2,
          label: '第二组',
          total: 10,
          learned: 10,
          due: 0,
          todayReviewed: 0,
        },
      ],
    },
  ],
  recent: { days: 7, done: 3, total: 9, rolled: 1 },
  serverNow: '2026-11-29T06:00:00.000Z',
};

const snapshot: PlanToday = {
  date: '2026-11-29',
  goals: [
    {
      id: 'g1',
      title: '过完 N5 常用词，能读懂短句',
      why: '日语基础',
      horizon: '三个月内',
      status: 'active',
      source: 'chat',
      createdAt: '2026-11-20T00:00:00.000Z',
      updatedAt: '2026-11-20T00:00:00.000Z',
    },
    {
      id: 'g2',
      title: '三个月内独立读完一篇学术文章',
      why: '',
      horizon: '三个月内',
      status: 'active',
      source: 'chat',
      createdAt: '2026-11-20T00:00:00.000Z',
      updatedAt: '2026-11-20T00:00:00.000Z',
    },
  ],
  stages: [
    {
      id: 's1',
      goalId: 'g2',
      index: 0,
      title: '只读结构',
      focus: '不逐字翻译',
      startDate: '2026-11-01',
      endDate: '2026-12-31',
      status: 'active',
      createdAt: '',
      updatedAt: '',
    },
    {
      id: 's2',
      goalId: 'g2',
      index: 1,
      title: '精读段落',
      focus: '每段一句概括',
      startDate: '2027-01-01',
      endDate: '2027-01-31',
      status: 'active',
      createdAt: '',
      updatedAt: '',
    },
  ],
  plan: null,
  progress: {
    focusMinutes: 10,
    languageReviews: 0,
    languageNew: 0,
    byDeck: { 'ja-n5': { reviewed: 0, newWords: 0 } },
  },
  capacity,
  archive: [],
  serverNow: '2026-11-29T06:00:00.000Z',
};

const draft: PlanDraft = {
  date: '2026-11-29',
  brief: '今天按真实容量练 N5 和学术阅读。',
  source: 'model',
  warnings: [
    '「复习 30 张 N5 常用词卡片」不成立：日语 N5 第二组一共 10 张，复习往期是整组复习，AI 写的 30 张不成立，已移除。',
  ],
  capacity,
  items: [
    {
      title: '复习第二组（10 张）',
      goalId: 'g1',
      conditionType: 'language_reviews',
      conditionTarget: 10,
      conditionDeck: 'ja-n5',
      conditionGroup: 2,
      basis:
        '日语 N5 第二组（共 10 张，已学 10，今天到期 0，今天已复习 0）；复习往期是整组复习',
    },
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
};

let lab: Record<string, ReturnType<typeof vi.fn>>;

beforeEach(() => {
  vi.clearAllMocks();
  lab = {
    getPlanToday: vi.fn(async () => snapshot),
    generatePlan: vi.fn(async () => draft),
    confirmPlan: vi.fn(async () => snapshot),
    createPlanStage: vi.fn(async () => snapshot),
    deletePlanStage: vi.fn(async () => snapshot),
    setPlanStageStatus: vi.fn(async () => snapshot),
    generatePlanStages: vi.fn(async () => ({
      goalId: 'g1',
      stages: [
        {
          goalId: 'g1',
          title: '先定告白场景',
          focus: '确定地点、时间和在场人',
          startDate: '2026-11-29',
          endDate: '2026-12-15',
        },
        {
          goalId: 'g1',
          title: '铺情绪线',
          focus: '安排三次转折',
          startDate: '2026-12-16',
          endDate: '2027-01-31',
        },
      ],
      warnings: [],
    })),
    savePlanStages: vi.fn(async () => snapshot),
  };
  Object.defineProperty(window, 'lab', { value: lab, configurable: true });
});

function renderPanel() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: 0, gcTime: 0 } } });
  render(
    <QueryClientProvider client={client}>
      <TodayPlanPanel onNotice={vi.fn()} />
    </QueryClientProvider>,
  );
}

describe('TodayPlanPanel', () => {
  it('显示服务端真实容量与当前阶段，而不是让模型自述', async () => {
    renderPanel();
    expect(await screen.findByText('AI 这次能看到的真实情况（服务端统计）')).toBeTruthy();
    expect(screen.getByText(/已学 5 张，到期 0 张；今天这组新词 7 个（第一组/)).toBeTruthy();    expect(screen.getByText(/第一组（共 8 张，已学 1/)).toBeTruthy();
    expect(screen.getByText(/过去 7 天计划：完成 3\/9 条，顺延 1 次/)).toBeTruthy();
    expect(screen.getByText(/第 1\/2 阶段「只读结构」/)).toBeTruthy();
  });

  it('展开阶段后可以看阶段列表并加阶段', async () => {
    renderPanel();
    const buttons = await screen.findAllByRole('button', { name: '阶段' });
    fireEvent.click(buttons[0]!);
    expect(await screen.findByText(/第 1 阶段 · 只读结构/)).toBeTruthy();
    expect(screen.getByPlaceholderText('阶段名，例如：只读结构、不逐字翻译')).toBeTruthy();
  });

  it('生成的草稿显示真实依据和被拦下的原因', async () => {
    renderPanel();
    fireEvent.click(await screen.findByRole('button', { name: '让 AI 安排今天' }));
    await waitFor(() => expect(lab.generatePlan).toHaveBeenCalled());
    expect(await screen.findByText(/不成立：日语 N5 第二组一共 10 张/)).toBeTruthy();
    expect(screen.getByText(/依据：日语 N5 第二组（共 10 张/)).toBeTruthy();
    expect(screen.getByText(/怎么完成：去「外语」→「练习」/)).toBeTruthy();
    expect(screen.getByText('AI 建议把目标拆成这些阶段（可以直接改，保存计划时一起保存）')).toBeTruthy();
  });

  it('草稿里的阶段建议可以直接改，保存时带上改后的值', async () => {
    renderPanel();
    fireEvent.click(await screen.findByRole('button', { name: '让 AI 安排今天' }));
    const titleInput = await screen.findByDisplayValue('只学常用词');
    fireEvent.change(titleInput, { target: { value: '只学高频词' } });
    fireEvent.change(screen.getByDisplayValue('2026-12-31'), {
      target: { value: '2027-01-15' },
    });
    fireEvent.click(screen.getByRole('button', { name: '保存这份计划' }));
    await waitFor(() => expect(lab.confirmPlan).toHaveBeenCalled());
    const sent = lab.confirmPlan.mock.calls[0]?.[0] as PlanDraft;
    expect(sent.stages?.[0]?.title).toBe('只学高频词');
    expect(sent.stages?.[0]?.endDate).toBe('2027-01-15');
  });

  it('没有阶段的目标可以用 AI 直接分，改完再保存', async () => {
    renderPanel();
    fireEvent.click(await screen.findByRole('button', { name: '分阶段' }));
    fireEvent.click(await screen.findByRole('button', { name: 'AI 直接分' }));
    const titleInput = await screen.findByDisplayValue('先定告白场景');
    fireEvent.change(titleInput, { target: { value: '先定告白地点' } });
    fireEvent.click(screen.getByRole('button', { name: '保存这些阶段' }));
    await waitFor(() => expect(lab.savePlanStages).toHaveBeenCalled());
    const [goalId, stages] = lab.savePlanStages.mock.calls[0] as [
      string,
      Array<{ title: string }>,
    ];
    expect(goalId).toBe('g1');
    expect(stages[0]?.title).toBe('先定告白地点');
  });

  it('已完成的任务在“已归档”段显示，不和未完成混在一起', async () => {
    lab.getPlanToday = vi.fn(async () => ({
      ...snapshot,
      plan: {
        date: '2026-11-29',
        brief: '从昨天顺延',
        createdAt: '2026-11-29T00:00:00.000Z',
        updatedAt: '2026-11-29T00:00:00.000Z',
        items: [
          {
            id: 'open-1',
            date: '2026-11-29',
            title: '新安排的事',
            notes: '',
            conditionType: 'manual' as const,
            conditionTarget: 0,
            status: 'open' as const,
            rolloverCount: 0,
            createdAt: '',
            updatedAt: '',
          },
          {
            id: 'done-1',
            date: '2026-11-29',
            title: '睡前记录今天的入睡时间',
            notes: '',
            conditionType: 'manual' as const,
            conditionTarget: 0,
            status: 'done' as const,
            completionSource: 'manual' as const,
            rolloverCount: 1,
            createdAt: '',
            updatedAt: '',
          },
        ],
      },
    }));
    renderPanel();
    expect(await screen.findByText(/已完成 \/ 已归档（1）/)).toBeTruthy();
    expect(screen.getByText('新安排的事')).toBeTruthy();
    expect(screen.getByText('睡前记录今天的入睡时间')).toBeTruthy();
  });

  it('昨天已完成的计划在“最近完成”归档里，带日期', async () => {
    lab.getPlanToday = vi.fn(async () => ({
      ...snapshot,
      archive: [
        {
          id: 'yesterday-1',
          date: '2026-11-29',
          title: '昨天完成的事',
          notes: '',
          conditionType: 'manual' as const,
          conditionTarget: 0,
          status: 'done' as const,
          completionSource: 'manual' as const,
          rolloverCount: 0,
          createdAt: '',
          updatedAt: '',
        },
      ],
    }));
    renderPanel();
    expect(await screen.findByText(/最近完成 \/ 已归档（过去 7 天） 1/)).toBeTruthy();
    expect(screen.getByText('昨天完成的事')).toBeTruthy();
    expect(screen.getByText('11月29日')).toBeTruthy();
  });

  it('新词待办按当时那一组显示，不跟着今天的新组改名', async () => {
    lab.getPlanToday = vi.fn(async () => ({
      ...snapshot,
      capacity: {
        ...capacity,
        languages: [
          {
            ...capacity.languages[0]!,
            // 今天已经推进到第三组；待办记的是第一组。
            newGroupNo: 3,
            newGroupLabel: '第三组',
            reviewGroups: [
              { number: 1, label: '第一组', total: 8, learned: 8, due: 0, todayReviewed: 7 },
              { number: 2, label: '第二组', total: 10, learned: 10, due: 0, todayReviewed: 0 },
            ],
          },
        ],
      },
      plan: {
        date: '2026-11-29',
        brief: '背第一组',
        createdAt: '',
        updatedAt: '',
        items: [
          {
            id: 'ja-1',
            date: '2026-11-29',
            title: '背第一组（7 个）',
            notes: '',
            conditionType: 'language_new' as const,
            conditionTarget: 7,
            conditionDeck: 'ja-n5',
            conditionGroup: 1,
            status: 'done' as const,
            completionSource: 'auto' as const,
            rolloverCount: 0,
            createdAt: '',
            updatedAt: '',
          },
        ],
      },
    }));
    renderPanel();
    expect(await screen.findByText(/日语 N5 第一组 新词 ≥ 7 个/)).toBeTruthy();
    expect(screen.queryByText(/日语 N5 第三组 新词/)).toBeNull();
  });

  it('专注待办显示自己归属的分钟，不是当天总专注', async () => {
    lab.getPlanToday = vi.fn(async () => ({
      ...snapshot,
      progress: { ...snapshot.progress, focusMinutes: 55, byItem: { 'focus-1': 12 } },
      plan: {
        date: '2026-11-29',
        brief: '写大纲',
        createdAt: '',
        updatedAt: '',
        items: [
          {
            id: 'focus-1',
            date: '2026-11-29',
            title: '写大纲',
            notes: '',
            conditionType: 'focus_minutes' as const,
            conditionTarget: 30,
            status: 'open' as const,
            rolloverCount: 0,
            createdAt: '',
            updatedAt: '',
          },
        ],
      },
    }));
    renderPanel();
    expect(await screen.findByText(/专注 ≥ 30 分钟 · 12\/30/)).toBeTruthy();
    expect(screen.getByText(/怎么完成：去「专注」→「绑定任务」里选「今日专注待办/)).toBeTruthy();
  });

  it('阶段都结束的目标仍能 AI 直接分，并提示从结束日之后开始', async () => {
    lab.getPlanToday = vi.fn(async () => ({
      ...snapshot,
      stages: [
        {
          id: 's0',
          goalId: 'g1',
          index: 0,
          title: '先学常用词',
          focus: '每天 3 个',
          startDate: '2026-11-01',
          endDate: '2026-11-20',
          status: 'done' as const,
          createdAt: '',
          updatedAt: '',
        },
      ],
    }));
    renderPanel();
    fireEvent.click(await screen.findByRole('button', { name: '阶段' }));
    expect(await screen.findByText(/已有阶段都结束了。可以从 2026-11-20 之后/)).toBeTruthy();
    expect(screen.getByRole('button', { name: 'AI 直接分' })).toBeTruthy();
  });

  it('已归档段可以收起再展开，完成记录不被删掉', async () => {
    lab.getPlanToday = vi.fn(async () => ({
      ...snapshot,
      plan: {
        date: '2026-11-29',
        brief: '今天',
        createdAt: '',
        updatedAt: '',
        items: [
          {
            id: 'open-1',
            date: '2026-11-29',
            title: '新安排的事',
            notes: '',
            conditionType: 'manual' as const,
            conditionTarget: 0,
            status: 'open' as const,
            rolloverCount: 0,
            createdAt: '',
            updatedAt: '',
          },
          {
            id: 'done-1',
            date: '2026-11-29',
            title: '已经做完的事',
            notes: '',
            conditionType: 'manual' as const,
            conditionTarget: 0,
            status: 'done' as const,
            completionSource: 'manual' as const,
            rolloverCount: 0,
            createdAt: '',
            updatedAt: '',
          },
        ],
      },
    }));
    renderPanel();
    expect(await screen.findByText('已经做完的事')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: '收起' }));
    expect(screen.queryByText('已经做完的事')).toBeNull();
    expect(screen.getByText(/已收起/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: '展开' }));
    expect(await screen.findByText('已经做完的事')).toBeTruthy();
  });

  it('可以按日期范围查更早的计划记录', async () => {
    lab.getPlanHistory = vi.fn(async () => [
      {
        id: 'old-1',
        date: '2026-11-20',
        title: '更早完成的事',
        notes: '',
        conditionType: 'manual' as const,
        conditionTarget: 0,
        status: 'done' as const,
        completionSource: 'manual' as const,
        rolloverCount: 0,
        createdAt: '',
        updatedAt: '',
      },
    ]);
    renderPanel();
    expect(await screen.findByText('查更早的计划记录')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: '查询' }));
    await waitFor(() => expect(lab.getPlanHistory).toHaveBeenCalled());
    expect(await screen.findByText('更早完成的事')).toBeTruthy();
    expect(screen.getByText('11月20日')).toBeTruthy();
  });
});
