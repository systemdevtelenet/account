"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { BrainCircuit, Building2, ChartColumnIncreasing, Database, LoaderCircle, Maximize2, Minimize2, Plus, Send, ShieldCheck, Sparkles, Square, TrendingUp, X } from "lucide-react";

type Message = { role: "user" | "assistant"; content: string; interrupted?: boolean };
type ProviderQuota = {
  requestsRemaining: number | null;
  requestsLimit: number | null;
  tokensRemaining: number | null;
  tokensLimit: number | null;
  requestsReset: string | null;
  tokensReset: string | null;
};
type DeliveryAnimation = {
  messageIndex: number;
  content: string;
  from: { left: number; top: number; width: number; height: number };
};

const suggestions = [
  { label: "What are the top exit reasons?", icon: ChartColumnIncreasing },
  { label: "Compare my accounts", icon: Building2 },
  { label: "Show this year's workforce trend", icon: TrendingUp },
];
const MAX_REQUEST_MESSAGES = 8;
const MAX_REQUEST_MESSAGE_LENGTH = 1_200;
const MAX_REQUEST_HISTORY_LENGTH = 4_000;

/** Keeps the newest contiguous chat context within the assistant API's message and character limits. */
function buildRequestMessages(messages: Message[]) {
  const recentMessages = messages
    .filter((message) => message.content.trim().length > 0)
    .slice(-MAX_REQUEST_MESSAGES);
  const selected: Message[] = [];
  let totalLength = 0;

  for (let index = recentMessages.length - 1; index >= 0; index -= 1) {
    const message = recentMessages[index];
    const shortenedContent = message.content.length > MAX_REQUEST_MESSAGE_LENGTH
      ? `${message.content.slice(0, MAX_REQUEST_MESSAGE_LENGTH - 1).trimEnd()}…`
      : message.content;
    if (totalLength + shortenedContent.length > MAX_REQUEST_HISTORY_LENGTH) break;
    selected.push({ role: message.role, content: shortenedContent });
    totalLength += shortenedContent.length;
  }

  return selected.reverse();
}

/** Loads and validates a bounded conversation from the current user’s local storage key. */
function readConversation(storageKey: string): Message[] {
  try {
    const saved = localStorage.getItem(storageKey);
    if (!saved) return [];
    const parsed: unknown = JSON.parse(saved);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((message): message is Message =>
        typeof message === "object" && message !== null &&
        ((message as Message).role === "user" || (message as Message).role === "assistant") &&
        typeof (message as Message).content === "string",
      )
      .filter((message) => message.content.length > 0)
      .map((message) => ({ ...message, interrupted: message.interrupted === true }))
      .slice(-40);
  } catch {
    return [];
  }
}

/** Converts supported bold and italic Markdown into React elements without injecting HTML. */
function renderInlineMarkdown(text: string, keyPrefix: string) {
  return text.split(/(\*\*[^*]+\*\*|\*[^*\n]+\*)/g).map((part, index) => {
    if (part.startsWith("**") && part.endsWith("**")) {
      return <strong key={`${keyPrefix}-${index}`}>{part.slice(2, -2)}</strong>;
    }
    if (part.startsWith("*") && part.endsWith("*")) {
      return <em key={`${keyPrefix}-${index}`}>{part.slice(1, -1)}</em>;
    }
    return <span key={`${keyPrefix}-${index}`}>{part}</span>;
  });
}

/** Splits one Markdown table row into trimmed cell values. */
function splitTableRow(line: string) {
  const trimmed = line.trim().replace(/^\|/, "").replace(/\|$/, "");
  return trimmed.split("|").map((cell) => cell.trim());
}

/** Recognizes Markdown table separator rows, including left, right, and centered alignment markers. */
function isTableDivider(line: string) {
  const cells = splitTableRow(line);
  return cells.length > 0 && cells.every((cell) => /^:?-{3,}:?$/.test(cell));
}

