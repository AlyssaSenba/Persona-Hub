import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import vm from 'node:vm';

type Item = { id: string; kind: 'focus' | 'message'; text: string };
type Theme = { background: string; border: string; color: string; accent: string };

interface BubbleState {
  items: Item[];
  nonce: number;
  visible: boolean;
  theme: Theme;
}

interface FakeElement {
  className: string;
  dataset: Record<string, string>;
  style: Record<string, string>;
  children: FakeElement[];
  parentNode: FakeElement | null;
  textContent: string;
  appendChild(child: FakeElement): void;
  querySelectorAll(selector: string): FakeElement[];
  getBoundingClientRect(): { height: number };
  addEventListener(type: string, handler: (event: unknown) => void): void;
  dispatch(type: string, event: unknown): void;
  closest(selector: string): FakeElement | null;
  matches(selector: string): boolean;
}

interface Harness {
  state: BubbleState;
  calls: Array<{ cmd: string; args?: Record<string, unknown> }>;
  root: FakeElement;
  document: {
    getElementById(id: string): FakeElement | null;
    createElement(tag: string): FakeElement;
    documentElement: { style: { setProperty(name: string, value: string): void } };
    addEventListener(type: string, handler: () => void): void;
    visibilityState: string;
  };
  window: Record<string, unknown>;
  advance(ms: number): Promise<void>;
  poll(): Promise<void>;
  click(target: FakeElement): void;
  flush(): Promise<void>;
}

const HTML = fs.readFileSync(path.join(process.cwd(), 'src', 'pet', 'bubble.html'), 'utf8');
const SCRIPT = HTML.match(/<script>([\s\S]*?)<\/script>/)?.[1];

