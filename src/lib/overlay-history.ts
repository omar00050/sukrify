/**
 * Back-button handling for overlays (dialogs, sheets, menus).
 *
 * Every mounted overlay pushes one history entry (same URL, marked state).
 * A Back press pops the top entry; the matching overlay is asked to close
 * through its normal close path (so dirty guards, pending states, and
 * confirmation dialogs behave exactly like the X button). Closing an overlay
 * from the UI pops its own entry silently so the page never navigates.
 *
 * Nested overlays are LIFO: Back always closes only the top-most one. Guards
 * (for example unsaved batch drafts on a page) register the same way but stay
 * armed after a rejected close, so the next Back asks again.
 */

export interface BackCloseEntry {
  id: number;
  seq: number;
  kind: "overlay" | "guard";
  node: HTMLElement | null;
  close: () => void;
  pushed: boolean;
  consumed: boolean;
  removed: boolean;
}

const MARKER_KEY = "__sukrifyOverlay";
const NAVIGATION_INTENT_MS = 2000;

const stack: BackCloseEntry[] = [];
const disarmed: BackCloseEntry[] = [];
const settleWaiters: Array<() => void> = [];
let nextId = 1;
let nextSeq = 1;
let silentBacks = 0;
let flushing = false;
let navigationIntentUntil = 0;
let installed = false;

function hasDom(): boolean {
  return typeof window !== "undefined" && typeof window.history !== "undefined";
}

function markNavigationIntent(): void {
  navigationIntentUntil = Date.now() + NAVIGATION_INTENT_MS;
}

function hasNavigationIntent(): boolean {
  return Date.now() < navigationIntentUntil;
}

/**
 * A same-tab link click inside an overlay starts a router navigation whose
 * history push only happens after its data fetch. Removing the overlay's
 * history entry before that push would show a popstate to Next.js and cancel
 * the navigation, so those clicks skip the removal and leave the entry to be
 * skipped on the next Back (same URL, invisible to the user).
 */
function onDocumentClick(event: MouseEvent): void {
  if (
    event.defaultPrevented ||
    event.button !== 0 ||
    event.metaKey ||
    event.ctrlKey ||
    event.shiftKey ||
    event.altKey
  ) {
    return;
  }
  if (!(event.target instanceof Element)) return;
  if (!event.target.closest('[role="dialog"], [role="menu"], [role="listbox"]')) return;
  const anchor = event.target.closest("a[href]");
  if (!anchor || anchor.hasAttribute("download") || anchor.getAttribute("target") === "_blank") {
    return;
  }
  const href = anchor.getAttribute("href");
  if (!href) return;
  try {
    if (new URL(href, window.location.href).origin !== window.location.origin) return;
  } catch {
    return;
  }
  markNavigationIntent();
}

function install(): void {
  if (installed || !hasDom()) return;
  installed = true;
  window.addEventListener("popstate", handlePopState);
  document.addEventListener("click", onDocumentClick, true);
}

function currentMarkerId(): number | null {
  const state = window.history.state as Record<string, unknown> | null;
  const value = state?.[MARKER_KEY];
  return typeof value === "number" ? value : null;
}

function isLiveMarker(id: number): boolean {
  return stack.some((entry) => entry.id === id && entry.pushed && !entry.consumed);
}

function pushEntryMarker(entry: BackCloseEntry): void {
  try {
    // Preserve the router's own state keys so the same-URL entry stays
    // transparent to Next.js.
    window.history.pushState(
      { ...window.history.state, [MARKER_KEY]: entry.id },
      "",
      window.location.href,
    );
    entry.pushed = true;
    entry.consumed = false;
  } catch {
    entry.pushed = false;
  }
}

function goBackSilently(): void {
  silentBacks += 1;
  window.history.back();
}

function createEntry(
  kind: BackCloseEntry["kind"],
  close: () => void,
  node: HTMLElement | null,
): BackCloseEntry {
  install();
  const entry: BackCloseEntry = {
    id: nextId++,
    seq: nextSeq++,
    kind,
    node,
    close,
    pushed: false,
    consumed: false,
    removed: false,
  };
  if (!hasDom()) return entry;
  pushEntryMarker(entry);
  stack.push(entry);
  return entry;
}

export function registerBackOverlay(
  close: () => void,
  node: HTMLElement | null,
): BackCloseEntry {
  return createEntry("overlay", close, node);
}

export function registerBackGuard(close: () => void): BackCloseEntry {
  return createEntry("guard", close, null);
}

/**
 * When a parent overlay closes while a nested one is still mounted, the
 * parent's marker is not the current entry and cannot be popped yet. Retry
 * briefly once the entries above it are gone so the marker is still removed
 * (and the next Back reaches the real previous page).
 */
