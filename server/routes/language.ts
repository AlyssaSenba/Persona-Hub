import { randomUUID } from 'node:crypto';
import type http from 'node:http';
import type {
  LanguageAddInput,
  LanguageId,
  LanguageListeningAttempt,
  LanguageQueueMode,
  LanguageRating,
  LanguageSettings,
  LanguageUnderstanding,
} from '../../src/shared/types.ts';
import { PHRASEBANK_WORDS } from '../decks/phrasebank.ts';
import type { LanguageStore } from '../language-store.ts';
import { checkListeningDrill, listListeningDrills } from '../language-listening.ts';
import { json } from '../http.ts';
import { LanguageReviewSchema } from '../schemas.ts';
import { parseBody } from '../validation.ts';
import { xlsxToTsv } from '../xlsx.ts';

export interface LanguageRouteContext {
  languageStore: LanguageStore;
  readBody: (req: http.IncomingMessage) => Promise<unknown>;
}

/**
 * 外语里“纯本地状态”的路由：词表/队列/复习/导入/材料/听力仿真。
 * 需要模型的（输出批改、阅读生成、写作反馈）仍留在 index.mts，等下一批再拆。
 */
export async function handleLanguageStoreRoute(
  ctx: LanguageRouteContext,
  req: http.IncomingMessage,
  res: http.ServerResponse,
  url: URL,
): Promise<boolean> {
  const method = req.method ?? 'GET';
  const p = url.pathname;
  const store = ctx.languageStore;
  if (!p.startsWith('/api/language')) return false;

  if (method === 'GET' && p === '/api/language') {
    json(res, 200, store.snapshot());
    return true;
  }
  if (method === 'GET' && p === '/api/language/phrasebank') {
    json(res, 200, {
      phrases: PHRASEBANK_WORDS.map((word) => ({
        id: word.lemma,
        section: word.tags[1] ?? 'Academic',
        fn: word.tags[2] ?? '',
        cue: word.meaning,
        pattern: word.lemma,
        example: word.example,
      })),
    });
    return true;
  }
  if (method === 'GET' && p === '/api/language/state') {
    const now = new Date();
    const snapshot = store.snapshot(now);
    json(res, 200, {
      ...snapshot,
      queue: store.queue(now, 'due'),
      groups: store.groups(now),
      today: store.today(now),
      cards: store.listCards('', snapshot.settings.deck),
      serverNow: now.toISOString(),
    });
    return true;
  }
  if (method === 'POST' && p === '/api/language/settings') {
    const input = (await ctx.readBody(req)) as LanguageSettings;
    try {
      store.saveSettings({ ...input, configured: true });
      json(res, 200, store.snapshot());
    } catch (error) {
      json(res, 400, { error: error instanceof Error ? error.message : String(error) });
    }
    return true;
  }
  if (method === 'GET' && p === '/api/language/queue') {
    const now = new Date();
    const rawMode = url.searchParams.get('mode') ?? 'due';
    const mode: LanguageQueueMode =
      rawMode === 'extra' || rawMode === 'review' || rawMode === 'weak' || rawMode === 'learning'
        ? rawMode
        : 'due';
    const rawGroup = Number(url.searchParams.get('group'));
    const group = Number.isFinite(rawGroup) && rawGroup > 0 ? rawGroup : undefined;
    const deck = url.searchParams.get('deck') ?? undefined;
    json(res, 200, {
      cards: store.queue(now, mode, group, deck),
      stats: store.stats(now, deck),
      serverNow: now.toISOString(),
    });
    return true;
  }
  if (method === 'GET' && p === '/api/language/groups') {
    json(res, 200, { groups: store.groups(), serverNow: new Date().toISOString() });
    return true;
  }
  if (method === 'GET' && p === '/api/language/plan') {
    const now = new Date();
    json(res, 200, store.plan(now));
    return true;
  }
  if (method === 'GET' && p === '/api/language/plan/session') {
    const now = new Date();
    const kind = url.searchParams.get('kind');
    if (kind !== 'review' && kind !== 'new' && kind !== 'course') {
      json(res, 400, { error: 'kind 只能是 review / new / course。' });
      return true;
    }
    json(res, 200, store.planSession(now, kind));
    return true;
  }
  if (method === 'POST' && p === '/api/language/decks/plan') {
    const input = (await ctx.readBody(req)) as { id?: unknown; state?: unknown; weight?: unknown };
    try {
      json(res, 200, { snapshot: store.setDeckPlan(input) });
    } catch (error) {
      json(res, 400, { error: error instanceof Error ? error.message : String(error) });
    }
    return true;
  }
  if (method === 'POST' && p === '/api/language/review') {
    const input = parseBody<{ cardId: string; rating: LanguageRating }>(
      LanguageReviewSchema,
      await ctx.readBody(req),
    );
    try {
      json(res, 200, store.review(input.cardId, input.rating));
    } catch (error) {
      json(res, 400, { error: error instanceof Error ? error.message : String(error) });
    }
    return true;
  }
  if (method === 'POST' && p === '/api/language/add') {
    const input = (await ctx.readBody(req)) as LanguageAddInput;
    try {
      store.addWord(input);
      json(res, 200, store.snapshot());
    } catch (error) {
      json(res, 400, { error: error instanceof Error ? error.message : String(error) });
    }
    return true;
  }
  if (method === 'POST' && p === '/api/language/import') {
    const input = (await ctx.readBody(req)) as { words?: unknown; text?: unknown; deck?: unknown };
    try {
      const result = store.importWords(input);
      json(res, 200, { ...result, snapshot: store.snapshot() });
    } catch (error) {
      json(res, 400, { error: error instanceof Error ? error.message : String(error) });
    }
    return true;
  }
  if (method === 'POST' && p === '/api/language/import/preview') {
    const input = (await ctx.readBody(req)) as {
      text?: unknown;
      deck?: unknown;
      file?: { name?: unknown; base64?: unknown };
    };
    try {
      let text = String(input.text ?? '');
      if (!text.trim() && input.file) {
        const name = String(input.file.name ?? '').toLowerCase();
        if (!name.endsWith('.xlsx')) {
          json(res, 400, { error: '只支持 .xlsx；.xls 请先另存为 .xlsx 或 CSV。' });
          return true;
        }
        const base64 = String(input.file.base64 ?? '');
        if (!base64) {
          json(res, 400, { error: '没有读到文件内容。' });
          return true;
        }
        if (base64.length > 4_000_000) {
          json(res, 400, { error: '这个 .xlsx 太大了（超过约 3MB）；请缩小表格或另存 CSV。' });
          return true;
        }
        const parsed = xlsxToTsv(Buffer.from(base64, 'base64'));
        text = parsed.text;
        if (parsed.truncated) {
          json(res, 400, { error: '表格超过 2000 行，请先拆分或另存 CSV 再导入。' });
          return true;
        }
      }
      if (!text.trim()) {
        json(res, 400, { error: '没有可预览的内容。' });
        return true;
      }
      json(res, 200, store.previewImport(text, input.deck ? String(input.deck) : undefined));
    } catch (error) {
      json(res, 400, { error: error instanceof Error ? error.message : String(error) });
    }
    return true;
  }
  if (method === 'POST' && p === '/api/language/decks') {
    const input = (await ctx.readBody(req)) as {
      name?: unknown;
      description?: unknown;
      language?: unknown;
    };
    try {
      const deck = store.createDeck(input);
      json(res, 200, { deck, snapshot: store.snapshot() });
    } catch (error) {
      json(res, 400, { error: error instanceof Error ? error.message : String(error) });
    }
    return true;
  }
  if (method === 'POST' && p === '/api/language/decks/update') {
    const input = (await ctx.readBody(req)) as {
      id?: unknown;
      name?: unknown;
      description?: unknown;
    };
    try {
      const deck = store.updateDeck(input);
      json(res, 200, { deck, snapshot: store.snapshot() });
    } catch (error) {
      json(res, 400, { error: error instanceof Error ? error.message : String(error) });
    }
    return true;
  }
  if (method === 'POST' && p === '/api/language/decks/delete') {
    const input = (await ctx.readBody(req)) as { id?: unknown };
    try {
      store.removeDeck(String(input.id ?? ''));
      json(res, 200, store.snapshot());
    } catch (error) {
      json(res, 400, { error: error instanceof Error ? error.message : String(error) });
    }
    return true;
  }
  if (method === 'GET' && p === '/api/language/cards') {
    const query = url.searchParams.get('query') ?? '';
    json(res, 200, {
      cards: store.listCards(query, store.settings().deck),
      serverNow: new Date().toISOString(),
    });
    return true;
  }
  if (method === 'POST' && p === '/api/language/delete') {
    const input = (await ctx.readBody(req)) as { id?: unknown };
    const id = String(input.id ?? '');
    if (!id) {
      json(res, 400, { error: '缺少词卡 id。' });
      return true;
    }
    try {
      store.removeCard(id);
      json(res, 200, store.snapshot());
    } catch (error) {
      json(res, 400, { error: error instanceof Error ? error.message : String(error) });
    }
    return true;
  }
  if (method === 'GET' && p === '/api/language/today') {
    json(res, 200, store.today());
    return true;
  }
  if (method === 'GET' && p === '/api/language/materials') {
    const language: LanguageId =
      url.searchParams.get('language') === 'ja'
        ? 'ja'
        : url.searchParams.get('language') === 'en'
          ? 'en'
          : store.settings().language;
    json(res, 200, { materials: store.materials(language) });
    return true;
  }
  if (method === 'POST' && p === '/api/language/materials/complete') {
    const input = (await ctx.readBody(req)) as {
      id?: unknown;
      understood?: unknown;
      listened?: unknown;
    };
    const hasUnderstood = input.understood !== undefined && input.understood !== null;
    const listened = input.listened === true;
    if (!hasUnderstood && !listened) {
      json(res, 400, { error: '至少要标记“听过”或理解程度。' });
      return true;
    }
    if (hasUnderstood && ![0, 1, 2].includes(Number(input.understood))) {
      json(res, 400, { error: '理解程度只能是 0/1/2。' });
      return true;
    }
    try {
      const id = String(input.id ?? '');
      let material = store.material(id);
      if (!material) throw new Error('没有找到这段材料。');
      if (listened) material = store.markListened(id);
      if (hasUnderstood) {
        material = store.markMaterial(id, Number(input.understood) as LanguageUnderstanding);
      }
      json(res, 200, { material });
    } catch (error) {
      json(res, 400, { error: error instanceof Error ? error.message : String(error) });
    }
    return true;
  }
  if (method === 'GET' && p === '/api/language/listening') {
    if (store.settings().language !== 'en') {
      json(res, 400, { error: '听力仿真只对英语词表开放。' });
      return true;
    }
    json(res, 200, {
      drills: listListeningDrills(),
      attempts: store.listListeningAttempts(10),
      serverNow: new Date().toISOString(),
    });
    return true;
  }
  if (method === 'POST' && p === '/api/language/listening/check') {
    const input = (await ctx.readBody(req)) as { drillId?: unknown; answers?: unknown };
    if (store.settings().language !== 'en') {
      json(res, 400, { error: '听力仿真只对英语词表开放。' });
      return true;
    }
    const answers =
      input.answers && typeof input.answers === 'object' && !Array.isArray(input.answers)
        ? (input.answers as Record<string, unknown>)
        : {};
    try {
      const result = checkListeningDrill(String(input.drillId ?? ''), answers);
      const attempt: LanguageListeningAttempt = {
        id: randomUUID(),
        drillId: result.drillId,
        title: result.title,
        score: result.score,
        total: result.total,
        createdAt: new Date().toISOString(),
      };
      store.saveListeningAttempt(attempt);
      json(res, 200, { result, attempt });
    } catch (error) {
      json(res, 400, { error: error instanceof Error ? error.message : String(error) });
    }
    return true;
  }

  return false;
}
