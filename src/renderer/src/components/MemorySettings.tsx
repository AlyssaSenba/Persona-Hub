import { useEffect, useState, type ReactNode } from 'react';
import type {
  ChatMessage,
  LabSettings,
  MemoryCard,
  MemoryDuplicatePair,
  MemoryEpisodeView,
  MemoryRoomOverview,
  MemorySnapshot,
} from '@shared/types';

interface Props {
  form: LabSettings;
  onFormChange: (patch: Partial<LabSettings>) => void;
}

const IGNORED_DUPLICATES_KEY = 'persona-memory-duplicate-ignored';

function loadIgnoredDuplicates(): string[] {
  try {
    const raw = localStorage.getItem(IGNORED_DUPLICATES_KEY);
    const parsed = raw ? (JSON.parse(raw) as unknown) : [];
    return Array.isArray(parsed) ? parsed.filter((item): item is string => typeof item === 'string') : [];
  } catch {
    return [];
  }
}

function saveIgnoredDuplicates(keys: string[]): void {
  try {
    localStorage.setItem(IGNORED_DUPLICATES_KEY, JSON.stringify(keys.slice(-200)));
  } catch {
    // 本地存储被禁用时只影响本次会话的“忽略”。
  }
}

function duplicateKey(pair: MemoryDuplicatePair): string {
  return [pair.a.id, pair.b.id].sort().join('|');
}

const LAYER_LABEL: Record<MemoryCard['layer'], string> = {
  core: '核心',
  episodic: '情节',
  semantic: '事实',
  sensitive: '敏感',
};

const KIND_LABEL: Record<MemoryCard['kind'], string> = {
  relationship: '关系',
  preference: '偏好',
  fact: '事实',
  habit: '习惯',
  boundary: '边界',
  goal: '目标',
};

const SPEAKER_LABEL: Record<MemoryCard['speaker'], string> = {
  user: '你说的',
  ai: '他说过',
  both: '双方',
};

const CLAIM_LABEL: Record<MemoryCard['claim'], string> = {
  fact: '事实',
  commitment: '约定',
  stance: '立场',
  exchange: '问答',
};

/** 记忆卡的“房间标签”：全局卡显示核心/关于你，rooms/* 显示房间中文名。 */
function roomLabel(namespace: string): string {
  if (namespace === 'global/core') return '核心';
  if (namespace.startsWith('global/profile')) return '关于你';
  if (namespace.startsWith('global/sensitive')) return '敏感';
  const room = namespace.startsWith('rooms/') ? namespace.slice('rooms/'.length) : '';
  const labels: Record<string, string> = {
    chat: '对话',
    focus: '专注',
    schedule: '日程',
    calendar: '日历',
    language: '外语',
    writing: '写作',
    notes: '随记',
    demo: '示例',
  };
  return labels[room] ?? (namespace || '记忆');
}

function shortTime(iso: string): string {
  const at = new Date(iso);
  if (!Number.isFinite(at.getTime())) return iso.slice(0, 10) || '时间未知';
  const pad = (value: number): string => String(value).padStart(2, '0');
  return `${at.getFullYear()}-${pad(at.getMonth() + 1)}-${pad(at.getDate())} ${pad(at.getHours())}:${pad(at.getMinutes())}`;
}

function episodeMeta(episode: MemoryEpisodeView): string {
  const bits = [
    `${shortTime(episode.startedAt)}–${shortTime(episode.endedAt)}`,
    episode.room,
    episode.summaryKind === 'model' ? '模型纪要' : '原话拼接',
  ];
  if (episode.sensitivity !== 'normal') bits.push('敏感（不注入）');
  if (episode.status === 'archived') bits.push('已归档（不注入）');
  return bits.join(' · ');
}

function meta(card: MemoryCard): string {
  const bits = [
    roomLabel(card.namespace),
    SPEAKER_LABEL[card.speaker],
    CLAIM_LABEL[card.claim],
    LAYER_LABEL[card.layer],
    KIND_LABEL[card.kind],
    `置信度 ${card.confidence.toFixed(1)}`,
  ];
  if (card.timeSource === 'write') bits.push('更早消息（查不到来源时间）');
  if (card.sensitivity !== 'normal') bits.push('敏感（不普通检索）');
  if (card.r18) bits.push('R18');
  if (card.visibility === 'hidden') bits.push('不被看见');
  return bits.join(' · ');
}

