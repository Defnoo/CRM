"use client";

import { useSyncExternalStore } from "react";

const CHANGED = "stored-list-changed";

function subscribe(onChange: () => void) {
  window.addEventListener(CHANGED, onChange);
  window.addEventListener("storage", onChange); // andere tabbladen
  return () => {
    window.removeEventListener(CHANGED, onChange);
    window.removeEventListener("storage", onChange);
  };
}

function read(key: string): string {
  try {
    return localStorage.getItem(key) ?? "";
  } catch {
    return ""; // opslag geblokkeerd in de browser
  }
}

/** Een lijstje id's dat in deze browser bewaard blijft. Alleen voor weergavevoorkeuren. */
export function useStoredList(key: string): [string[], (value: string[]) => void] {
  const stored = useSyncExternalStore(
    subscribe,
    () => read(key),
    () => "",
  );
  return [
    stored ? stored.split(",") : [],
    (value) => {
      try {
        localStorage.setItem(key, value.join(","));
      } catch {
        return;
      }
      window.dispatchEvent(new Event(CHANGED));
    },
  ];
}