/** Parses a limited safe Markdown subset and renders paragraphs, lists, headings, and real tables. */
function FormattedAnswer({ content }: { content: string }) {
  const lines = content.replace(/\r\n?/g, "\n").split("\n");
  type Block =
    | { type: "paragraph" | "heading"; content: string }
    | { type: "ordered" | "unordered"; content: string[] }
    | { type: "table"; headers: string[]; rows: string[][] };
  const blocks: Block[] = [];
  let paragraph: string[] = [];

  /** Joins accumulated Markdown lines into one paragraph block before parsing the next block. */
  const flushParagraph = () => {
    if (!paragraph.length) return;
    blocks.push({ type: "paragraph", content: paragraph.join(" ") });
    paragraph = [];
  };

  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index].trim();
    if (!line) {
      flushParagraph();
      continue;
    }

    if (line.includes("|") && index + 1 < lines.length && isTableDivider(lines[index + 1].trim())) {
      flushParagraph();
      const headers = splitTableRow(line);
      const rows: string[][] = [];
      index += 1;
      while (index + 1 < lines.length && lines[index + 1].trim().includes("|")) {
        index += 1;
        rows.push(splitTableRow(lines[index]));
      }
      blocks.push({ type: "table", headers, rows });
      continue;
    }

    const heading = line.match(/^#{1,3}\s+(.+)$/);
    if (heading) {
      flushParagraph();
      blocks.push({ type: "heading", content: heading[1] });
      continue;
    }

    const ordered = line.match(/^\d+[.)]\s+(.+)$/);
    const unordered = line.match(/^[-*•]\s+(.+)$/);
    if (ordered || unordered) {
      flushParagraph();
      const type = ordered ? "ordered" : "unordered";
      const items = [ordered?.[1] ?? unordered![1]];
      while (index + 1 < lines.length) {
        const nextLine = lines[index + 1].trim();
        const nextItem = type === "ordered"
          ? nextLine.match(/^\d+[.)]\s+(.+)$/)
          : nextLine.match(/^[-*•]\s+(.+)$/);
        if (!nextItem) break;
        items.push(nextItem[1]);
        index += 1;
      }
      blocks.push({ type, content: items });
      continue;
    }

    paragraph.push(line);
  }
  flushParagraph();

  return (
    <div className="dashboard-ai-answer-content">
      {blocks.map((block, index) => {
        if (block.type === "heading") {
          return <h3 key={index}>{renderInlineMarkdown(block.content as string, `heading-${index}`)}</h3>;
        }
        if (block.type === "table") {
          return (
            <div className="dashboard-ai-table-wrap" key={index}>
              <table className="dashboard-ai-table">
                <thead>
                  <tr>{block.headers.map((header, columnIndex) => (
                    <th key={columnIndex} scope="col">{renderInlineMarkdown(header, `table-head-${index}-${columnIndex}`)}</th>
                  ))}</tr>
                </thead>
                <tbody>
                  {block.rows.map((row, rowIndex) => (
                    <tr key={rowIndex}>
                      {block.headers.map((_, columnIndex) => (
                        <td key={columnIndex}>{renderInlineMarkdown(row[columnIndex] ?? "", `table-cell-${index}-${rowIndex}-${columnIndex}`)}</td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          );
        }
        if (block.type === "ordered" || block.type === "unordered") {
          const List = block.type === "ordered" ? "ol" : "ul";
          return (
            <List key={index}>
              {(block.content as string[]).map((item, itemIndex) => (
                <li key={itemIndex}>{renderInlineMarkdown(item, `list-${index}-${itemIndex}`)}</li>
              ))}
            </List>
          );
        }
        const paragraph = block.content as string;
        if (/^\*\*[^*]+\*\*$/.test(paragraph)) {
          return <h3 key={index}>{renderInlineMarkdown(paragraph, `heading-${index}`)}</h3>;
        }
        return <p key={index}>{renderInlineMarkdown(paragraph, `paragraph-${index}`)}</p>;
      })}
    </div>
  );
}

/** Removes incomplete formatting markers so a partial typewriter response remains readable. */
function cleanPartialMarkdown(content: string) {
  return content
    .replace(/^(\s*)\*(\s+)/gm, "$1- $2")
    .replace(/^#{1,3}\s*/gm, "")
    .replace(/\*/g, "");
}

/** Manages the user-scoped chat history, account-specific request scope, response animation, and accessible assistant panel. */
export default function WorkforceAssistant({
  storageScope,
  accountCode,
  accountName,
}: {
  storageScope: string;
  accountCode?: string;
  accountName?: string;
}) {
  const [open, setOpen] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [messages, setMessages] = useState<Message[]>([]);
  const [deliveryAnimation, setDeliveryAnimation] = useState<DeliveryAnimation | null>(null);
  const [conversationRestored, setConversationRestored] = useState(false);
  const [draft, setDraft] = useState("");
  const [error, setError] = useState("");
  const [sending, setSending] = useState(false);
  const [providerQuota, setProviderQuota] = useState<ProviderQuota | null>(null);
  const [typingMessageIndex, setTypingMessageIndex] = useState<number | null>(null);
  const [typedCharacterCount, setTypedCharacterCount] = useState(0);
  const busy = sending || typingMessageIndex !== null;
  const promptSuggestions = accountCode
    ? [
        { label: "What are this account’s top exit reasons?", icon: ChartColumnIncreasing },
        { label: "Show this account’s quarterly exits", icon: TrendingUp },
        { label: "Summarize this account’s workforce", icon: Building2 },
      ]
    : suggestions;
  const triggerRef = useRef<HTMLButtonElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const messagesRef = useRef<HTMLDivElement>(null);
  const deliveryOverlayRef = useRef<HTMLDivElement>(null);
  const deliveryTargetRef = useRef<HTMLParagraphElement>(null);
  const requestControllerRef = useRef<AbortController | null>(null);
  const storageKey = `operation-system:dashboard-ai:${storageScope}${accountCode ? `:account:${accountCode}` : ""}`;

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setMessages(readConversation(storageKey));
      setConversationRestored(true);
    }, 0);
    return () => window.clearTimeout(timer);
  }, [storageKey]);

  useEffect(() => {
    if (!conversationRestored || sending || typingMessageIndex !== null) return;
    const completedMessages = messages.filter((message) => message.content.length > 0).slice(-40);
    try {
      if (completedMessages.length) {
        localStorage.setItem(storageKey, JSON.stringify(completedMessages));
      } else {
        localStorage.removeItem(storageKey);
      }
    } catch {
      // Keep the assistant usable if browser storage is disabled or full.
    }
  }, [conversationRestored, messages, sending, storageKey, typingMessageIndex]);

  useEffect(() => {
    if (!open) return;
    inputRef.current?.focus();
    /** Closes the dialog on Escape and traps Tab navigation within the open assistant. */
    const manageDialogKeyboard = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setOpen(false);
        setDeliveryAnimation(null);
        requestAnimationFrame(() => triggerRef.current?.focus());
        return;
      }
      if (event.key !== "Tab") return;

      const controls = Array.from(document.querySelectorAll<HTMLElement>(
        ".dashboard-ai-panel button:not(:disabled), .dashboard-ai-panel input:not(:disabled)",
      ));
      const first = controls[0];
      const last = controls.at(-1);
      if (!first || !last) return;
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };
    document.addEventListener("keydown", manageDialogKeyboard);
    return () => document.removeEventListener("keydown", manageDialogKeyboard);
  }, [open]);

  useEffect(() => {
    if (open && !sending) inputRef.current?.focus();
  }, [open, sending]);

  useEffect(() => {
    const container = messagesRef.current;
    if (open && container) container.scrollTop = container.scrollHeight;
  }, [messages, open, sending, typedCharacterCount]);

  useEffect(() => {
    const overlay = deliveryOverlayRef.current;
    const target = deliveryTargetRef.current;
    if (!open || !deliveryAnimation || !overlay || !target) return;

    const targetRect = target.getBoundingClientRect();
    const animation = overlay.animate([
      {
        left: `${deliveryAnimation.from.left}px`,
        top: `${deliveryAnimation.from.top}px`,
        width: `${deliveryAnimation.from.width}px`,
        height: `${deliveryAnimation.from.height}px`,
        borderRadius: "999px",
        opacity: 1,
      },
      {
        left: `${targetRect.left}px`,
        top: `${targetRect.top}px`,
        width: `${targetRect.width}px`,
        height: `${targetRect.height}px`,
        borderRadius: "14px",
        opacity: 1,
      },
    ], {
      duration: 560,
      easing: "cubic-bezier(0.22, 1, 0.36, 1)",
      fill: "both",
    });
    animation.onfinish = () => setDeliveryAnimation(null);
    return () => {
      animation.onfinish = null;
      animation.cancel();
    };
  }, [deliveryAnimation, open]);

  useEffect(() => {
    if (typingMessageIndex === null) return;
    const answer = messages[typingMessageIndex]?.content;
    if (!answer) return;

    const totalCharacters = Array.from(answer).length;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      const timer = window.setTimeout(() => {
        setTypedCharacterCount(totalCharacters);
        setTypingMessageIndex(null);
      }, 0);
      return () => window.clearTimeout(timer);
    }
    const timer = window.setTimeout(() => {
      if (typedCharacterCount >= totalCharacters) {
        setTypingMessageIndex(null);
        return;
      }
      const step = Math.max(1, Math.ceil(totalCharacters / 200));
      setTypedCharacterCount((count) => Math.min(totalCharacters, count + step));
    }, 25);
    return () => window.clearTimeout(timer);
  }, [messages, typedCharacterCount, typingMessageIndex]);

  /** Sends the latest question with bounded chat history, animates its delivery, and handles API success or failure. */
  async function ask(question: string, animateFromInput = false) {
    const content = question.trim();
    if (!content || busy) return;
    const inputRect = animateFromInput ? inputRef.current?.getBoundingClientRect() : undefined;
    if (inputRect && !window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setDeliveryAnimation({
        messageIndex: messages.length,
        content,
        from: { left: inputRect.left, top: inputRect.top, width: inputRect.width, height: inputRect.height },
      });
    } else {
      setDeliveryAnimation(null);
    }
    const nextMessages: Message[] = [...messages, { role: "user", content }];
    setMessages([...nextMessages, { role: "assistant", content: "" }]);
    setTypingMessageIndex(null);
    setTypedCharacterCount(0);
    setDraft("");
    setError("");
    setSending(true);

    const controller = new AbortController();
    requestControllerRef.current = controller;
    try {
      const response = await fetch("/api/dashboard/assistant", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        cache: "no-store",
        signal: controller.signal,
        body: JSON.stringify({
          messages: buildRequestMessages(nextMessages),
          ...(accountCode ? { accountCode } : {}),
        }),
      });
      const quota = response.headers.get("x-groq-quota");
      if (quota) setProviderQuota(JSON.parse(quota) as ProviderQuota);
      if (!response.ok) {
        const result = await response.json() as { error?: string };
        throw new Error(result.error || "Could not get an answer.");
      }
      const result = await response.json() as { answer?: string; error?: string; quota?: ProviderQuota | null };
      if (result.quota) setProviderQuota(result.quota);
      if (controller.signal.aborted) return;
      if (!result.answer) throw new Error("The free model did not return an answer. Please try again.");

      setMessages((current) => {
        const last = current.at(-1);
        if (last?.role === "assistant") {
          return [...current.slice(0, -1), { ...last, content: result.answer! }];
        }
        return [...current, { role: "assistant", content: result.answer! }];
      });
      setTypedCharacterCount(0);
      setTypingMessageIndex(nextMessages.length);
    } catch (reason) {
      if (controller.signal.aborted) {
        setMessages((current) => {
          const last = current.at(-1);
          return last?.role === "assistant" && !last.content ? current.slice(0, -1) : current;
        });
        return;
      }
      setMessages((current) => {
        const last = current.at(-1);
        return last?.role === "assistant" && !last.content ? current.slice(0, -1) : current;
      });
      setError(reason instanceof Error ? reason.message : "Could not get an answer. Please try again.");
    } finally {
      if (requestControllerRef.current === controller) requestControllerRef.current = null;
      setSending(false);
    }
  }

  /** Aborts an in-flight answer or keeps only the portion already shown by the typewriter. */
  function stopGeneration() {
    requestControllerRef.current?.abort();
    requestControllerRef.current = null;
    if (typingMessageIndex !== null) {
      const partialContent = Array.from(messages[typingMessageIndex]?.content ?? "")
        .slice(0, typedCharacterCount)
        .join("")
        .trimEnd();
      setMessages((current) => current.map((message, index) =>
        index === typingMessageIndex
          ? { ...message, content: partialContent, interrupted: Boolean(partialContent) }
          : message,
      ).filter((message) => message.content.length > 0));
      setTypingMessageIndex(null);
      setTypedCharacterCount(0);
    } else {
      setMessages((current) => {
        const last = current.at(-1);
        return last?.role === "assistant" && !last.content ? current.slice(0, -1) : current;
      });
    }
    setError("");
    setSending(false);
  }

  /** Prevents native form navigation and sends the typed question through the assistant flow. */
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void ask(draft, true);
  }

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        className="dashboard-ai-trigger"
        data-account-scoped={accountCode ? "true" : undefined}
        onClick={() => setOpen(true)}
        aria-haspopup="dialog"
        aria-expanded={open}
      >
        <span className="dashboard-ai-trigger-mark"><Sparkles size={15} strokeWidth={2} aria-hidden="true" /></span>
        <span>Ask AI</span>
      </button>

      {open && (
        <>
          <button type="button" className="dashboard-ai-scrim" aria-label="Close AI assistant" onClick={() => {
            setOpen(false);
            setDeliveryAnimation(null);
            requestAnimationFrame(() => triggerRef.current?.focus());
          }} />
          <aside
            role="dialog"
            aria-modal="true"
            aria-labelledby="dashboard-ai-title"
            className={`dashboard-ai-panel${expanded ? " dashboard-ai-panel-expanded" : ""}`}
          >
            <header className="dashboard-ai-header">
              <div className="flex min-w-0 items-center gap-3">
                <span className="dashboard-ai-icon"><Sparkles size={19} aria-hidden="true" /></span>
                <div className="min-w-0">
                  <h2 id="dashboard-ai-title" className="text-base font-bold">AI Workforce Analyst</h2>
                  <p className="dashboard-ai-subtitle text-xs">{accountName ? `Answers about ${accountName}` : accountCode ? `Answers about account ${accountCode}` : "Answers from your dashboard data"}</p>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  className="dashboard-ai-new-chat"
                  aria-label="Start a new conversation"
                  title="Start a new conversation"
                  disabled={busy}
                  onClick={() => {
                    try {
                      localStorage.removeItem(storageKey);
                    } catch {
                      // The new conversation still starts if browser storage is unavailable.
                    }
                    setMessages([]);
                    setError("");
                    setDraft("");
                    setTypingMessageIndex(null);
                    setTypedCharacterCount(0);
                    inputRef.current?.focus();
                  }}
                >
                  <Plus size={17} strokeWidth={2.2} aria-hidden="true" />
                </button>
                <button
                  type="button"
                  className="dashboard-ai-expand"
                  aria-label={expanded ? "Restore chatbot size" : "Expand chatbot to full screen"}
                  title={expanded ? "Restore size" : "Full screen"}
                  aria-pressed={expanded}
                  onClick={() => setExpanded((current) => !current)}
                >
                  {expanded
                    ? <Minimize2 size={17} aria-hidden="true" />
                    : <Maximize2 size={17} aria-hidden="true" />}
                </button>
                <button type="button" className="dashboard-ai-close" onClick={() => {
                  setOpen(false);
                  setDeliveryAnimation(null);
                  requestAnimationFrame(() => triggerRef.current?.focus());
                }} aria-label="Close AI assistant"><X size={19} /></button>
              </div>
            </header>

            <div ref={messagesRef} className="dashboard-ai-messages" aria-live={busy ? "off" : "polite"}>
              {!messages.length && (
                <div className="dashboard-ai-welcome">
                  <span className="dashboard-ai-welcome-mark"><BrainCircuit size={25} strokeWidth={1.7} aria-hidden="true" /></span>
                  <h3 className="mt-3 text-lg font-bold">What would you like to know?</h3>
                  <p className="dashboard-ai-subtitle mt-1 max-w-sm text-center text-sm">Ask about staffing, recorded exits, or trends in the workforce data available to you.</p>
                  <div className="mt-5 flex max-w-md flex-wrap justify-center gap-2">
                    {promptSuggestions.map(({ label, icon: SuggestionIcon }) => (
                      <button key={label} type="button" disabled={busy} className="dashboard-ai-suggestion" onClick={() => void ask(label)}>
                        <SuggestionIcon size={15} strokeWidth={1.9} aria-hidden="true" />
                        <span>{label}</span>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {messages.map((message, index) => {
                const isDeliveryTarget = message.role === "user" && deliveryAnimation?.messageIndex === index;
                return (
                  <div key={`${index}-${message.role}`} className={`dashboard-ai-message-row ${message.role === "user" ? "justify-end" : "justify-start"}`}>
                    {message.role === "assistant" && <span className="dashboard-ai-message-icon"><Sparkles size={15} aria-hidden="true" /></span>}
                    {message.role === "assistant" ? (
                      message.content ? (
                        <div className="dashboard-ai-answer-wrap">
                          <div className="dashboard-ai-bubble dashboard-ai-answer-bubble">
                            <FormattedAnswer content={typingMessageIndex === index
                              ? cleanPartialMarkdown(Array.from(message.content).slice(0, typedCharacterCount).join(""))
                              : message.content} />
                          </div>
                          <span className="dashboard-ai-source"><Database size={11} aria-hidden="true" /> Workforce dashboard data</span>
                          {message.interrupted && <span className="dashboard-ai-response-stopped">Response stopped</span>}
                        </div>
                      ) : sending ? (
                        <div className="dashboard-ai-inline-loading"><LoaderCircle size={15} className="animate-spin" /> Preparing your answer…</div>
                      ) : null
                    ) : (
                      <p
                        ref={isDeliveryTarget ? deliveryTargetRef : undefined}
                        className={`dashboard-ai-bubble dashboard-ai-user-bubble${isDeliveryTarget ? " dashboard-ai-delivery-target" : ""}`}
                      >{message.content}</p>
                    )}
                  </div>
                );
              })}
              {error && <p role="alert" className="dashboard-ai-error">{error}</p>}
            </div>

            <footer className="dashboard-ai-composer">
              <form className="dashboard-ai-form" onSubmit={submit}>
                <label className="sr-only" htmlFor="dashboard-ai-input">Ask about staffing or attrition</label>
                <textarea
                  ref={inputRef}
                  id="dashboard-ai-input"
                  maxLength={1200}
                  rows={1}
                  value={draft}
                  onChange={(event) => {
                    setDraft(event.target.value);
                    event.currentTarget.style.height = "auto";
                    event.currentTarget.style.height = `${Math.min(event.currentTarget.scrollHeight, 144)}px`;
                  }}
                  onKeyDown={(event) => {
                    if (event.key === "Enter" && !event.shiftKey) {
                      event.preventDefault();
                      if (draft.trim() && !busy) void ask(draft, true);
                    }
                  }}
                  placeholder="Ask about staffing or attrition…"
                  disabled={sending}
                />
                {busy ? (
                  <button type="button" className="dashboard-ai-stop" aria-label="Stop response" title="Stop response" onClick={stopGeneration}>
                    <Square size={14} fill="currentColor" aria-hidden="true" />
                  </button>
                ) : (
                  <button type="submit" aria-label="Send question" disabled={!draft.trim()}><Send size={17} aria-hidden="true" /></button>
                )}
              </form>
              <p className="dashboard-ai-footnote"><ShieldCheck size={12} aria-hidden="true" /> AI can make mistakes. Verify important figures against the dashboard.</p>
              {providerQuota && <p className="dashboard-ai-footnote" aria-live="polite">
                Groq free plan: 30 requests/min · {providerQuota.tokensRemaining ?? "—"} tokens remaining this minute
              </p>}
            </footer>
          </aside>
          {deliveryAnimation && (
            <div
              ref={deliveryOverlayRef}
              className="dashboard-ai-bubble dashboard-ai-user-bubble dashboard-ai-delivery-overlay"
              style={{
                left: deliveryAnimation.from.left,
                top: deliveryAnimation.from.top,
                width: deliveryAnimation.from.width,
                height: deliveryAnimation.from.height,
              }}
              aria-hidden="true"
            >
              <span>{deliveryAnimation.content}</span>
            </div>
          )}
        </>
      )}
    </>
  );
}
