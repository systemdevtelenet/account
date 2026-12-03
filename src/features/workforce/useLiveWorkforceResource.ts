"use client";

import { useEffect, useState } from "react";

type ResourceState<T> = {
  data: T | null;
  error: string;
  loading: boolean;
};

type CacheEntry = {
  data: unknown;
  expiresAt: number;
};

const REFRESH_INTERVAL_MS = 30_000;
const CLIENT_CACHE_TTL_MS = 25_000;
const CLIENT_CACHE_MAX_ENTRIES = 24;
const CLIENT_CACHE_RESET_EVENT = "operation-system:client-data-cache-reset";
const CLIENT_CACHE_BROADCAST_KEY = "operation-system:client-data-cache-reset";
const CLIENT_RESOURCE_REFRESH_EVENT = "operation-system:client-resource-refresh";
const CLIENT_RESOURCE_REFRESH_KEY = "operation-system:client-resource-refresh";
const clientResourceCache = new Map<string, CacheEntry>();

/** Allows browser caching only for approved read-only workforce resources. */
function canCacheOnClient(url: string) {
  return /^(?:\/api\/dashboard\/(?:workforce|traffic-lights)|\/api\/accounts\/[^/?]+\/(?:overview|roster)|\/api\/notifications)(?:\?|$)/.test(url);
}

/** Returns a non-expired cached response for a resource URL, if one exists. */
function getFreshClientCache<T>(url: string): { data: T; expiresAt: number } | null {
  const entry = clientResourceCache.get(url);
  if (!entry) return null;
  if (entry.expiresAt <= Date.now()) {
    clientResourceCache.delete(url);
    return null;
  }

  return { data: structuredClone(entry.data) as T, expiresAt: entry.expiresAt };
}

/** Stores a successful workforce response with the configured client-side expiry. */
function storeClientCache(url: string, data: unknown) {
  clientResourceCache.delete(url);
  if (clientResourceCache.size >= CLIENT_CACHE_MAX_ENTRIES) {
    const oldestKey = clientResourceCache.keys().next().value;
    if (oldestKey) clientResourceCache.delete(oldestKey);
  }
  clientResourceCache.set(url, { data: structuredClone(data), expiresAt: Date.now() + CLIENT_CACHE_TTL_MS });
}

/** Clears private in-memory app data and optionally signals other tabs. */
export function clearClientDataCache(broadcast = true, refreshResources = true) {
  clientResourceCache.clear();
  if (typeof window === "undefined") return;

  window.dispatchEvent(new CustomEvent(CLIENT_CACHE_RESET_EVENT, { detail: { refreshResources } }));
  if (broadcast) {
    try {
      window.localStorage.setItem(CLIENT_CACHE_BROADCAST_KEY, String(Date.now()));
    } catch {
      // The current tab still clears its memory cache when storage is unavailable.
    }
  }
}

/** Invalidates selected cached API resources and refreshes matching mounted hooks, including other tabs. */
export function refreshClientDataResources(urls: string[], broadcast = true) {
  const resources = [...new Set(urls.filter((url) => url.startsWith("/api/")))];
  if (resources.length === 0) return;

  resources.forEach((url) => clientResourceCache.delete(url));
  if (typeof window === "undefined") return;

  window.dispatchEvent(new CustomEvent(CLIENT_RESOURCE_REFRESH_EVENT, { detail: { urls: resources } }));
  if (broadcast) {
    try {
      window.localStorage.setItem(CLIENT_RESOURCE_REFRESH_KEY, JSON.stringify({ urls: resources, at: Date.now() }));
    } catch {
      // The current tab still refreshes if cross-tab storage is unavailable.
    }
  }
}