function scheduleDeferredMarkerRemoval(entry: BackCloseEntry): void {
  const delays = [120, 350, 700, 1400];
  let index = 0;
  const attempt = () => {
    if (!hasDom() || entry.consumed) return;
    if (flushing || silentBacks > 0) {
      // Another pop is already in flight; let it land before retrying.
      window.setTimeout(attempt, 200);
      return;
    }
    if (currentMarkerId() === entry.id) {
      entry.consumed = true;
      goBackSilently();
      return;
    }
    index += 1;
    if (index < delays.length) window.setTimeout(attempt, delays[index]);
  };
  window.setTimeout(attempt, delays[0]);
}

export function unregisterBackEntry(entry: BackCloseEntry): void {
  if (entry.removed) return;
  entry.removed = true;
  const index = stack.indexOf(entry);
  if (index >= 0) stack.splice(index, 1);
  const disarmedIndex = disarmed.indexOf(entry);
  if (disarmedIndex >= 0) disarmed.splice(disarmedIndex, 1);
  if (hasDom() && entry.pushed && !entry.consumed && !hasNavigationIntent()) {
    if (currentMarkerId() === entry.id) {
      goBackSilently();
    } else {
      scheduleDeferredMarkerRemoval(entry);
    }
  }
  if (hasDom()) window.setTimeout(runRearm, 0);
}

/**
 * Pops every overlay entry before a programmatic navigation so the router's
 * history push never races a popstate (which would cancel the navigation).
 * Resolve before calling router.push.
 */
export function flushOverlayHistoryForNavigation(): Promise<void> {
  if (!hasDom()) return Promise.resolve();
  const entries = stack.splice(0, stack.length);
  disarmed.length = 0;
  let pops = 0;
  for (const entry of entries) {
    entry.removed = true;
    if (entry.pushed && !entry.consumed) {
      entry.consumed = true;
      goBackSilently();
      pops += 1;
    }
  }
  if (pops === 0) return Promise.resolve();
  flushing = true;
  return new Promise<void>((resolve) => {
    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      const index = settleWaiters.indexOf(finish);
      if (index >= 0) settleWaiters.splice(index, 1);
      resolve();
    };
    settleWaiters.push(finish);
    window.setTimeout(finish, 800);
  });
}

export function navigateAfterOverlayCleanup(navigate: () => void): void {
  void flushOverlayHistoryForNavigation().then(navigate);
}

function scheduleRearm(): void {
  if (!hasDom()) return;
  window.setTimeout(runRearm, 0);
}

/**
 * Overlays whose Back-triggered close was rejected (dirty guard, pending
 * action) lost their history entry to the Back press. Give it back once no
 * overlay above them is still open.
 */
function runRearm(): void {
  if (!hasDom() || disarmed.length === 0) return;
  for (const entry of [...disarmed].sort((a, b) => a.seq - b.seq)) {
    if (entry.removed) continue;
    const top = stack[stack.length - 1];
    if (top && top.seq > entry.seq) continue;
    disarmed.splice(disarmed.indexOf(entry), 1);
    pushEntryMarker(entry);
    stack.push(entry);
  }
}

function verifyDisarmed(entry: BackCloseEntry): void {
  if (entry.removed) return;
  const stillOpen =
    entry.node === null
      ? true
      : entry.node.isConnected && entry.node.getAttribute("data-state") !== "closed";
  if (!stillOpen) return;
  if (!disarmed.includes(entry)) disarmed.push(entry);
  scheduleRearm();
}

function notifySettled(): void {
  if (silentBacks > 0) return;
  const waiters = settleWaiters.splice(0, settleWaiters.length);
  for (const resolve of waiters) resolve();
}

function settle(): void {
  const marker = currentMarkerId();
  if (marker !== null && !isLiveMarker(marker)) {
    // Entry of an overlay that is already gone (it was closed across a
    // navigation, or a non-LIFO close left it behind). Skip it so Back still
    // reaches the real previous page.
    goBackSilently();
    return;
  }
  runRearm();
  notifySettled();
}

function handlePopState(): void {
  if (!hasDom()) return;
  if (silentBacks > 0) {
    silentBacks -= 1;
    if (flushing) {
      // Intermediate pops of a flush land on entries we just cleared; do not
      // treat them as stale markers or we would pop past the page entry.
      if (silentBacks === 0) {
        flushing = false;
        settle();
      }
      return;
    }
    settle();
    return;
  }
  const top = stack[stack.length - 1];
  if (top) {
    if (top.node?.getAttribute("data-overlay-guarded") === "true") {
      // Dirty forms and pending actions may reject this close and open a
      // confirmation instead. Restore the marker before asking so the overlay
      // stays protected without waiting for a re-arm.
      pushEntryMarker(top);
      top.close();
      return;
    }
    top.consumed = true;
    stack.pop();
    top.close();
    window.setTimeout(() => {
      verifyDisarmed(top);
      // Clean markers left behind by earlier closes across a navigation so the
      // next Back press reaches the real previous page.
      settle();
    }, 90);
    return;
  }
  settle();
}
