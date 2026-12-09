import type { ComicBubble } from './types';

export const MAX_ACTIVE_COMICS = 2;
export const COMIC_STAGGER_MS = 1450;
export const TOAST_STAGGER_MS = 950;
export const TOAST_MIN_HOLD_MS = 1750;
export const INTERACT_HINT_HYSTERESIS_MS = 420;
export const GATHER_WARN_COOLDOWN_MS = 7000;
export const GATHER_POP_COOLDOWN_MS = 2400;

export interface QueuedComicItem {
  speaker: string;
  text: string;
  x: number;
  y: number;
  color: string;
  life: number;
}

export interface ComicPaceState {
  queue: QueuedComicItem[];
  lastShownAtMs: number;
}

export function computeComicLifeSec(text: string): number {
  const len = text.trim().length;
  return Number(Math.min(6.4, Math.max(4.4, 3.6 + len * 0.032)).toFixed(2));
}

export function createComicPaceState(): ComicPaceState {
  return { queue: [], lastShownAtMs: 0 };
}

export function resetComicPaceState(pace: ComicPaceState): void {
  pace.queue.length = 0;
  pace.lastShownAtMs = 0;
}

export function enqueueComicWithPace(
  pace: ComicPaceState,
  activeBubbles: ComicBubble[],
  item: Omit<QueuedComicItem, 'life'>,
  nowMs: number,
  createId: () => number
): boolean {
  const cleanText = item.text.trim();
  if (!cleanText) return false;

  const isDuplicateActive = activeBubbles.some(
    (b) => b.speaker === item.speaker && b.text === cleanText && b.life > 0.6
  );
  const tail = pace.queue[pace.queue.length - 1];
  const isDuplicateQueued =
    (tail && tail.speaker === item.speaker && tail.text === cleanText) ||
    pace.queue.some((q) => q.speaker === item.speaker && q.text === cleanText);
  if (isDuplicateActive || isDuplicateQueued) return false;

  const prepared: QueuedComicItem = {
    ...item,
    text: cleanText,
    life: computeComicLifeSec(cleanText),
  };

  if (
    pace.queue.length === 0 &&
    activeBubbles.length < MAX_ACTIVE_COMICS &&
    (pace.lastShownAtMs === 0 || nowMs - pace.lastShownAtMs >= COMIC_STAGGER_MS)
  ) {
    activeBubbles.push({
      id: createId(),
      speaker: prepared.speaker,
      text: prepared.text,
      x: prepared.x,
      y: prepared.y,
      life: prepared.life,
      color: prepared.color,
    });
    pace.lastShownAtMs = nowMs;
    return true;
  }

  if (pace.queue.length >= 8) {
    pace.queue.shift();
  }
  pace.queue.push(prepared);
  return false;
}

export function stepComicPaceQueue(
  pace: ComicPaceState,
  activeBubbles: ComicBubble[],
  nowMs: number,
  createId: () => number
): boolean {
  if (pace.queue.length === 0) return false;
  if (activeBubbles.length >= MAX_ACTIVE_COMICS) return false;
  if (pace.lastShownAtMs > 0 && nowMs - pace.lastShownAtMs < COMIC_STAGGER_MS) {
    return false;
  }
  const next = pace.queue.shift();
  if (!next) return false;
  activeBubbles.push({
    id: createId(),
    speaker: next.speaker,
    text: next.text,
    x: next.x,
    y: next.y,
    life: next.life,
    color: next.color,
  });
  pace.lastShownAtMs = nowMs;
  return true;
}

export function computeToastDurationMs(msg: string): number {
  const len = msg.trim().length;
  return Math.min(4400, Math.max(3000, 2500 + len * 24));
}

export interface ToastQueueController {
  enqueue: (msg: string, immediate?: boolean) => void;
  clear: () => void;
}

