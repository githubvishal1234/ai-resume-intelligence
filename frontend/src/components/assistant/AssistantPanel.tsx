import { useMutation } from "@tanstack/react-query";
import { ArrowRight, Loader2, MessageCircle, RotateCcw, Send, X } from "lucide-react";
import { useEffect, useId, useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import { createPortal } from "react-dom";
import { Link } from "react-router-dom";
import { ApiErrorText } from "@/components/ui/ApiErrorText";
import { Button } from "@/components/ui/Button";
import { useCapabilities } from "@/hooks/useCapabilities";
import { cn } from "@/lib/cn";
import { assistantService, type ChatMessage, type ChatReply } from "@/services/assistantService";

type Turn = ChatMessage & { links?: ChatReply["links"] };

const SUGGESTIONS = [
  "Which skills am I missing for my saved jobs?",
  "How can I make my resume summary stronger?",
  "Which applications need a follow-up?",
  "What should I do next in my job search?",
];
/** How much of the conversation is sent with each question (the server accepts 20). */
const HISTORY = 12;

/**
 * The career assistant: a chat about the user's own resume, saved jobs, matches and
 * applications. Opens from a button on every app page; the conversation lives here only
 * (it is gone on reload) and each question sends it to the server, which stores nothing.
 */
export function AssistantPanel() {
  const [open, setOpen] = useState(false);
  const [turns, setTurns] = useState<Turn[]>([]);
  const [text, setText] = useState("");
  const id = useId();
  const input = useRef<HTMLTextAreaElement>(null);
  const end = useRef<HTMLDivElement>(null);
  const caps = useCapabilities();
  const ai = caps.data?.ai;
  const provider = ai?.provider ? ai.provider.charAt(0).toUpperCase() + ai.provider.slice(1) : "the AI provider";

  const ask = useMutation({
    mutationFn: (history: Turn[]) => assistantService.chat(history.slice(-HISTORY).map(({ role, content }) => ({ role, content }))),
    onSuccess: (reply) => setTurns((t) => [...t, { role: "assistant", content: reply.reply, links: reply.links }]),
  });

  useEffect(() => {
    if (open) input.current?.focus();
  }, [open]);
  useEffect(() => {
    end.current?.scrollIntoView?.({ block: "end" });
  }, [turns, ask.isPending]);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: globalThis.KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open]);

  const send = (question: string) => {
    const q = question.trim();
    if (!q || ask.isPending) return;
    const next: Turn[] = [...turns, { role: "user", content: q.slice(0, 4000) }];
    setTurns(next);
    setText("");
    ask.mutate(next);
  };
  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    send(text);
  };
  const onKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      send(text);
    }
  };

  return (
    <>
      {/* In the header, not floating: a floating button covers the buttons at the page's corner. */}
      <button
        type="button"
        aria-label="Ask the assistant"
        title="Ask the assistant"
        aria-expanded={open}
        aria-controls={id}
        onClick={() => setOpen((o) => !o)}
        className={cn(
          "inline-flex items-center gap-1.5 rounded-control p-2 text-on-surface-variant transition-colors hover:bg-surface-container-low hover:text-on-surface sm:px-2.5",
          open && "bg-surface-container-low text-on-surface",
        )}
      >
        <MessageCircle className="size-[18px]" aria-hidden />
        <span className="hidden text-label-md font-medium sm:inline" aria-hidden>Ask AI</span>
      </button>

      {/* Portal: the header's backdrop blur would trap a fixed panel inside the header's layer. */}
      {open ? createPortal(
        <section
          id={id}
          role="dialog"
          aria-label="Career assistant"
          className="fixed inset-x-0 bottom-0 top-14 z-40 flex origin-top-right animate-menu flex-col border-hairline bg-surface-container-lowest shadow-level-3 sm:inset-x-auto sm:bottom-auto sm:right-6 sm:top-16 sm:h-[min(600px,calc(100dvh-5rem))] sm:w-[400px] sm:rounded-card sm:border"
        >
          <header className="flex items-center justify-between gap-2 border-b border-hairline px-4 py-3">
            <div className="min-w-0">
              <h2 className="font-display text-headline-sm text-on-surface">Career assistant</h2>
              <p className="text-body-sm text-on-surface-variant">Answers from your own resume, jobs and applications.</p>
            </div>
            <div className="flex shrink-0 items-center gap-1">
              {turns.length ? (
                <Button variant="ghost" size="sm" aria-label="Start a new conversation" icon={<RotateCcw className="size-4" aria-hidden />} onClick={() => { setTurns([]); ask.reset(); }} />
              ) : null}
              <Button variant="ghost" size="sm" aria-label="Close assistant" icon={<X className="size-4" aria-hidden />} onClick={() => setOpen(false)} />
            </div>
          </header>

          <div className="flex-1 space-y-3 overflow-y-auto px-4 py-4" aria-live="polite">
            {ai && !ai.configured ? (
              <p className="rounded-control border border-hairline bg-surface-container-low p-3 text-body-md text-on-surface-variant">
                The assistant needs AI, which isn't switched on in this deployment. Everything else in the app works without it.
              </p>
            ) : turns.length === 0 ? (
              <>
                <p className="text-body-md text-on-surface-variant">
                  Ask about your resume, the jobs you've saved, your matches or your applications. It never makes up experience you don't have.
                </p>
                <ul className="space-y-2">
                  {SUGGESTIONS.map((s) => (
                    <li key={s}>
                      <button
                        type="button"
                        onClick={() => send(s)}
                        className="w-full rounded-control border border-hairline px-3 py-2 text-left text-body-md text-on-surface transition-colors hover:bg-surface-container-low"
                      >
                        {s}
                      </button>
                    </li>
                  ))}
                </ul>
              </>
            ) : (
              turns.map((t, i) => (
                <div key={i} className={cn("flex", t.role === "user" ? "justify-end" : "justify-start")}>
                  <div
                    className={cn(
                      "max-w-[85%] rounded-card px-3 py-2 text-body-md",
                      t.role === "user" ? "bg-primary text-on-primary" : "border border-hairline bg-surface-container-low text-on-surface",
                    )}
                  >
                    <span className="sr-only">{t.role === "user" ? "You said: " : "Assistant: "}</span>
                    <p className="whitespace-pre-wrap break-words">{t.content}</p>
                    {t.links?.length ? (
                      <ul className="mt-2 flex flex-wrap gap-1.5">
                        {t.links.map((l) => (
                          <li key={l.path}>
                            <Link
                              to={l.path}
                              onClick={() => window.matchMedia?.("(max-width: 639px)").matches && setOpen(false)}
                              className="inline-flex items-center gap-1 rounded-full border border-hairline-strong bg-surface-container-lowest px-2.5 py-0.5 text-label-md text-primary hover:underline"
                            >
                              {l.label} <ArrowRight className="size-3" aria-hidden />
                            </Link>
                          </li>
                        ))}
                      </ul>
                    ) : null}
                  </div>
                </div>
              ))
            )}
            {ask.isPending ? (
              <p role="status" className="inline-flex items-center gap-2 text-body-md text-on-surface-variant">
                <Loader2 className="size-4 animate-spin" aria-hidden /> Thinking…
              </p>
            ) : null}
            {ask.isError ? (
              <div role="alert" className="rounded-control border border-critical-border bg-critical-surface p-3 text-body-md text-critical-ink">
                <ApiErrorText error={ask.error} />{" "}
                <button type="button" className="font-semibold underline" onClick={() => ask.mutate(turns)}>
                  Try again
                </button>
              </div>
            ) : null}
            <div ref={end} />
          </div>

          <form onSubmit={onSubmit} className="border-t border-hairline p-3">
            <div className="flex items-end gap-2">
              <label htmlFor={`${id}-q`} className="sr-only">Your question</label>
              <textarea
                id={`${id}-q`}
                ref={input}
                rows={2}
                value={text}
                maxLength={4000}
                onChange={(e) => setText(e.target.value)}
                onKeyDown={onKeyDown}
                placeholder="Ask about your resume or job search"
                disabled={ai ? !ai.configured : false}
                className="min-h-11 flex-1 resize-none rounded-control border border-hairline bg-surface-container-lowest px-3 py-2 text-body-md text-on-surface placeholder:text-placeholder focus:border-primary focus:shadow-focus focus:outline-none disabled:bg-surface-container-low"
              />
              <Button
                type="submit"
                aria-label="Send"
                icon={ask.isPending ? undefined : <Send className="size-4" aria-hidden />}
                loading={ask.isPending}
                disabledReason={!text.trim() ? "Type a question first." : ai && !ai.configured ? "AI isn't switched on." : undefined}
              />
            </div>
            <p className="mt-2 text-body-sm text-on-surface-variant">
              Each question sends your resume, saved jobs and applications to {provider} and uses one of today's AI requests. Nothing is saved.
            </p>
          </form>
        </section>,
        document.body,
      ) : null}
    </>
  );
}
