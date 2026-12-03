"use client";

import { useState, useSyncExternalStore } from "react";

const DESKTOP_QUERY = "(min-width: 64rem)";

// Subscribe to viewport changes so the sidebar switches modes after resizing.
function subscribeToDesktop(onChange: () => void) {
  const media = window.matchMedia(DESKTOP_QUERY);
  media.addEventListener("change", onChange);
  return () => media.removeEventListener("change", onChange);
}

/** Reads the desktop sidebar state from the browser for subscribed components. */
function getDesktopSnapshot() {
  return window.matchMedia(DESKTOP_QUERY).matches;
}

/** Returns the stable default sidebar state used during server rendering. */
function getDesktopServerSnapshot() {
  // The server has no viewport; start with the mobile-safe state during hydration.
  return false;
}

/** Combines persisted desktop navigation state with temporary mobile sidebar state. */
export default function useAccountSidebar() {
  const isDesktop = useSyncExternalStore(
    subscribeToDesktop,
    getDesktopSnapshot,
    getDesktopServerSnapshot,
  );
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);

  /** Persists the desktop sidebar’s collapsed or expanded state. */
  const toggle = () => {
    if (isDesktop) {
      setCollapsed((value) => !value);
      return;
    }

    setMobileOpen((value) => !value);
  };

  /** Hides the mobile sidebar and resets its temporary open state. */
  const closeMobile = () => setMobileOpen(false);

  // Keep the same toggle action while choosing desktop collapse or mobile open state.
  return {
    collapsed,
    mobileOpen,
    expanded: isDesktop ? !collapsed : mobileOpen,
    toggle,
    closeMobile,
  };
}