export function createToastQueueController(
  applyToast: (msg: string | null) => void,
  nowFn: () => number = () => Date.now(),
  scheduleFn: (fn: () => void, ms: number) => number = (fn, ms) => globalThis.setTimeout(fn, ms) as unknown as number,
  clearFn: (id: number) => void = (id) => globalThis.clearTimeout(id)
): ToastQueueController {
  let currentMsg: string | null = null;
  let shownAtMs = 0;
  let queue: string[] = [];
  let timerId: number | null = null;

  const clearTimer = () => {
    if (timerId !== null) {
      clearFn(timerId);
      timerId = null;
    }
  };

  const showNextOrHide = () => {
    clearTimer();
    const now = nowFn();
    if (queue.length > 0) {
      const next = queue.shift()!;
      currentMsg = next;
      shownAtMs = now;
      applyToast(next);
      const holdMs = queue.length > 0 ? TOAST_MIN_HOLD_MS : computeToastDurationMs(next);
      timerId = scheduleFn(showNextOrHide, holdMs);
      return;
    }
    currentMsg = null;
    applyToast(null);
  };

  return {
    enqueue(rawMsg: string, immediate = false) {
      const msg = rawMsg.trim();
      if (!msg) return;
      const now = nowFn();

      if (msg === currentMsg && queue.length === 0) {
        clearTimer();
        shownAtMs = now;
        timerId = scheduleFn(showNextOrHide, computeToastDurationMs(msg));
        return;
      }

      if (immediate || !currentMsg) {
        clearTimer();
        if (immediate) {
          queue = queue.filter((q) => q !== msg);
        }
        currentMsg = msg;
        shownAtMs = now;
        applyToast(msg);
        timerId = scheduleFn(
          showNextOrHide,
          queue.length > 0 ? TOAST_MIN_HOLD_MS : computeToastDurationMs(msg)
        );
        return;
      }

      if (queue[queue.length - 1] === msg || queue.includes(msg)) {
        return;
      }
      if (queue.length >= 4) {
        queue.shift();
      }
      queue.push(msg);

      const elapsed = now - shownAtMs;
      const waitMs = Math.max(TOAST_STAGGER_MS, TOAST_MIN_HOLD_MS - elapsed);
      clearTimer();
      timerId = scheduleFn(showNextOrHide, waitMs);
    },
    clear() {
      clearTimer();
      queue = [];
      currentMsg = null;
      shownAtMs = 0;
      applyToast(null);
    },
  };
}

export interface StabilizedInteractState {
  kind: string;
  label: string;
  active: boolean;
  lastChangedAt: number;
}

export function stabilizeInteractTransition(
  prev: StabilizedInteractState,
  next: { kind: string; label: string; active: boolean },
  nowMs: number,
  piloting: boolean
): StabilizedInteractState {
  if (piloting || next.kind === 'helm' && prev.kind === 'helm') {
    if (prev.label === next.label && prev.active === next.active && prev.kind === next.kind) {
      return prev;
    }
    return { kind: next.kind, label: next.label, active: next.active, lastChangedAt: nowMs };
  }

  if (prev.kind === next.kind && prev.label === next.label && prev.active === next.active) {
    return prev;
  }

  // Always reveal a newly reachable active interaction from idle immediately,
  // but hold active states briefly before dropping to idle or jumping between targets while grazing nodes.
  const elapsed = nowMs - prev.lastChangedAt;
  if (prev.active && elapsed < INTERACT_HINT_HYSTERESIS_MS) {
    if (!next.active || (next.kind !== prev.kind && next.kind !== 'chest' && next.kind !== 'mystery')) {
      return prev;
    }
  }

  return {
    kind: next.kind,
    label: next.label,
    active: next.active,
    lastChangedAt: nowMs,
  };
}

export interface RoleplayEventPaceItem {
  id: string;
  seq?: number;
  label: string;
  kind?: string;
}

export interface RoleplayEventPaceQueue<T extends RoleplayEventPaceItem = RoleplayEventPaceItem> {
  push: (item: T) => void;
  dismiss: (id: string) => void;
  getActive: () => T[];
  clear: () => void;
}