export function MemorySettings({ form, onFormChange }: Props) {
  const [snapshot, setSnapshot] = useState<MemorySnapshot | null>(null);
  const [episodes, setEpisodes] = useState<MemoryEpisodeView[]>([]);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [expandedMessages, setExpandedMessages] = useState<ChatMessage[]>([]);
  const [busyEpisode, setBusyEpisode] = useState('');
  const [pendingDeleteId, setPendingDeleteId] = useState<string | null>(null);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editText, setEditText] = useState('');
  const [showArchivedEpisodes, setShowArchivedEpisodes] = useState(false);
  const [duplicates, setDuplicates] = useState<MemoryDuplicatePair[] | null>(null);
  const [dupBusy, setDupBusy] = useState('');
  const [ignoredDuplicates, setIgnoredDuplicates] = useState<string[]>(loadIgnoredDuplicates);
  const [mergePairKey, setMergePairKey] = useState<string | null>(null);
  const [mergeText, setMergeText] = useState('');
  const [rooms, setRooms] = useState<MemoryRoomOverview[]>([]);
  const [roomsBusy, setRoomsBusy] = useState('');
  const [roomsError, setRoomsError] = useState('');
  const [expandedRoom, setExpandedRoom] = useState<string | null>(null);

  async function loadRooms(): Promise<void> {
    try {
      const result = await window.lab.getMemoryRooms();
      setRooms(result.rooms);
      setRoomsError('');
    } catch (reason) {
      setRoomsError(reason instanceof Error ? reason.message : String(reason));
    }
  }

  useEffect(() => {
    if (!form.memoryEnabled) return;
    void loadRooms();
  }, [form.memoryEnabled, snapshot?.activeCount]);

  async function summarizeRoom(room: string): Promise<void> {
    setRoomsBusy(room);
    setRoomsError('');
    try {
      const updated = await window.lab.summarizeMemoryRoom(room);
      setRooms((current) => current.map((item) => (item.room === room ? updated : item)));
      setNotice(`已更新「${updated.label}」的房间摘要。`);
    } catch (reason) {
      setRoomsError(reason instanceof Error ? reason.message : String(reason));
    } finally {
      setRoomsBusy('');
    }
  }

  async function load(): Promise<void> {
    setBusy('load');
    setError('');
    const [memoryResult, episodesResult] = await Promise.allSettled([
      window.lab.getMemory(),
      window.lab.getMemoryEpisodes(30, showArchivedEpisodes),
    ]);
    if (memoryResult.status === 'fulfilled') {
      setSnapshot(memoryResult.value);
    } else {
      setError(
        memoryResult.reason instanceof Error
          ? memoryResult.reason.message
          : String(memoryResult.reason),
      );
    }
    // 情节列表读失败不拖垮整页记忆：卡片还能看，只是列表为空。
    setEpisodes(episodesResult.status === 'fulfilled' ? episodesResult.value : []);
    setBusy('');
  }

  useEffect(() => {
    const refresh = () => void load();
    window.addEventListener('persona:tool-result', refresh);
    return () => window.removeEventListener('persona:tool-result', refresh);
  }, [showArchivedEpisodes]);

  async function toggleEpisode(episode: MemoryEpisodeView): Promise<void> {
    if (expandedId === episode.id) {
      setExpandedId(null);
      setExpandedMessages([]);
      return;
    }
    setBusyEpisode(episode.id);
    setError('');
    try {
      const data = await window.lab.getMemoryEpisodeMessages(episode.id);
      setExpandedId(episode.id);
      setExpandedMessages(data.messages);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason));
    } finally {
      setBusyEpisode('');
    }
  }

  async function removeEpisode(id: string): Promise<void> {
    if (pendingDeleteId !== id) {
      setPendingDeleteId(id);
      return;
    }
    setBusyEpisode(id);
    setError('');
    try {
      await window.lab.deleteMemoryEpisode(id);
      setEpisodes((previous) => previous.filter((episode) => episode.id !== id));
      setPendingDeleteId(null);
      if (expandedId === id) {
        setExpandedId(null);
        setExpandedMessages([]);
      }
      setNotice('已删除这条情节纪要；聊天原文仍在聊天记录/归档里。');
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason));
    } finally {
      setBusyEpisode('');
    }
  }

  async function archiveEpisode(episode: MemoryEpisodeView): Promise<void> {
    const next = episode.status === 'archived' ? 'active' : 'archived';
    setBusyEpisode(episode.id);
    setError('');
    try {
      await window.lab.setMemoryEpisodeStatus(episode.id, next);
      setEpisodes(await window.lab.getMemoryEpisodes(30, showArchivedEpisodes));
      setNotice(
        next === 'archived'
          ? '已归档这条情节：不再进提示词/背景，数据还在，可恢复。'
          : '已恢复这条情节。',
      );
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason));
    } finally {
      setBusyEpisode('');
    }
  }

  async function loadDuplicates(): Promise<void> {
    setDupBusy('load');
    setError('');
    try {
      const pairs = await window.lab.getMemoryDuplicates(0.55);
      setDuplicates(pairs.filter((pair) => !ignoredDuplicates.includes(duplicateKey(pair))));
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason));
    } finally {
      setDupBusy('');
    }
  }

  function ignoreDuplicate(pair: MemoryDuplicatePair): void {
    const key = duplicateKey(pair);
    const next = [...ignoredDuplicates, key].slice(-200);
    setIgnoredDuplicates(next);
    saveIgnoredDuplicates(next);
    setDuplicates((previous) => (previous ? previous.filter((item) => duplicateKey(item) !== key) : previous));
  }

  function dropPair(pair: MemoryDuplicatePair): void {
    const key = duplicateKey(pair);
    setDuplicates((previous) => (previous ? previous.filter((item) => duplicateKey(item) !== key) : previous));
    if (mergePairKey === key) {
      setMergePairKey(null);
      setMergeText('');
    }
  }

  async function keepDuplicate(pair: MemoryDuplicatePair, keep: 'a' | 'b'): Promise<void> {
    const keepCard = keep === 'a' ? pair.a : pair.b;
    const archiveCard = keep === 'a' ? pair.b : pair.a;
    setDupBusy(duplicateKey(pair));
    setError('');
    try {
      const snapshot = await window.lab.updateMemory({ id: archiveCard.id, action: 'archive' });
      setSnapshot(snapshot);
      dropPair(pair);
      setNotice(
        `已归档「${archiveCard.text.slice(0, 24)}${archiveCard.text.length > 24 ? '…' : ''}」，保留「${keepCard.text.slice(0, 24)}${keepCard.text.length > 24 ? '…' : ''}」。`,
      );
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason));
    } finally {
      setDupBusy('');
    }
  }

  function startMerge(pair: MemoryDuplicatePair): void {
    const key = duplicateKey(pair);
    setMergePairKey(key);
    setMergeText(pair.a.text.length >= pair.b.text.length ? pair.a.text : pair.b.text);
    setDupBusy('');
  }

  async function saveMerge(pair: MemoryDuplicatePair): Promise<void> {
    const text = mergeText.trim();
    if (text.length < 2) {
      setError('合并后的内容至少要有一句完整的话。');
      return;
    }
    setDupBusy(duplicateKey(pair));
    setError('');
    try {
      await window.lab.updateMemory({ id: pair.a.id, action: 'edit', text });
      const snapshot = await window.lab.updateMemory({ id: pair.b.id, action: 'archive' });
      setSnapshot(snapshot);
      dropPair(pair);
      setNotice('已把两份合成一张（保留 A），另一张归档；可随时恢复。');
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason));
    } finally {
      setDupBusy('');
    }
  }

  useEffect(() => {
    void load();
  }, [showArchivedEpisodes]);

  async function extract(): Promise<void> {
    setBusy('extract');
    setError('');
    setNotice('');
    try {
      const result = await window.lab.extractMemory({ force: true });
      setNotice(result.message);
      setSnapshot(await window.lab.getMemory());
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason));
    } finally {
      setBusy('');
    }
  }

  async function demoEvent(): Promise<void> {
    setBusy('demo');
    setError('');
    setNotice('');
    try {
      await window.lab.demoMemoryEvent('demo 事件：专注 25 分钟');
      setNotice('已投递 demo 事件；outbox worker 约 2 秒后处理。');
      window.setTimeout(() => void load(), 2200);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason));
    } finally {
      setBusy('');
    }
  }

  async function rebuild(): Promise<void> {
    setBusy('rebuild');
    setError('');
    setNotice('');
    try {
      setSnapshot(await window.lab.rebuildMemory());
      setNotice('已按 Markdown 重建索引。');
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason));
    } finally {
      setBusy('');
    }
  }

  async function update(
    card: MemoryCard,
    action: 'approve' | 'reject' | 'archive' | 'delete',
  ): Promise<void> {
    setBusy(card.id);
    setError('');
    setNotice('');
    try {
      setSnapshot(await window.lab.updateMemory({ id: card.id, action }));
      setNotice(
        action === 'approve'
          ? '已收下；下一轮会按需注入。'
          : action === 'delete'
            ? '已删除（Markdown 和索引一起删）。'
            : '已归档；不再注入，文件还在。',
      );
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason));
    } finally {
      setBusy('');
    }
  }

  async function saveEdit(card: MemoryCard): Promise<void> {
    const text = editText.trim();
    if (!text) return;
    setBusy(card.id);
    setError('');
    setNotice('');
    try {
      setSnapshot(await window.lab.updateMemory({ id: card.id, action: 'edit', text }));
      setEditingId(null);
      setEditText('');
      setNotice('已修改；下一轮生效。');
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason));
    } finally {
      setBusy('');
    }
  }

  function renderCard(card: MemoryCard, actions: ReactNode): ReactNode {
    return (
      <div className="patch-row" key={card.id}>
        <div>
          {editingId === card.id ? (
            <div className="inline-row">
              <input
                value={editText}
                onChange={(event) => setEditText(event.target.value)}
                maxLength={120}
                aria-label="修改记忆"
              />
              <button
                type="button"
                className="primary small"
                disabled={busy === card.id}
                onClick={() => void saveEdit(card)}
              >
                保存
              </button>
              <button
                type="button"
                className="ghost small"
                onClick={() => {
                  setEditingId(null);
                  setEditText('');
                }}
              >
                取消
              </button>
            </div>
          ) : (
            <>
              <strong>{card.text}</strong>
              <p>{meta(card)}</p>
              {card.context ? <p className="hint">上下文：{card.context}</p> : null}
            </>
          )}
        </div>
        {editingId === card.id ? null : <div className="inline-row">{actions}</div>}
      </div>
    );
  }

  const candidates = snapshot?.cards.filter((card) => card.status === 'candidate') ?? [];
  const active =
    snapshot?.cards.filter(
      (card) => card.status === 'active' && !card.namespace.startsWith('rooms/'),
    ) ?? [];

  return (
    <section className="form-section">
      <h3>记忆</h3>
      <p className="hint">
        记忆是对话里值得留下的要点：关于你的事实/偏好/边界，以及他答应过、建议过、答过的东西。Markdown 是真相源，SQLite 只是索引；**新记忆默认直接加入**，不再逐条确认（2026-11-29）。收件箱只接住旧数据或手动标成待确认的卡。
      </p>

      <label className="check-row">
        <input
          type="checkbox"
          checked={form.memoryEnabled}
          onChange={(event) => onFormChange({ memoryEnabled: event.target.checked })}
        />
        <span>启用记忆（聊完一段、安静 2 小时后自动整理）</span>
      </label>
      <label className="check-row">
        <input
          type="checkbox"
          checked={form.memoryEpisodesEnabled}
          onChange={(event) => onFormChange({ memoryEpisodesEnabled: event.target.checked })}
        />
        <span>把最近情节摘要注入聊天（实验，默认关）</span>
      </label>
      <p className="hint">
        只取最近 2 条 normal 情节，敏感/私密不注入；会增加少量提示词 token。开启前请确认摘要内容。
      </p>

      <h4>R18</h4>
      <label className="check-row">
        <input
          type="checkbox"
          checked={Boolean(form.r18ConfirmedAt)}
          onChange={(event) =>
            onFormChange({
              r18ConfirmedAt: event.target.checked ? new Date().toISOString() : '',
              r18Enabled: event.target.checked ? form.r18Enabled : false,
            })
          }
        />
        <span>我已满 18 岁，且只在私密、成年、自愿的前提下使用 R18</span>
      </label>
      <label className="check-row">
        <input
          type="checkbox"
          checked={form.r18Enabled}
          disabled={!form.r18ConfirmedAt}
          onChange={(event) => onFormChange({ r18Enabled: event.target.checked })}
        />
        <span>R18 模式（性内容）</span>
      </label>
      <p className="hint">
        关闭时：不生成、不主动提、不写性记忆、不检索；亲吻/拥抱等非露骨亲密不算性内容，仍可能继续。开启后性记忆只标 sensitive + R18，不进普通检索；仅限私密、成年、自愿。开关改动需点底部“保存”才生效。
      </p>

      <div className="inline-row">
        <span className="muted">
          收件箱 {snapshot?.inboxCount ?? 0} 条 · 已生效 {snapshot?.activeCount ?? 0} 条
        </span>
        <button
          type="button"
          className="primary small"
          disabled={busy === 'extract' || busy === 'load' || !form.memoryEnabled}
          onClick={() => void extract()}
        >
          {busy === 'extract' ? '整理中…' : '整理记忆'}
        </button>
        <button
          type="button"
          className="ghost small"
          disabled={busy === 'rebuild'}
          onClick={() => void rebuild()}
        >
          重新索引
        </button>
        <button
          type="button"
          className="ghost small"
          disabled={busy === 'demo'}
          onClick={() => void demoEvent()}
        >
          验证模块接入
        </button>
      </div>
      {error ? <div className="inline-error">{error}</div> : null}
      {notice ? <div className="notice-line">{notice}</div> : null}

      <h4>房间记忆（摘要）</h4>
      <p className="hint">
        全局只显示每个房间的摘要；点“查看全部”才展开这个房间的记忆。摘要由模型生成并缓存，只在你点按钮时调用；敏感/私密卡不会进摘要。
      </p>
      {roomsError ? <div className="inline-error">{roomsError}</div> : null}
      {!form.memoryEnabled ? (
        <p className="hint">记忆已关闭；打开后才会显示房间记忆。</p>
      ) : rooms.length ? (
        <div className="memory-room-list">
          {rooms.map((room) => (
            <div className="memory-room-card" key={room.room}>
              <div className="memory-room-head">
                <div>
                  <strong>
                    <span className="chat-room-chip">{room.label}</span> {room.count} 条
                  </strong>
                  {room.stale ? <small className="memory-room-stale">有更新，摘要可能过时</small> : null}
                </div>
                <div className="inline-row">
                  <button
                    type="button"
                    className="ghost small"
                    disabled={roomsBusy === room.room}
                    onClick={() => void summarizeRoom(room.room)}
                  >
                    {roomsBusy === room.room
                      ? '生成中…'
                      : room.summary
                        ? '刷新摘要'
                        : '生成摘要'}
                  </button>
                  <button
                    type="button"
                    className="ghost small"
                    onClick={() =>
                      setExpandedRoom((current) => (current === room.room ? null : room.room))
                    }
                  >
                    {expandedRoom === room.room ? '收起' : `查看全部 ${room.count} 条`}
                  </button>
                </div>
              </div>
              {room.summary ? (
                <p className="memory-room-summary">{room.summary}</p>
              ) : (
                <p className="memory-room-summary muted">还没有摘要；点“生成摘要”让 AI 概括这个房间。</p>
              )}
              {expandedRoom === room.room ? (
                <div className="patch-list memory-room-cards">
                  {room.cards.map((card) =>
                    renderCard(
                      card,
                      <>
                        <button
                          type="button"
                          className="ghost small"
                          onClick={() => {
                            setEditingId(card.id);
                            setEditText(card.text);
                          }}
                        >
                          改一下
                        </button>
                        <button
                          type="button"
                          className="ghost small"
                          disabled={busy === card.id}
                          onClick={() => void update(card, 'archive')}
                        >
                          归档
                        </button>
                        <button
                          type="button"
                          className="ghost small"
                          disabled={busy === card.id}
                          onClick={() => void update(card, 'delete')}
                        >
                          删除
                        </button>
                      </>,
                    ),
                  )}
                </div>
              ) : null}
            </div>
          ))}
        </div>
      ) : (
        <p className="hint">还没有房间记忆；专注/外语/日程/随记/写作/计划产生记忆后会出现在这里。</p>
      )}

      <h4>收件箱（一般不会再有新卡）</h4>
      {!form.memoryEnabled ? (
        <p className="hint">记忆已关闭；打开后才会抽取和注入。</p>
      ) : candidates.length ? (
        <div className="patch-list">
          {candidates.map((card) =>
            renderCard(
              card,
              <>
                <button
                  type="button"
                  className="primary small"
                  disabled={busy === card.id}
                  onClick={() => void update(card, 'approve')}
                >
                  收下
                </button>
                <button
                  type="button"
                  className="ghost small"
                  onClick={() => {
                    setEditingId(card.id);
                    setEditText(card.text);
                  }}
                >
                  改一下
                </button>
                <button
                  type="button"
                  className="ghost small"
                  disabled={busy === card.id}
                  onClick={() => void update(card, 'reject')}
                >
                  不要
                </button>
              </>,
            ),
          )}
        </div>
      ) : (
        <p className="hint">
          新记忆会直接加入“已生效”；这里只在旧数据/手动待确认时出现候选。聊完一段（安静 2 小时）仍会自动整理，也可以点“整理记忆”先看当前这段。
        </p>
      )}

      <h4>已生效（关于你 / 核心）</h4>
      {active.length ? (
        <div className="patch-list">
          {active.map((card) =>
            renderCard(
              card,
              <>
                <button
                  type="button"
                  className="ghost small"
                  onClick={() => {
                    setEditingId(card.id);
                    setEditText(card.text);
                  }}
                >
                  改一下
                </button>
                <button
                  type="button"
                  className="ghost small"
                  disabled={busy === card.id}
                  onClick={() => void update(card, 'archive')}
                >
                  归档
                </button>
                <button
                  type="button"
                  className="ghost small"
                  disabled={busy === card.id}
                  onClick={() => void update(card, 'delete')}
                >
                  删除
                </button>
              </>,
            ),
          )}
        </div>
      ) : (
        <p className="hint">还没有生效的记忆。</p>
      )}

      <h4>情节纪要（L1）</h4>
      <p className="hint">
        每段对话一份双方纪要；可以展开原文、归档或删除。归档后不再进提示词/背景，数据还在；
        删除只删纪要，聊天原文仍在聊天记录/归档里。
      </p>
      <label className="inline-row">
        <input
          type="checkbox"
          checked={showArchivedEpisodes}
          onChange={(event) => setShowArchivedEpisodes(event.target.checked)}
        />
        <span className="hint">显示已归档情节</span>
      </label>
      {episodes.length ? (
        <div className="patch-list">
          {episodes.map((episode) => (
            <div className="patch-row" key={episode.id}>
              <div>
                <strong>{episode.title}</strong>
                <p>{episodeMeta(episode)}</p>
                <p className="hint">{episode.summary}</p>
                {expandedId === episode.id ? (
                  expandedMessages.length ? (
                    <div className="hint">
                      {expandedMessages.map((message) => (
                        <p key={message.id}>
                          {message.role === 'user' ? '你' : '他'}：
                          {message.content.length > 300
                            ? `${message.content.slice(0, 300)}…`
                            : message.content}
                        </p>
                      ))}
                    </div>
                  ) : (
                    <p className="hint">找不到原文消息（可能已被清理）。</p>
                  )
                ) : null}
              </div>
              <div className="inline-row">
                <button
                  type="button"
                  className="ghost small"
                  disabled={busyEpisode === episode.id}
                  onClick={() => void toggleEpisode(episode)}
                >
                  {expandedId === episode.id ? '收起原文' : '展开原文'}
                </button>
                <button
                  type="button"
                  className="ghost small"
                  disabled={busyEpisode === episode.id}
                  onClick={() => void archiveEpisode(episode)}
                >
                  {episode.status === 'archived' ? '恢复' : '归档'}
                </button>
                <button
                  type="button"
                  className="ghost small"
                  disabled={busyEpisode === episode.id}
                  onClick={() => void removeEpisode(episode.id)}
                >
                  {pendingDeleteId === episode.id ? '确认删除' : '删除'}
                </button>
              </div>
            </div>
          ))}
        </div>
      ) : (
        <p className="hint">还没有情节纪要。聊完一段（安静 2 小时）会自动整理。</p>
      )}

      <h4>重复候选</h4>
      <p className="hint">
        同“谁说的/性质”且文本高度相似的卡片；只列候选，合不合并、归档哪一张都由你点，
        不会自动改。忽略的候选只记在本机浏览器里。
      </p>
      <div className="inline-row">
        <button
          type="button"
          className="primary small"
          disabled={dupBusy === 'load'}
          onClick={() => void loadDuplicates()}
        >
          {dupBusy === 'load' ? '查找中…' : '查找重复卡'}
        </button>
        {duplicates !== null ? <span className="hint">{duplicates.length} 组候选</span> : null}
      </div>
      {duplicates !== null ? (
        duplicates.length ? (
          <div className="patch-list">
            {duplicates.map((pair) => {
              const key = duplicateKey(pair);
              const merging = mergePairKey === key;
              return (
                <div className="patch-row" key={key}>
                  <div>
                    <p>
                      <strong>{pair.score.toFixed(2)}</strong>{' '}
                      <span className="muted">
                        {SPEAKER_LABEL[pair.a.speaker]} · {CLAIM_LABEL[pair.a.claim]} ·{' '}
                        {shortTime(pair.a.createdAt)}
                      </span>
                    </p>
                    <p className="hint">A：{pair.a.text}</p>
                    <p className="hint">B：{pair.b.text}</p>
                    {merging ? (
                      <div>
                        <textarea
                          value={mergeText}
                          onChange={(event) => setMergeText(event.target.value)}
                          rows={3}
                          maxLength={1200}
                          aria-label="合并后的记忆文本"
                        />
                        <div className="inline-row">
                          <button
                            type="button"
                            className="primary small"
                            disabled={dupBusy === key}
                            onClick={() => void saveMerge(pair)}
                          >
                            保存合并（保留 A）
                          </button>
                          <button
                            type="button"
                            className="ghost small"
                            onClick={() => {
                              setMergePairKey(null);
                              setMergeText('');
                            }}
                          >
                            取消
                          </button>
                        </div>
                      </div>
                    ) : null}
                  </div>
                  <div className="inline-row">
                    <button
                      type="button"
                      className="ghost small"
                      disabled={dupBusy === key}
                      onClick={() => void keepDuplicate(pair, 'a')}
                    >
                      保留 A
                    </button>
                    <button
                      type="button"
                      className="ghost small"
                      disabled={dupBusy === key}
                      onClick={() => void keepDuplicate(pair, 'b')}
                    >
                      保留 B
                    </button>
                    <button
                      type="button"
                      className="ghost small"
                      disabled={dupBusy === key || merging}
                      onClick={() => startMerge(pair)}
                    >
                      合并…
                    </button>
                    <button
                      type="button"
                      className="ghost small"
                      disabled={dupBusy === key}
                      onClick={() => ignoreDuplicate(pair)}
                    >
                      忽略
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <p className="hint">没有发现高相似度重复卡。</p>
        )
      ) : null}
    </section>
  );
}
