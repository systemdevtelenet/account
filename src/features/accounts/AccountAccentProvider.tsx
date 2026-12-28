"use client";

import { useEffect, type ReactNode } from "react";
import {
  ACCOUNT_SETTINGS_CHANGE_EVENT,
} from "./useAccountSettings";
import {
  getAccountSettingsStorageKey,
  parseAccountSettings,
} from "./accountSettings";

/** Chooses foreground text color with sufficient contrast against the selected account accent. */
function getAccentInk() {
  const probe = document.createElement("span");
  probe.style.color = "var(--color-accent)";
  probe.style.position = "absolute";
  probe.style.visibility = "hidden";
  document.body.append(probe);
  const color = getComputedStyle(probe).color;
  probe.remove();

  const channels = color.match(/[\d.]+/g)?.slice(0, 3).map(Number);
  if (!channels || channels.length !== 3) return "#ffffff";

  const [red, green, blue] = channels.map((channel) => {
    const normalized = channel / 255;
    return normalized <= 0.04045
      ? normalized / 12.92
      : ((normalized + 0.055) / 1.055) ** 2.4;
  });
  const luminance = 0.2126 * red + 0.7152 * green + 0.0722 * blue;

  return luminance > 0.18 ? "#0E1117" : "#ffffff";
}

/** Applies account appearance preferences and synchronizes saved accent changes across tabs. */
export default function AccountAccentProvider({
  accountId,
  children,
}: {
  accountId: string;
  children: ReactNode;
}) {
  useEffect(() => {
    const storageKey = getAccountSettingsStorageKey(accountId);
    const root = document.documentElement;
    const previousAccent = root.style.getPropertyValue("--color-accent");
    const previousAccentInk = root.style.getPropertyValue("--color-accent-ink");

    /** Applies saved accent while preserving the other current settings. */
    const applySavedAccent = () => {
      let rawSettings: string | null = null;
      try {
        rawSettings = window.localStorage.getItem(storageKey);
      } catch {
        // Keep the theme's built-in accent when browser storage is unavailable.
      }

      const accent = parseAccountSettings(rawSettings).appearance.accentColor;
      if (accent === "#2F6798") {
        root.style.removeProperty("--color-accent");
        root.style.removeProperty("--color-accent-ink");
      } else {
        root.style.setProperty("--color-accent", accent);
        root.style.setProperty("--color-accent-ink", getAccentInk());
      }
    };

    /** Applies a saved account accent when another tab changes the shared preference. */
    const handleStorage = (event: StorageEvent) => {
      if (event.key === storageKey || event.key === null) applySavedAccent();
    };

    applySavedAccent();
    window.addEventListener(ACCOUNT_SETTINGS_CHANGE_EVENT, applySavedAccent);
    window.addEventListener("storage", handleStorage);

    return () => {
      window.removeEventListener(ACCOUNT_SETTINGS_CHANGE_EVENT, applySavedAccent);
      window.removeEventListener("storage", handleStorage);
      if (previousAccent) root.style.setProperty("--color-accent", previousAccent);
      else root.style.removeProperty("--color-accent");
      if (previousAccentInk) root.style.setProperty("--color-accent-ink", previousAccentInk);
      else root.style.removeProperty("--color-accent-ink");
    };
  }, [accountId]);

  return children;
}
