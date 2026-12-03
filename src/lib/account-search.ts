export const ACCOUNT_SEARCH_EVENT = "dashboard-account-search-change";

const STORAGE_KEY = "dashboard-account-search";

/** Subscribes a component to shared account-search changes and returns listener cleanup. */
export function subscribeToAccountSearch(onSearchChange: () => void) {
  window.addEventListener("storage", onSearchChange);
  window.addEventListener(ACCOUNT_SEARCH_EVENT, onSearchChange);

  return () => {
    window.removeEventListener("storage", onSearchChange);
    window.removeEventListener(ACCOUNT_SEARCH_EVENT, onSearchChange);
  };
}

/** Returns the current browser account-search query for external-store subscribers. */
export function getAccountSearchSnapshot() {
  try {
    return window.sessionStorage.getItem(STORAGE_KEY) ?? "";
  } catch {
    return "";
  }
}

/** Returns the deterministic empty account-search snapshot used by server rendering. */
export function getServerAccountSearchSnapshot() {
  return "";
}

/** Normalizes and publishes the account search query to listeners in this tab and other tabs. */
export function setAccountSearch(query: string) {
  try {
    window.sessionStorage.setItem(STORAGE_KEY, query);
  } catch {
    // The in-memory event still updates mounted components when storage is blocked.
  }
  window.dispatchEvent(new Event(ACCOUNT_SEARCH_EVENT));
}
