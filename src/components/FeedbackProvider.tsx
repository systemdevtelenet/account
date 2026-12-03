"use client";

import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { Check, X } from "lucide-react";

type FeedbackType = "success" | "error";
type FeedbackNotice = { type: FeedbackType; title?: string; message: string };
type FeedbackContextValue = { showFeedback: (notice: FeedbackNotice) => void };

const FeedbackContext = createContext<FeedbackContextValue | null>(null);

/** Provides one application-wide success and error dialog for user-triggered actions. */
export default function FeedbackProvider({ children }: { children: ReactNode }) {
  const [notice, setNotice] = useState<FeedbackNotice | null>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const showFeedback = useCallback((nextNotice: FeedbackNotice) => setNotice(nextNotice), []);
  /** Closes the active dialog and returns interaction to the underlying page. */
  const close = useCallback(() => setNotice(null), []);

  useEffect(() => {
    if (!notice) return;
    closeRef.current?.focus();
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") close();
      if (event.key === "Tab") {
        event.preventDefault();
        closeRef.current?.focus();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [close, notice]);

  return (
    <FeedbackContext.Provider value={{ showFeedback }}>
      {children}
      {notice && (
        <div className="feedback-modal-backdrop" role="presentation">
          <section
            className={`feedback-modal feedback-modal-${notice.type}`}
            role={notice.type === "error" ? "alertdialog" : "dialog"}
            aria-modal="true"
            aria-labelledby="global-feedback-title"
            aria-describedby="global-feedback-message"
          >
            <div className="feedback-modal-icon" aria-hidden="true">
              {notice.type === "success" ? <Check size={30} strokeWidth={2.8} /> : <X size={30} strokeWidth={2.8} />}
            </div>
            <h2 id="global-feedback-title">{notice.title ?? (notice.type === "success" ? "Changes saved" : "Something went wrong")}</h2>
            <p id="global-feedback-message">{notice.message}</p>
            <button ref={closeRef} type="button" onClick={close} className="feedback-modal-close">
              {notice.type === "success" ? "Continue" : "Close"}
            </button>
          </section>
        </div>
      )}
    </FeedbackContext.Provider>
  );
}

/** Returns the global feedback action used by forms and mutations across Operation System. */
export function useFeedback() {
  const context = useContext(FeedbackContext);
  if (!context) throw new Error("useFeedback must be used within FeedbackProvider.");
  return context.showFeedback;
}
