"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { Bot, LoaderCircle, Send, ShieldCheck, Sparkles, X } from "lucide-react";

type Message = { role: "user" | "assistant"; content: string };

const suggestions = ["What are the top exit reasons?", "Compare my accounts", "Show this year's workforce trend"];

export default function WorkforceAssistant() {
  const [open, setOpen] = useState(false);
  const [messages, setMessages] = useState<Message[]>([]);
  const [draft, setDraft] = useState("");
  const [error, setError] = useState("");
  const [sending, setSending] = useState(false);
  const panelRef = useRef<HTMLElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const bottomRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    inputRef.current?.focus();
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("keydown", closeOnEscape);
    return () => document.removeEventListener("keydown", closeOnEscape);
  }, [open]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [messages, sending]);

  async function ask(question: string) {
    const content = question.trim();
    if (!content || sending) return;
    const nextMessages: Message[] = [...messages, { role: "user", content }];
    setMessages(nextMessages);
    setDraft("");
    setError("");
    setSending(true);

    try {
      const response = await fetch("/api/dashboard/assistant", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        cache: "no-store",
        body: JSON.stringify({ messages: nextMessages.slice(-8) }),
      });
      const result = await response.json() as { answer?: string; error?: string };
      if (!response.ok) throw new Error(result.error || "Could not get an answer.");
      if (!result.answer) throw new Error("The assistant returned an empty response.");
      setMessages((current) => [...current, { role: "assistant", content: result.answer! }]);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not get an answer. Please try again.");
    } finally {
      setSending(false);
    }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void ask(draft);
  }

  return (
    <>
      <button
        type="button"
        className="dashboard-ai-trigger"
        onClick={() => setOpen(true)}
        aria-haspopup="dialog"
        aria-expanded={open}
      >
        <Sparkles size={17} aria-hidden="true" />
        <span>Ask AI</span>
      </button>

      {open && (
        <>
          <button type="button" className="dashboard-ai-scrim" aria-label="Close AI assistant" onClick={() => setOpen(false)} />
          <aside
            ref={panelRef}
            role="dialog"
            aria-modal="true"
            aria-labelledby="dashboard-ai-title"
            className="dashboard-ai-panel"
          >
            <header className="dashboard-ai-header">
              <div className="flex min-w-0 items-center gap-3">
                <span className="dashboard-ai-icon"><Sparkles size={19} aria-hidden="true" /></span>
                <div className="min-w-0">
                  <h2 id="dashboard-ai-title" className="text-base font-bold">AI Workforce Analyst</h2>
                  <p className="dashboard-ai-subtitle text-xs">Answers from your dashboard data</p>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <span className="dashboard-ai-access"><ShieldCheck size={13} aria-hidden="true" /> Your access</span>
                <button type="button" className="dashboard-ai-close" onClick={() => setOpen(false)} aria-label="Close AI assistant"><X size={19} /></button>
              </div>
            </header>

            <div className="dashboard-ai-messages" aria-live="polite">
              {!messages.length && (
                <div className="dashboard-ai-welcome">
                  <span className="dashboard-ai-welcome-mark"><Bot size={24} aria-hidden="true" /></span>
                  <h3 className="mt-3 text-lg font-bold">What would you like to know?</h3>
                  <p className="dashboard-ai-subtitle mt-1 max-w-sm text-center text-sm">Ask about staffing, recorded exits, or trends in the workforce data available to you.</p>
                  <div className="mt-5 flex max-w-md flex-wrap justify-center gap-2">
                    {suggestions.map((suggestion) => (
                      <button key={suggestion} type="button" disabled={sending} className="dashboard-ai-suggestion" onClick={() => void ask(suggestion)}>{suggestion}</button>
                    ))}
                  </div>
                </div>
              )}

              {messages.map((message, index) => (
                <div key={`${index}-${message.role}`} className={`dashboard-ai-message-row ${message.role === "user" ? "justify-end" : "justify-start"}`}>
                  {message.role === "assistant" && <span className="dashboard-ai-message-icon"><Sparkles size={15} aria-hidden="true" /></span>}
                  <p className={`dashboard-ai-bubble ${message.role === "user" ? "dashboard-ai-user-bubble" : "dashboard-ai-answer-bubble"}`}>{message.content}</p>
                </div>
              ))}
              {sending && <div className="dashboard-ai-thinking"><LoaderCircle size={16} className="animate-spin" /> Checking authorized workforce data…</div>}
              {error && <p role="alert" className="dashboard-ai-error">{error}</p>}
              <div ref={bottomRef} />
            </div>

            <form className="dashboard-ai-form" onSubmit={submit}>
              <label className="sr-only" htmlFor="dashboard-ai-input">Ask about staffing or attrition</label>
              <input
                ref={inputRef}
                id="dashboard-ai-input"
                maxLength={1200}
                value={draft}
                onChange={(event) => setDraft(event.target.value)}
                placeholder="Ask about staffing or attrition…"
                disabled={sending}
              />
              <button type="submit" aria-label="Send question" disabled={sending || !draft.trim()}><Send size={17} aria-hidden="true" /></button>
            </form>
            <p className="dashboard-ai-footnote">AI can make mistakes. Check important figures against the dashboard.</p>
          </aside>
        </>
      )}
    </>
  );
}