/** Reuses short-lived private dashboard and workforce responses without persisting personal data. */
export default function useLiveWorkforceResource<T>(url: string) {
  const [refreshToken, setRefreshToken] = useState(0);
  const [state, setState] = useState<ResourceState<T>>({
    data: null,
    error: "",
    loading: true,
  });

  useEffect(() => {
    let timer: number | undefined;
    let activeController: AbortController | null = null;
    let active = true;
    const cacheable = canCacheOnClient(url);

    /** Schedules the next refresh only while the hook is mounted and the page is visible. */
    const scheduleNextRefresh = () => {
      if (active && !document.hidden) {
        timer = window.setTimeout(() => void load(true), REFRESH_INTERVAL_MS);
      }
    };

    /** Loads fresh resource data, reuses valid cache entries, and ignores aborted requests. */
    const load = async (forceRefresh = false) => {
      activeController?.abort();
      const controller = new AbortController();
      activeController = controller;

      if (cacheable && !forceRefresh) {
        const cached = getFreshClientCache<T>(url);
        if (cached !== null) {
          if (active) setState({ data: cached.data, error: "", loading: false });
          if (active && !document.hidden) {
            timer = window.setTimeout(() => void load(true), Math.max(0, cached.expiresAt - Date.now()));
          }
          return;
        }
      }

      try {
        const response = await fetch(url, { cache: "no-store", signal: controller.signal });
        const result = await response.json() as T & { error?: string };
        if (!response.ok) {
          if (response.status === 401 || response.status === 403) {
            clearClientDataCache(false, false);
            if (active) {
              setState({
                data: null,
                error: result.error || "Your access has changed. Refresh the page to continue.",
                loading: false,
              });
            }
            return;
          }
          throw new Error(result.error || "Could not load workforce data.");
        }

        if (cacheable) storeClientCache(url, result);
        if (active) setState({ data: result, error: "", loading: false });
      } catch (error) {
        if (controller.signal.aborted || !active) return;
        setState((current) => ({
          ...current,
          error: error instanceof Error ? error.message : "Could not load workforce data.",
          loading: false,
        }));
      } finally {
        if (!controller.signal.aborted) scheduleNextRefresh();
      }
    };

    /** Refreshes cached or stale data when a hidden tab becomes visible again. */
    const refreshWhenVisible = () => {
      if (!document.hidden) {
        if (timer !== undefined) window.clearTimeout(timer);
        void load(true);
      }
    };

    /** Clears when session changes and notifies any active subscribers. */
    const clearWhenSessionChanges = (event: Event) => {
      if (timer !== undefined) window.clearTimeout(timer);
      const refreshResources = event instanceof CustomEvent && event.detail?.refreshResources === true;
      setState({ data: null, error: "", loading: refreshResources });
      if (refreshResources) void load(true);
    };

    /** Clears private cached data and reloads resources after a session change in another tab. */
    const clearWhenAnotherTabChangesSession = (event: StorageEvent) => {
      if (event.key === CLIENT_CACHE_BROADCAST_KEY) {
        clearWhenSessionChanges(new CustomEvent(CLIENT_CACHE_RESET_EVENT, { detail: { refreshResources: true } }));
      }
    };

    /** Refreshes only this hook when its exact resource URL was invalidated by a mutation. */
    const refreshInvalidatedResource = (event: Event) => {
      if (!(event instanceof CustomEvent) || !Array.isArray(event.detail?.urls) || !event.detail.urls.includes(url)) return;
      if (timer !== undefined) window.clearTimeout(timer);
      clientResourceCache.delete(url);
      void load(true);
    };

    /** Applies targeted resource invalidations broadcast from another browser tab. */
    const refreshWhenAnotherTabMutatesResource = (event: StorageEvent) => {
      if (event.key !== CLIENT_RESOURCE_REFRESH_KEY || !event.newValue) return;
      try {
        const message = JSON.parse(event.newValue) as { urls?: unknown };
        if (Array.isArray(message.urls) && message.urls.includes(url)) {
          refreshInvalidatedResource(new CustomEvent(CLIENT_RESOURCE_REFRESH_EVENT, { detail: message }));
        }
      } catch {
        // Ignore malformed cross-tab signals; the regular refresh timer remains active.
      }
    };

    void load();
    document.addEventListener("visibilitychange", refreshWhenVisible);
    window.addEventListener(CLIENT_CACHE_RESET_EVENT, clearWhenSessionChanges);
    window.addEventListener("storage", clearWhenAnotherTabChangesSession);
    window.addEventListener(CLIENT_RESOURCE_REFRESH_EVENT, refreshInvalidatedResource);
    window.addEventListener("storage", refreshWhenAnotherTabMutatesResource);

    return () => {
      active = false;
      activeController?.abort();
      if (timer !== undefined) window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", refreshWhenVisible);
      window.removeEventListener(CLIENT_CACHE_RESET_EVENT, clearWhenSessionChanges);
      window.removeEventListener("storage", clearWhenAnotherTabChangesSession);
      window.removeEventListener(CLIENT_RESOURCE_REFRESH_EVENT, refreshInvalidatedResource);
      window.removeEventListener("storage", refreshWhenAnotherTabMutatesResource);
    };
  }, [url, refreshToken]);

  return {
    ...state,
    refresh: () => {
      // A manual refresh must bypass the cached copy that the effect would otherwise reuse.
      clientResourceCache.delete(url);
      setRefreshToken((value) => value + 1);
    },
  };
}
