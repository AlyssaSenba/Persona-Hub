import type {
  MemoryCard,
  MemoryContextPack,
  MemoryDraft,
  MemoryModuleManifest,
} from '../src/shared/types.ts';
import type { MemoryStore } from './memory.ts';

/**
 * 模块访问记忆层的唯一入口。模块不直接写 Markdown/SQLite，也不自己拼 namespace。
 */
export class MemoryClient {
  private readonly store: MemoryStore;
  readonly manifest: MemoryModuleManifest;

  constructor(store: MemoryStore, manifest: MemoryModuleManifest) {
    this.store = store;
    this.manifest = manifest;
  }

  ingest(event: { id: string; kind: string; occurredAt: string; payload: unknown }): void {
    this.store.enqueueEvent({
      ...event,
      module: this.manifest.id,
      namespace: this.manifest.namespace,
    });
  }

  remember(draft: MemoryDraft): MemoryCard {
    return this.store.addCard({
      ...draft,
      namespace: draft.namespace ?? this.manifest.namespace,
      module: draft.module ?? this.manifest.id,
      room: draft.room ?? this.manifest.rooms[0] ?? this.manifest.id,
      sharePolicy: draft.sharePolicy ?? this.manifest.defaultShare,
    });
  }

  query(query: string, limit = 6): MemoryCard[] {
    return this.store.search(query, limit, this.manifest.namespace);
  }

  contextPack(query: string): MemoryContextPack {
    return this.store.contextPack({
      module: this.manifest.id,
      query,
      room: this.manifest.rooms[0] ?? this.manifest.id,
    });
  }
}