export function createRoleplayEventPaceQueue<T extends RoleplayEventPaceItem>(
  onChange: (active: T[]) => void,
  opts?: {
    maxActive?: number;
    staggerMs?: number;
    holdMs?: number;
    nowFn?: () => number;
    scheduleFn?: (fn: () => void, ms: number) => number;
    clearFn?: (id: number) => void;
  }
): RoleplayEventPaceQueue<T> {
  const maxActive = Math.max(1, Math.min(2, opts?.maxActive ?? MAX_ACTIVE_COMICS));
  const staggerMs = Math.max(400, opts?.staggerMs ?? COMIC_STAGGER_MS);
  const holdMs = Math.max(1800, opts?.holdMs ?? 4200);
  const nowFn = opts?.nowFn ?? (() => Date.now());
  const scheduleFn =
    opts?.scheduleFn ?? ((fn, ms) => globalThis.setTimeout(fn, ms) as unknown as number);
  const clearFn = opts?.clearFn ?? ((id) => globalThis.clearTimeout(id));

  let active: Array<{ item: T; expiresAt: number }> = [];
  let pending: T[] = [];
  const seenKeys = new Set<string>();
  let lastShownAtMs = 0;
  let stepTimer: number | null = null;

  const keyOf = (item: T) => `${item.id}:${item.seq ?? 0}`;

  const clearTimer = () => {
    if (stepTimer !== null) {
      clearFn(stepTimer);
      stepTimer = null;
    }
  };

  const emitActive = () => {
    onChange(active.map((a) => a.item));
  };

  const scheduleNextTick = (now: number) => {
    clearTimer();
    let nextWait = Infinity;
    for (const entry of active) {
      nextWait = Math.min(nextWait, Math.max(50, entry.expiresAt - now));
    }
    if (pending.length > 0 && active.length < maxActive) {
      const sinceLast = lastShownAtMs > 0 ? now - lastShownAtMs : staggerMs;
      nextWait = Math.min(nextWait, Math.max(50, staggerMs - sinceLast));
    }
    if (Number.isFinite(nextWait)) {
      stepTimer = scheduleFn(() => tick(), nextWait);
    }
  };

  const tick = () => {
    const now = nowFn();
    let changed = false;
    const prevLen = active.length;
    active = active.filter((entry) => entry.expiresAt > now);
    if (active.length !== prevLen) changed = true;

    while (pending.length > 0 && active.length < maxActive) {
      if (lastShownAtMs > 0 && now - lastShownAtMs < staggerMs) break;
      const next = pending.shift()!;
      active.push({ item: next, expiresAt: now + holdMs });
      lastShownAtMs = now;
      changed = true;
    }

    if (changed) emitActive();
    scheduleNextTick(now);
  };

  return {
    push(item: T) {
      if (!item.id || !item.label.trim()) return;
      const k = keyOf(item);
      if (seenKeys.has(k)) return;
      if (seenKeys.size >= 160) {
        const oldest = seenKeys.values().next().value;
        if (oldest) seenKeys.delete(oldest);
      }
      seenKeys.add(k);

      const now = nowFn();
      active = active.filter((entry) => entry.expiresAt > now);
      if (
        pending.length === 0 &&
        active.length < maxActive &&
        (lastShownAtMs === 0 || now - lastShownAtMs >= staggerMs)
      ) {
        active.push({ item, expiresAt: now + holdMs });
        lastShownAtMs = now;
        emitActive();
        scheduleNextTick(now);
        return;
      }

      if (pending.length >= 10) pending.shift();
      pending.push(item);
      pending.sort((a, b) => (a.seq ?? 0) - (b.seq ?? 0));
      scheduleNextTick(now);
    },
    dismiss(id: string) {
      const nextActive = active.filter((a) => a.item.id !== id);
      pending = pending.filter((p) => p.id !== id);
      if (nextActive.length !== active.length) {
        active = nextActive;
        emitActive();
      }
      scheduleNextTick(nowFn());
    },
    getActive() {
      return active.map((a) => a.item);
    },
    clear() {
      clearTimer();
      active = [];
      pending = [];
      seenKeys.clear();
      lastShownAtMs = 0;
      emitActive();
    },
  };
}