function createHarness(initial: BubbleState): Harness {
  class Element implements FakeElement {
    className = '';
    dataset: Record<string, string> = {};
    style: Record<string, string> = {};
    children: FakeElement[] = [];
    parentNode: FakeElement | null = null;
    #text = '';
    #listeners: Record<string, Array<(event: unknown) => void>> = {};
    readonly tagName: string;

    constructor(tagName: string) {
      this.tagName = tagName;
    }

    get textContent(): string {
      return this.#text;
    }

    set textContent(value: string) {
      this.#text = value;
      if (value === '') this.children = [];
    }

    appendChild(child: FakeElement): void {
      child.parentNode = this;
      this.children.push(child);
    }

    querySelectorAll(selector: string): FakeElement[] {
      return this.children
        .flatMap((child) => [child, ...child.querySelectorAll(selector)])
        .filter((element) => element.matches(selector));
    }

    getBoundingClientRect(): { height: number } {
      return { height: this.children.length * 54 };
    }

    addEventListener(type: string, handler: (event: unknown) => void): void {
      (this.#listeners[type] ??= []).push(handler);
    }

    dispatch(type: string, event: unknown): void {
      for (const handler of this.#listeners[type] ?? []) handler(event);
    }

    closest(selector: string): FakeElement | null {
      let node: FakeElement | null = this;
      while (node) {
        if (node.matches(selector)) return node;
        node = node.parentNode;
      }
      return null;
    }

    matches(selector: string): boolean {
      if (selector === '.bubble') return this.className.split(/\s+/).includes('bubble');
      return false;
    }
  }

  const state = initial;
  const calls: Harness['calls'] = [];
  const root = new Element('div');
  const propertyValues = new Map<string, string>();
  const document = {
    getElementById: (id: string) => (id === 'bubbles' ? root : null),
    createElement: (tag: string) => new Element(tag),
    documentElement: {
      style: {
        setProperty(name: string, value: string): void {
          propertyValues.set(name, value);
        },
      },
    },
    addEventListener: (): void => undefined,
    visibilityState: 'visible',
    propertyValues,
  };

  let now = 0;
  let nextTimer = 1;
  const timeouts = new Map<number, { at: number; fn: () => void }>();
  const intervals = new Map<number, { every: number; fn: () => void }>();
  const setTimeoutFake = (fn: () => void, ms: number): number => {
    const id = nextTimer++;
    timeouts.set(id, { at: now + Math.max(0, ms), fn });
    return id;
  };
  const clearTimeoutFake = (id: number): void => {
    timeouts.delete(id);
  };
  const setIntervalFake = (fn: () => void, ms: number): number => {
    const id = nextTimer++;
    intervals.set(id, { every: Math.max(1, ms), fn });
    return id;
  };

  const invoke = async (cmd: string, args?: Record<string, unknown>): Promise<unknown> => {
    calls.push({ cmd, args });
    if (cmd === 'bubble_state') return structuredClone(state);
    if (cmd === 'dismiss_bubble') {
      const id = String(args?.id ?? '');
      state.items = state.items.filter((item) => item.id !== id);
      state.nonce += 1;
      return true;
    }
    if (cmd === 'hide_bubble') {
      state.items = [];
      state.visible = false;
      state.nonce += 1;
      return true;
    }
    return true;
  };

  const windowObject: Record<string, unknown> = {
    __TAURI_INTERNALS__: { invoke },
    setTimeout: setTimeoutFake,
    clearTimeout: clearTimeoutFake,
    setInterval: setIntervalFake,
    clearInterval: (id: number) => intervals.delete(id),
    requestAnimationFrame: (fn: () => void) => {
      fn();
      return 1;
    },
  };

  const sandbox = {
    window: windowObject,
    document,
    Element,
    setTimeout: setTimeoutFake,
    clearTimeout: clearTimeoutFake,
    setInterval: setIntervalFake,
    clearInterval: (id: number) => intervals.delete(id),
    requestAnimationFrame: windowObject.requestAnimationFrame,
    Promise,
  };
  vm.createContext(sandbox);
  assert.ok(SCRIPT, 'bubble.html 里没有找到内联脚本');
  vm.runInContext(SCRIPT, sandbox, { filename: 'bubble.html' });

  const flush = async (): Promise<void> => {
    for (let index = 0; index < 10; index += 1) await Promise.resolve();
  };

  return {
    state,
    calls,
    root,
    document,
    window: windowObject,
    async flush() {
      await flush();
    },
    async advance(ms: number) {
      now += ms;
      for (const [id, timer] of [...timeouts]) {
        if (timer.at <= now) {
          timeouts.delete(id);
          timer.fn();
        }
      }
      await flush();
    },
    async poll() {
      // 页面内部每 120ms 调一次 poll；测试里直接推进到下一个 tick。
      for (const interval of intervals.values()) interval.fn();
      await flush();
    },
    click(target: FakeElement) {
      root.dispatch('click', { target });
    },
  };
}

const theme: Theme = {
  background: 'rgba(10, 20, 30, 0.9)',
  border: 'rgba(200, 210, 220, 0.5)',
  color: '#eeeeee',
  accent: '#aabbcc',
};

function initialState(items: Item[]): BubbleState {
  return { items, nonce: 1, visible: true, theme };
}

test('桌宠气泡页按状态渲染气泡栈、专注在底部并量高', async () => {
  const harness = createHarness(
    initialState([
      { id: 'focus', kind: 'focus', text: '专注 10:00' },
      { id: 'msg-1', kind: 'message', text: '第一条' },
      { id: 'msg-2', kind: 'message', text: '第二条' },
    ]),
  );
  await harness.poll();

  assert.deepEqual(
    harness.root.children.map((item) => item.textContent),
    ['专注 10:00', '第一条', '第二条'],
  );
  assert.equal(harness.root.children[0]?.className.includes('focus'), true);
  assert.equal(harness.root.children[1]?.style.background, theme.background);
  assert.equal(harness.root.children[1]?.style.borderColor, theme.border);
  assert.equal(harness.root.children[1]?.style.color, theme.color);

  const resize = harness.calls.find((call) => call.cmd === 'resize_bubble');
  assert.equal(resize?.args?.height, 3 * 54 + 2);
});

test('普通消息 10 秒后单条消失，专注气泡保留', async () => {
  const harness = createHarness(
    initialState([
      { id: 'focus', kind: 'focus', text: '专注 09:00' },
      { id: 'msg-1', kind: 'message', text: '喝水' },
    ]),
  );
  await harness.poll();

  await harness.advance(10_000);
  const dismissed = harness.calls.filter((call) => call.cmd === 'dismiss_bubble');
  assert.equal(dismissed.length, 1);
  assert.equal(dismissed[0]?.args?.id, 'msg-1');

  await harness.poll();
  assert.deepEqual(
    harness.root.children.map((item) => item.textContent),
    ['专注 09:00'],
  );
});

test('点击气泡打开主窗口并收起气泡', async () => {
  const harness = createHarness(
    initialState([{ id: 'msg-1', kind: 'message', text: '点我' }]),
  );
  await harness.poll();
  const bubble = harness.root.children[0];
  assert.ok(bubble);
  harness.click(bubble);

  const commands = harness.calls.map((call) => call.cmd);
  assert.ok(commands.includes('show_main'));
  assert.ok(commands.includes('hide_bubble'));
});

test('状态隐藏时清空气泡 DOM', async () => {
  const harness = createHarness(
    initialState([{ id: 'msg-1', kind: 'message', text: '点我' }]),
  );
  await harness.poll();
  assert.equal(harness.root.children.length, 1);

  harness.state.visible = false;
  harness.state.items = [];
  harness.state.nonce += 1;
  await harness.poll();
  assert.equal(harness.root.children.length, 0);
});
