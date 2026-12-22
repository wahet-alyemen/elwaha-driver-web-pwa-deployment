"use client";

// Foreground pulse state: written by <Notifier/> (the only poller), read by
// <BellButton/> via useSyncExternalStore. Module-level on purpose — bell
// instances mount per page while the notifier lives in the root layout, and
// neither may refetch on its own (one 10s poll total, no duplicated loops).
export interface PulseState {
  unread: number;
  unackedIds: string[];
}

let state: PulseState = { unread: 0, unackedIds: [] };
const listeners = new Set<() => void>();

export function getPulseSnapshot(): PulseState {
  return state;
}

export function subscribePulse(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function setPulse(next: PulseState): void {
  state = next;
  listeners.forEach((l) => l());
}
