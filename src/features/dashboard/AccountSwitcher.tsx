"use client";

import { useEffect, useRef, useState, type CSSProperties } from "react";
import { ArrowRight, Building2, ChevronUp } from "lucide-react";
import type { AccountCard } from "./useDashboardAccounts";

type AccountSwitcherProps = {
  accounts: AccountCard[];
  loading: boolean;
  error: string;
  searchTerm?: string;
  onOpen: (account: AccountCard, source: HTMLButtonElement) => void;
};

/** Renders the floating account picker with search, account counts, and close behavior. */
export default function AccountSwitcher({ accounts, loading, error, searchTerm = "", onOpen }: AccountSwitcherProps) {
  const [open, setOpen] = useState(false);
  const [closing, setClosing] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const drawerRef = useRef<HTMLElement>(null);
  const restoreFocusRef = useRef(false);
  const normalizedSearchTerm = searchTerm.trim().toLowerCase();
  const filteredAccounts = normalizedSearchTerm
    ? accounts.filter((account) =>
        `${account.shortTitle} ${account.fullTitle}`.toLowerCase().includes(normalizedSearchTerm))
    : accounts;
  useEffect(() => {
    if (!open) {
      if (restoreFocusRef.current) {
        triggerRef.current?.focus();
        restoreFocusRef.current = false;
      }
      return;
    }

    /** Closes on outside pointer and performs the associated cleanup. */
    const closeOnOutsidePointer = (event: PointerEvent) => {
      if (closing) return;
      if (event.target instanceof Node && !drawerRef.current?.contains(event.target)) {
        setClosing(true);
      }
    };
    /** Closes on escape and performs the associated cleanup. */
    const closeOnEscape = (event: KeyboardEvent) => {
      if (!closing && event.key === "Escape") {
        restoreFocusRef.current = true;
        setClosing(true);
      }
    };

    document.addEventListener("pointerdown", closeOnOutsidePointer);
    document.addEventListener("keydown", closeOnEscape);
    return () => {
      document.removeEventListener("pointerdown", closeOnOutsidePointer);
      document.removeEventListener("keydown", closeOnEscape);
    };
  }, [open, closing]);

  if (open) {
    return (
      <>
        <button
          type="button"
          aria-label="Close account switcher"
          tabIndex={-1}
          onClick={() => {
            restoreFocusRef.current = true;
            setClosing(true);
          }}
          className={`dashboard-account-switcher-scrim ${closing ? "dashboard-account-switcher-scrim-closing" : ""}`}
        />
        <section
          ref={drawerRef}
          id="dashboard-account-switcher"
          aria-label="Available accounts"
          onAnimationEnd={(event) => {
            if (event.currentTarget === event.target && event.animationName === "dashboard-account-drawer-out") {
              setOpen(false);
              setClosing(false);
            }
          }}
          className={`dashboard-account-drawer dashboard-analytics-panel pointer-events-auto fixed inset-x-0 bottom-0 z-[410] flex h-[70vh] max-h-[70vh] min-h-0 flex-col overflow-hidden rounded-t-2xl border border-b-0 shadow-[0_-12px_48px_var(--color-shadow-menu)] ${closing ? "dashboard-account-drawer-closing" : ""}`}
        >
          <div className="min-h-0 flex-1 overflow-y-auto px-3 py-4 sm:px-5 sm:py-5" aria-live="polite">
            {filteredAccounts.length ? (
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 2xl:grid-cols-6">
                {filteredAccounts.map((account, index) => (
                  <button
                    key={account.shortTitle}
                    type="button"
                  onClick={(event) => {
                    setOpen(false);
                    setClosing(false);
                    onOpen(account, event.currentTarget);
                  }}
                    style={{
                      "--scatter-delay": `${index * 18}ms`,
                    } as CSSProperties}
                    aria-label={`${account.fullTitle}, ${account.totalEmployees} assigned employees, ${account.activeEmployees} active. Open account.`}
                    className="dashboard-account-card dashboard-account-scatter-in group relative flex min-h-[152px] w-full select-none flex-col justify-between overflow-hidden whitespace-nowrap border px-[18px] py-[17px] text-left transition-[border-color,box-shadow,transform,background-color] duration-150 hover:-translate-y-0.5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-focus)] sm:px-5"
                  >
                    <span className="relative z-10 flex w-full items-center justify-between gap-3">
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[15px] font-semibold tracking-[-0.01em] sm:text-base">{account.fullTitle}</span>
                        <span className="mt-1 block text-xs font-medium text-[var(--color-accent)] sm:text-[13px]">Click to open</span>
                      </span>
                      <span className="dashboard-account-arrow-wrap grid h-8 w-8 shrink-0 place-items-center rounded-full transition-colors">
                        <ArrowRight aria-hidden="true" className="dashboard-account-arrow transition-transform group-hover:translate-x-0.5" size={16} />
                      </span>
                    </span>
                    <span className="relative z-10 mt-4 block">
                      <span className="dashboard-analytics-muted block text-[11px] font-medium sm:text-xs">Assigned employees</span>
                      <span className="mt-1.5 flex items-end justify-between gap-2">
                        <strong className="text-[30px] font-semibold leading-none tracking-[-0.035em] tabular-nums sm:text-[32px]">{account.totalEmployees}</strong>
                        <span className="dashboard-account-active mb-0.5 rounded-full px-2.5 py-1 text-[11px] font-medium tabular-nums">{account.activeEmployees} active</span>
                      </span>
                    </span>
                  </button>
                ))}
              </div>
            ) : (
              <p className="dashboard-analytics-muted px-3 py-8 text-center text-sm">
                {loading ? "Loading accounts…" : error ? "Accounts are unavailable." : normalizedSearchTerm ? "No accounts match your search." : "No accounts are available."}
              </p>
            )}
          </div>
        </section>
      </>
    );
  }

  return (
    <button
      ref={triggerRef}
      type="button"
      aria-expanded={false}
      aria-label={`Choose from ${accounts.length} accounts`}
      onClick={() => {
        setClosing(false);
        setOpen(true);
      }}
      className="dashboard-account-switcher-trigger fixed right-4 bottom-5 z-[100] ml-auto flex h-12 items-center gap-2.5 rounded-full border px-4 font-semibold shadow-[0_8px_28px_var(--color-shadow-menu)] transition-[background-color,border-color,transform] hover:-translate-y-0.5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-focus)] sm:right-6 sm:bottom-6"
    >
      <Building2 aria-hidden="true" size={18} />
      <span className="text-sm">Accounts</span>
      <span className="dashboard-account-switcher-count rounded-full px-2 py-0.5 text-xs tabular-nums">{accounts.length}</span>
      <ChevronUp aria-hidden="true" size={15} />
    </button>
  );
}
