"use client";

import { useSyncExternalStore } from "react";

const VISIBLE_MS = 4000;

const listeners = new Set<() => void>();
// The ID makes a repeated text a new toast, for React and for screen readers.
let toast: { id: number; text: string } | null = null;
let timer: ReturnType<typeof setTimeout>;

function setToast(next: typeof toast) {
  toast = next;
  listeners.forEach((listener) => listener());
}

export function showToast(text: string) {
  clearTimeout(timer);
  setToast({ id: (toast?.id ?? 0) + 1, text });
  timer = setTimeout(hideToast, VISIBLE_MS);
}

function hideToast() {
  clearTimeout(timer);
  setToast(null);
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

// Always in the page: screen readers only announce changes inside a region that
// was there before.
export function Toast() {
  const current = useSyncExternalStore(
    subscribe,
    () => toast,
    () => null,
  );
  return (
    <div
      role="status"
      aria-label="Notification"
      className="pointer-events-none fixed inset-x-5 bottom-5 z-10 flex justify-center"
    >
      {current && (
        <p
          key={current.id}
          // Catches the tap: Place order may be underneath (FB-2).
          onClick={hideToast}
          className="pointer-events-auto cursor-pointer rounded-md bg-ink px-5 py-3 font-medium text-white transition duration-200 motion-safe:starting:translate-y-3 motion-safe:starting:opacity-0"
        >
          {current.text}
        </p>
      )}
    </div>
  );
}
