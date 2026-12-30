import { ChevronRight, Lightbulb, Mic, MicOff, RotateCcw, Send, SkipForward, Volume2, VolumeX } from "lucide-react";
import { useCallback, useEffect, useId, useRef, useState } from "react";
import { Navigate, useParams } from "react-router-dom";
import { ProofIcon } from "@/components/brand/Proof";
import { FilmLayer } from "@/components/interview/FilmLayer";
import { filmOf, playFilm } from "@/components/interview/films";
import { Interviewer, INTERVIEWER } from "@/components/interview/Interviewer";
import { Words } from "@/components/interview/Words";
import { AiDataNote } from "@/components/system/AiDataNote";
import { ApiErrorText } from "@/components/ui/ApiErrorText";
import { Button, ButtonLink } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Field, Input, Textarea } from "@/components/ui/Field";
import { Notice } from "@/components/ui/Notice";
import { Pill } from "@/components/ui/Pill";
import { ErrorState, PageLoading } from "@/components/ui/States";
import { useCapabilities } from "@/hooks/useCapabilities";
import { useAskInterviewer, useCompletePractice, useEvaluateAnswer, usePracticeSession, useSaveAnswer } from "@/hooks/useInterview";
import { useSession } from "@/hooks/useSession";
import { useUnsavedGuard } from "@/hooks/useUnsavedGuard";
import { cn } from "@/lib/cn";
import { canListen, command, listen, loadVoices, pieces, sentences, speak, type ListenProblem, type Speech } from "@/lib/speech";
import { countWords } from "@/lib/words";
import { PageHeader } from "@/pages/resumes/common";
import { CATEGORY_LABEL, interviewService, type PracticeAnswer, type PracticeSession } from "@/services/interviewService";

const MAX_ANSWER = 10_000;
const { name: HER } = INTERVIEWER;

/** A spoken practice interview: Ananya asks each question aloud, listens, and says what she thinks. */
export function LiveInterviewPage() {
  const { sessionId = "" } = useParams();
  const session = usePracticeSession(sessionId);
  const me = useSession();
  const caps = useCapabilities();
  const [open, setOpen] = useState(false); // once begun, finishing it must not close the room
  useEffect(loadVoices, []);
  if (session.isPending || me.isPending || caps.isPending) return <PageLoading label="Getting the interview ready" />;
  if (session.isError && !session.data) return <ErrorState error={session.error} onRetry={() => void session.refetch()} />;
  if (!session.data.questions.length) return <ErrorState error={new Error("This session has no questions.")} />;
  if (session.data.status === "completed" && !open) return <Navigate to={`/interview/sessions/${sessionId}`} replace />;
  const firstName = me.data?.user.display_name.trim().split(/\s+/)[0] ?? "";
  return <Room session={session.data} firstName={firstName} ai={caps.data?.ai.configured === true} ownVoice={caps.data?.voice.configured === true} films={caps.data?.voice.own === true} onBegin={() => setOpen(true)} />;
}

type Phase = "ready" | "answering" | "thinking" | "reviewed" | "finished";
type Feedback = NonNullable<PracticeAnswer["feedback"]>;
const HOW = "How should I answer this question?";

const ASKS = ["Let me ask you one more thing.", "That makes me want to ask:", "An interviewer might then ask:"];

/** Her reaction to an answer, in her own words where there are any. `turn` varies how she asks on. */
function reaction(f: Feedback, turn: number): string {
  if (f.spoken) return f.follow_up ? `${f.spoken} ${ASKS[turn % ASKS.length]} ${f.follow_up}` : f.spoken;
  const [good] = f.strengths ?? [];
  const [better] = f.improvements ?? [];
  return [
    "Thank you.",
    good ? `What worked well: ${good}` : "",
    better ? `What to improve: ${better}` : "",
    f.follow_up ? `I might ask next: ${f.follow_up}` : "",
  ].filter(Boolean).join(" ");
}

function Room({ session: s, firstName, ai, ownVoice, films, onBegin }: { session: PracticeSession; firstName: string; ai: boolean; ownVoice: boolean; films: boolean; onBegin: () => void }) {
  const isAnswered = (id: string) => s.answers.some((a) => a.question_id === id && a.answer);
  const [again] = useState(() => s.questions.every((q) => isAnswered(q.id))); // nothing left to ask, so she asks them all
  const [index, setIndex] = useState(() => Math.max(0, s.questions.findIndex((q) => !isAnswered(q.id))));
  const [phase, setPhase] = useState<Phase>("ready");
  // The sentence she is saying, and the whole text it is in: that can be on the card too. `before`:
  // how many words she says before it.
  const [line, setLine] = useState<{ text: string; before: number } | null>(null);
  const [whole, setWhole] = useState<{ text: string; before: number } | null>(null);
  const [talks, setTalks] = useState(false);
  const [silent, setSilent] = useState(false);
  const [noVoice, setNoVoice] = useState(false);
  const [withVoice, setWithVoice] = useState(canListen);
  const [listening, setListening] = useState(false);
  const [micProblem, setMicProblem] = useState<ListenProblem | null>(null);
  const [text, setText] = useState("");
  const [hearing, setHearing] = useState("");
  const [followUp, setFollowUp] = useState(""); // her follow-up question, while it is being answered
  const [asked, setAsked] = useState<{ said: string; reply: string; check: string[] } | null>(null);
  const [pace, setPace] = useState("");
  const [error, setError] = useState<unknown>(null);

  const save = useSaveAnswer(s.id);
  const evaluate = useEvaluateAnswer(s.id);
  const complete = useCompletePractice(s.id);
  const askHer = useAskInterviewer(s.id);

  const question = s.questions[index]!;
  const saved = s.answers.find((a) => a.question_id === question.id);
  const following = s.questions.findIndex((q, i) => i > index && (again || !isAnswered(q.id))); // -1 when this is the last
  useUnsavedGuard(phase === "answering" && (text + hearing).trim() !== "");

  // Speech and requests go on between renders, so what they need at any moment is kept here.
  // `turn` goes up whenever the conversation moves on: whatever finishes later is too late to act.
  const now = useRef({ turn: 0, text: "", hearing: "", silent: false, mic: withVoice, saving: null as Promise<unknown> | null });
  const pacing = useRef({ from: 0, to: 0, ms: 0, words: 0 });
  const speech = useRef<Speech | null>(null);
  const film = useRef<HTMLVideoElement>(null);
  const saying = useRef(0); // goes up whenever she starts or stops
  const [filmed, setFilmed] = useState(false); // one of her films is what shows
  const stopEar = useRef<(() => void) | null>(null);
  // Her own voice, from our server. When a sentence doesn't come, the browser says the rest of that
  // line and the next line is hers again. After two failures in a row the browser keeps on: better
  // one other voice than two by turns.
  const own = useRef({ works: ownVoice, failed: 0, sounds: new Map<string, Promise<ArrayBuffer>>() });
  const recording = useCallback((sentence: string) => {
    const { sounds } = own.current;
    let sound = sounds.get(sentence);
    if (!sound) {
      sound = interviewService.speech(sentence);
      sound.then(
        () => (own.current.failed = 0),
        () => {
          sounds.delete(sentence);
          own.current.failed++;
          own.current.works = own.current.failed < 2;
        },
      );
      sounds.set(sentence, sound);
    }
    return sound.then((bytes) => bytes.slice(0)); // playing it uses it up
  }, []);
  const desk = useRef<HTMLDivElement>(null);

  // Whatever is new goes where the eyes, the keyboard and a screen reader are.
  useEffect(() => {
    if (phase === "ready" || phase === "thinking") return;
    const start = desk.current?.querySelector<HTMLElement>("[data-start]");
    start?.focus({ preventScroll: true });
    if (window.matchMedia?.("(width < 64rem)").matches) desk.current?.scrollIntoView?.({ block: "start" }); // up to her
    else start?.scrollIntoView?.({ block: "nearest" });
  }, [phase, index, followUp]);
  useEffect(() => {
    if (asked) desk.current?.querySelector("[data-reply]")?.scrollIntoView?.({ block: "nearest" });
  }, [asked]);

  const write = (value: string) => {
    now.current.text = value;
    setText(value);
  };
  const switchMic = (on: boolean) => {
    now.current.mic = on;
    setWithVoice(on);
  };
  const mute = (on: boolean) => {
    now.current.silent = on;
    setSilent(on);
  };
  const hush = useCallback(() => {
    const talking = speech.current;
    saying.current++;
    speech.current = null;
    talking?.stop();
    setTalks(false);
    setFilmed(false);
    setLine(null);
    setWhole(null);
  }, []);
  const closeEar = useCallback(() => {
    stopEar.current?.();
    stopEar.current = null;
    now.current.hearing = "";
    setHearing("");
    setListening(false);
    const p = pacing.current;
    if (p.from) p.ms += p.to - p.from;
    p.from = 0;
  }, []);
  useEffect(
    () => () => {
      now.current.turn++;
      hush();
      closeEar();
    },
    [hush, closeEar],
  );

  /** Stops listening, and keeps the words it was still working out. */
  const pauseListening = () => {
    const { hearing: rest } = now.current;
    if (rest) {
      pacing.current.words += countWords(rest);
      write(`${now.current.text.trim()} ${rest}`.trim());
    }
    closeEar();
  };
  const noteSpeaking = () => {
    pacing.current.from ||= Date.now();
    pacing.current.to = Date.now();
  };

  // The microphone outlives the render that opened it: it always calls the latest of this.
  const words = useRef<(said: string) => void>(() => undefined);
  const startListening = () => {
    closeEar();
    setMicProblem(null);
    setListening(true);
    stopEar.current = listen({
      onWords: (said) => words.current(said),
      onHearing: (said) => {
        if (said) noteSpeaking();
        now.current.hearing = said;
        setHearing(said);
      },
      onProblem: (problem) => {
        closeEar();
        setMicProblem(problem);
        switchMic(false);
      },
    });
  };

  /** Her film of a line, where there is one: it has her own voice, so only while the rest has it too. */
  const filmFor = (line_: string) => (films && own.current.works ? filmOf(line_) : null);
  const onPiece = (text_: string, before: number) => setLine({ text: text_, before });
  const speaks = (words_: string) =>
    speak(words_, {
      recordings: own.current.works ? recording : undefined,
      silent: now.current.silent,
      onPiece,
      onNoVoice: () => {
        setNoVoice(true);
        mute(true);
      },
    });
  /** Waits until she has said it. False when something else has taken over. */
  const heard = async (mine: Speech) => {
    speech.current = mine;
    await mine.done;
    return speech.current === mine;
  };
  /**
   * Says it, and first the `opening`, with the microphone off so that she doesn't hear herself. Then
   * listens if asked to.
   */
  const say = async (line_: string, thenListen = false, opening = "") => {
    pauseListening();
    hush();
    const turn = saying.current;
    setTalks(true);
    setWhole({ text: line_, before: countWords(opening) });
    const apart = opening !== "" && filmFor(line_) !== null; // a film has only the line itself
    if (apart && !(await heard(speaks(opening)))) return;
    const found = filmFor(line_);
    const shown = found && film.current ? await playFilm(film.current, found, pieces(line_), { silent: now.current.silent, onPiece }) : null;
    if (saying.current !== turn) return shown?.stop();
    if (shown && now.current.silent) film.current!.muted = true; // turned off while it loaded
    setFilmed(shown !== null);
    if (apart) setWhole({ text: line_, before: 0 });
    if (!(await heard(shown ?? speaks(apart ? line_ : opening + line_)))) return;
    speech.current = null;
    setTalks(false);
    setFilmed(false);
    setWhole(null);
    if (thenListen && now.current.mic) startListening();
  };
  /** A text on the card. While she says it, its words come as she gets to them. */
  const inStep = (text_: string) => (whole?.text === text_ && !silent ? <Words {...whole} speech={speech} later="text-on-surface-variant" /> : text_);

  /** Clears the desk for a new answer. */
  const clear = () => {
    now.current.turn++;
    hush();
    closeEar();
    write("");
    pacing.current = { from: 0, to: 0, ms: 0, words: 0 };
    askHer.reset();
    setAsked(null);
    setPace("");
    setError(null);
  };
  const askQuestion = (to: number, opening = "") => {
    clear();
    setFollowUp("");
    setIndex(to);
    setPhase("answering");
    void say(s.questions[to]!.text, true, opening);
  };
  const count = s.questions.filter((q) => again || !isAnswered(q.id)).length;
  const greeting =
    `Hello${firstName ? ` ${firstName}` : ""}, I'm ${HER}. We'll go through ${count === 1 ? "one question" : `${count} questions`} for the ${s.job_title} role. ` +
    `Take your time, and ask me how to answer whenever you like. ${s.answered_count ? "Let's carry on." : "Let's start."} `;
  const goodbye = `That's all from me. Thank you${firstName ? `, ${firstName}` : ""}.`;
  const begin = () => {
    onBegin();
    askQuestion(index, greeting);
  };
  // The start of what she will say next is fetched while she is quiet, so that she answers a click
  // at once. Two sentences: the first can be too short to fetch the second in.
  const upNext = talks || silent ? "" : phase === "ready" ? greeting : phase === "answering" || phase === "reviewed" ? (s.questions[following]?.text ?? goodbye) : "";
  useEffect(() => {
    const [first, second] = sentences(upNext);
    if (!first || !own.current.works) return;
    void recording(first).then(() => (second ? recording(second) : undefined)).catch(() => undefined);
  }, [upNext, recording]);
  const answerAgain = (next = "") => {
    clear();
    setFollowUp(next);
    setPhase("answering");
    if (now.current.mic) startListening();
  };
  const repeat = () => void say(followUp || question.text, phase === "answering");

  /** What is written so far, as it will be saved: a follow-up goes below the first answer. */
  const wholeAnswer = () => {
    const mine = now.current.text.trim();
    return mine && followUp ? `${saved?.answer ?? ""}\n\nFollow-up: ${followUp}\n${mine}` : mine;
  };
  const store = (answer: string) => {
    const saving = save.mutateAsync({
      questionId: question.id,
      input: { answer: answer.slice(0, MAX_ANSWER), self_rating: saved?.self_rating ?? null, notes: saved?.notes ?? "" },
    });
    now.current.saving = saving;
    return saving;
  };
  /** Before moving on: keeps what was written but not sent. False when moving on must not happen. */
  const keepAnswer = async () => {
    pauseListening();
    hush();
    const turn = ++now.current.turn;
    setError(null);
    const answer = phase === "answering" ? wholeAnswer() : "";
    try {
      if (phase === "thinking") await now.current.saving;
      else if (answer && (followUp || !saved?.answer || window.confirm("Replace your saved answer to this question with what you have now?"))) await store(answer);
      return now.current.turn === turn; // not when the page was left meanwhile
    } catch (e) {
      setError(e);
      setPhase("answering");
      return false;
    }
  };

  const send = async () => {
    pauseListening();
    hush();
    const answer = wholeAnswer();
    if (!answer) return;
    const turn = ++now.current.turn;
    const late = () => now.current.turn !== turn;
    askHer.reset();
    setError(null);
    setPhase("thinking");
    setPace(paceOf(pacing.current.words, pacing.current.ms / 1000));
    try {
      await store(answer);
    } catch (e) {
      if (late()) return;
      setError(e);
      setPhase("answering");
      return;
    }
    let reply = `Thank you, that's saved. Something to check it against: ${question.tips[0] ?? "did it answer the question?"}`;
    if (ai && !late()) {
      try {
        const done = await evaluate.mutateAsync(question.id);
        const feedback = done.answers.find((a) => a.question_id === question.id)?.feedback;
        if (feedback) reply = reaction(feedback, index);
      } catch (e) {
        if (late()) return;
        setError(e);
        reply = "Thank you. Your answer is saved, but I couldn't look at it just now.";
      }
    }
    if (late()) return;
    setPhase("reviewed");
    void say(reply);
  };

  const talkTo = async (said: string) => {
    if (askHer.isPending) return;
    pauseListening();
    hush();
    setError(null);
    const { turn } = now.current;
    let answer = { reply: `Here is how I would approach it. ${question.tips.join(" ")}`, check: [] as string[] };
    if (ai) {
      try {
        answer = await askHer.mutateAsync({ questionId: question.id, message: said, draft: phase === "answering" ? wholeAnswer().slice(0, MAX_ANSWER) : "", followUp });
      } catch (e) {
        if (now.current.turn !== turn) return;
        setError(e);
      }
    }
    if (now.current.turn !== turn) return;
    setAsked({ said, ...answer });
    void say(answer.reply, phase === "answering");
  };

  const finish = async () => {
    if (!(await keepAnswer())) return;
    const { turn } = now.current;
    try {
      const { answered_count: done, question_count: all } = await complete.mutateAsync();
      if (now.current.turn !== turn) return;
      write("");
      setPhase("finished");
      void say(`${goodbye} You answered ${done} of ${all} questions, and it's all in your review. Good luck!`);
    } catch (e) {
      setError(e);
      // The answer itself is saved by now, so trying again must not save it a second time.
      if (now.current.turn === turn && (phase === "thinking" || now.current.text.trim())) setPhase("reviewed");
    }
  };
  const next = async () => {
    if (following < 0) return finish();
    if (await keepAnswer()) askQuestion(following);
  };

  useEffect(() => {
    words.current = (said) => {
      const order = command(said);
      if (order) pacing.current.from = 0; // not part of the answer
      else {
        noteSpeaking();
        const p = pacing.current;
        p.ms += p.to - p.from; // counted now, so that an order later on drops only its own time
        p.from = p.to;
        p.words += countWords(said);
        write(`${now.current.text.trim()} ${said}`.trim());
      }
      if (order === "repeat") repeat();
      else if (order === "help") void talkTo(HOW);
      else if (order === "next") void next();
    };
  });

  const status = talks ? (line ? "Speaking" : "Thinking") : phase === "thinking" || askHer.isPending ? "Thinking" : listening ? "Listening" : "";
  const live = phase !== "ready" && phase !== "finished";

  return (
    <div>
      <PageHeader
        title={`Interview with ${HER}`}
        description={`${s.job_title} · ${s.questions.length} question${s.questions.length === 1 ? "" : "s"}. ${HER} is an AI interviewer, not a real person.`}
        back={{ to: `/interview/${s.prep_id}`, label: "Questions" }}
        actions={
          live ? (
            <Button variant="secondary" loading={complete.isPending} onClick={() => void finish()}>End interview</Button>
          ) : phase === "ready" ? (
            <ButtonLink to={`/interview/sessions/${s.id}`}>Write answers instead</ButtonLink>
          ) : null
        }
      />
      <div className="grid gap-5 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)] lg:items-start">
        <section aria-label={`Video call with ${HER}`} className="interview-call relative isolate z-[5] overflow-hidden rounded-panel bg-ink-deep ring-1 ring-hairline">
          <Interviewer talks={talks && !filmed} speech={speech} />
          <FilmLayer film={film} shows={filmed} />
          <div className="absolute left-3 top-3 flex items-center gap-2">
            <span className="rounded-full bg-ink-deep/75 px-3 py-1 text-label-sm font-semibold text-on-ink">{HER} · AI {INTERVIEWER.role}</span>
            {status ? (
              <span role="status" className="flex items-center gap-1.5 rounded-full bg-ink-deep/75 px-3 py-1 text-label-sm text-on-ink">
                <span aria-hidden className={listening && !talks ? "size-2 rounded-full bg-[#f87171]" : "size-2 rounded-full bg-[#34d399]"} />
                {status}
              </span>
            ) : null}
          </div>
          {phase !== "ready" && !noVoice ? (
            <button
              type="button"
              aria-label={silent ? `Turn ${HER}'s voice on` : `Turn ${HER}'s voice off`}
              onClick={() => {
                mute(!silent);
                speech.current?.stop();
              }}
              className="absolute right-3 top-3 flex size-9 items-center justify-center rounded-full bg-ink-deep/75 text-on-ink hover:bg-ink-deep"
            >
              {silent ? <VolumeX className="size-4" aria-hidden /> : <Volume2 className="size-4" aria-hidden />}
            </button>
          ) : null}
          {line ? (
            <p
              aria-live={silent ? "polite" : "off"}
              aria-hidden={!talks}
              // Not before her first word, and a moment longer than her last.
              className={cn("absolute inset-x-3 bottom-3 mx-auto w-fit rounded-control bg-ink-deep/80 px-3 py-1.5 text-center text-body-md text-on-ink has-[>span:first-child:empty]:invisible max-sm:text-body-sm", !talks && "opacity-0 transition-opacity delay-1000")}
            >
              {talks && !silent ? <Words {...line} speech={speech} later="opacity-0" /> : line.text}
            </p>
          ) : null}
        </section>

        <div ref={desk} className="interview-desk min-w-0 space-y-4">
          {phase === "ready" ? (
            <Lobby ai={ai} withVoice={withVoice} onVoice={switchMic} onBegin={begin} started={s.answered_count > 0} />
          ) : phase === "finished" ? (
            <Card>
              <h2 data-start tabIndex={-1} className="font-display text-headline-sm text-on-surface focus:outline-none">Interview finished</h2>
              <p className="mt-1 text-body-md text-on-surface-variant">
                You answered {s.answered_count} of {s.question_count} questions. Your answers{ai ? ` and ${HER}'s feedback` : ""} are saved.
              </p>
              <div className="mt-4 flex flex-wrap gap-2">
                <ButtonLink variant="primary" to={`/interview/sessions/${s.id}`}>See my review</ButtonLink>
                <ButtonLink to={`/interview/${s.prep_id}`}>Practice again</ButtonLink>
              </div>
            </Card>
          ) : (
            <>
              <Card>
                <p className="text-label-md text-on-surface-variant">
                  Question {index + 1} of {s.questions.length} · {CATEGORY_LABEL[question.category]}
                </p>
                <h2 data-start={phase === "reviewed" || followUp ? undefined : true} tabIndex={-1} className="mt-1 scroll-mt-20 font-display text-headline-sm text-on-surface focus:outline-none">
                  {inStep(question.text)}
                </h2>
                {followUp ? (
                  <p data-start={phase === "reviewed" ? undefined : true} tabIndex={-1} className="mt-2 scroll-mt-20 rounded-control bg-surface-container-low p-3 text-body-md text-on-surface focus:outline-none">
                    Follow-up: {inStep(followUp)}
                  </p>
                ) : null}
                {noVoice ? <p className="mt-2 text-body-sm text-on-surface-variant">This browser has no voice for {HER}, so her words appear on the video.</p> : null}
                {asked ? (
                  <div data-reply role={silent ? "status" : undefined} className="interview-desk mt-3 rounded-control border border-primary-fixed-dim bg-primary-fixed/30 p-3">
                    <p className="text-body-sm text-on-surface-variant">You asked: {asked.said}</p>
                    <p className="mt-1 whitespace-pre-line text-body-md text-on-surface">{inStep(asked.reply)}</p>
                    {ai ? <p className="mt-2 text-body-sm text-on-surface-variant">A sample is a starting point. Say only what is true for you.</p> : null}
                    {asked.check.length ? <p className="mt-1 flex items-start gap-2 text-body-sm text-on-surface"><ProofIcon state="missing" className="mt-0.5 w-6" />Not from your resume: {asked.check.join(", ")}.</p> : null}
                  </div>
                ) : null}
                {phase === "reviewed" ? (
                  <Review feedback={saved?.feedback ?? null} tips={question.tips} pace={pace} />
                ) : (
                  <>
                    <div className="mt-4">
                      <Field
                        label={followUp ? "Your answer to the follow-up" : "Your answer"}
                        hint={
                          saved?.answer && !followUp && phase === "answering"
                            ? "You have answered this before. Sending a new answer replaces it."
                            : listening
                              ? "Speak normally. Your words appear here, and you can correct them."
                              : undefined
                        }
                      >
                        {({ id, describedBy }) => (
                          <Textarea id={id} aria-describedby={describedBy} rows={4} maxLength={MAX_ANSWER} readOnly={phase === "thinking"} value={text} onChange={(e) => write(e.target.value)} />
                        )}
                      </Field>
                      {hearing ? <p className="mt-1 text-body-sm italic text-on-surface-variant">{hearing}…</p> : null}
                    </div>
                    <div className="mt-4 flex flex-wrap gap-2">
                      <Button
                        loading={phase === "thinking"}
                        disabledReason={text.trim() || hearing ? undefined : "Say or type your answer first."}
                        icon={<Send className="size-4" aria-hidden />}
                        onClick={() => void send()}
                      >
                        I'm done
                      </Button>
                      {canListen() && phase === "answering" ? (
                        listening ? (
                          <Button variant="secondary" icon={<MicOff className="size-4" aria-hidden />} onClick={() => { pauseListening(); switchMic(false); }}>Pause microphone</Button>
                        ) : (
                          <Button variant="secondary" icon={<Mic className="size-4" aria-hidden />} onClick={() => { hush(); switchMic(true); startListening(); }}>
                            {talks && withVoice ? "Answer now" : "Use microphone"}
                          </Button>
                        )
                      ) : null}
                    </div>
                  </>
                )}
                {error ? (
                  <p role="alert" className="mt-3 text-body-sm text-critical"><ApiErrorText error={error} /></p>
                ) : null}
                {micProblem ? (
                  <Notice tone="warning" title={micProblem === "blocked" ? "The microphone is blocked" : "The microphone isn't working"} className="mt-3">
                    {micProblem === "blocked"
                      ? "Allow it for this site in your browser's address bar, then press Use microphone. You can type your answers too."
                      : "Check that one is connected and that you're online. On an iPhone or Mac, also check that Dictation is on in Settings. Then press Use microphone, or type your answers."}
                  </Notice>
                ) : null}
                {phase === "reviewed" ? (
                  <div className="mt-5 flex flex-wrap gap-2">
                    <Button loading={complete.isPending} onClick={() => void next()}>
                      {following < 0 ? "Finish interview" : "Next question"} <ChevronRight className="size-4" aria-hidden />
                    </Button>
                    {saved?.feedback?.follow_up && !followUp ? (
                      <Button variant="secondary" onClick={() => answerAgain(saved.feedback!.follow_up!)}>Answer the follow-up</Button>
                    ) : null}
                    <Button variant="secondary" icon={<RotateCcw className="size-4" aria-hidden />} onClick={() => answerAgain()}>Try again</Button>
                  </div>
                ) : (
                  <div className="mt-4 flex flex-wrap gap-2 border-t border-hairline pt-4">
                    {phase === "answering" ? (
                      <>
                        <Button size="sm" variant="ghost" loading={askHer.isPending} icon={<Lightbulb className="size-4" aria-hidden />} onClick={() => void talkTo(HOW)}>How should I answer?</Button>
                        <Button size="sm" variant="ghost" icon={<RotateCcw className="size-4" aria-hidden />} onClick={repeat}>Repeat</Button>
                      </>
                    ) : null}
                    {/* Not the second half of a double click: that would skip a question nobody has seen. */}
                    <Button size="sm" variant="ghost" loading={complete.isPending} icon={<SkipForward className="size-4" aria-hidden />} onClick={(e) => { if (e.detail < 2) void next(); }}>Skip</Button>
                  </div>
                )}
              </Card>
              {ai && phase !== "thinking" ? <AskBox pending={askHer.isPending} onAsk={(said) => void talkTo(said)} /> : null}
            </>
          )}
        </div>
      </div>
    </div>
  );
}

function Lobby({ ai, withVoice, onVoice, onBegin, started }: { ai: boolean; withVoice: boolean; onVoice: (on: boolean) => void; onBegin: () => void; started: boolean }) {
  const id = useId();
  return (
    <Card aria-labelledby={`${id}-t`}>
      <h2 id={`${id}-t`} className="font-display text-headline-sm text-on-surface">{HER} is ready for you</h2>
      {/* The way in comes first, so that it is in view on a small laptop and on a phone. */}
      {canListen() ? (
        <label className="mt-3 flex items-center gap-2 text-body-md text-on-surface">
          <input type="checkbox" className="size-4 accent-primary" checked={withVoice} onChange={(e) => onVoice(e.target.checked)} aria-describedby={`${id}-p`} />
          I'll speak my answers
        </label>
      ) : (
        <p className="mt-3 text-body-sm text-on-surface-variant">This browser can't turn speech into text, so type your answers. Chrome, Edge and Safari can.</p>
      )}
      <Button className="mt-4 w-full" onClick={onBegin} aria-describedby={`${id}-w`}>{started ? "Continue interview" : "Start interview"}</Button>
      <p id={`${id}-w`} className="mt-2 text-body-sm text-on-surface-variant">{ai || canListen() ? "Before you start, see below where your words go." : ""}</p>
      <ul className="mt-4 list-disc space-y-1.5 pl-5 text-body-md text-on-surface">
        <li>She asks each question aloud. Answer by speaking or typing.</li>
        <li>Not sure? Ask “How should I answer this?” You can also say “repeat” or “next question”.</li>
        <li>{ai ? "After each answer she tells you what worked and what to improve." : "After each answer she gives you a tip to check it against."}</li>
      </ul>
      {/Windows.*(?:Firefox|Edg)\//.test(navigator.userAgent) ? (
        <p className="mt-3 text-body-sm text-on-surface-variant">{HER} sounds best in Google Chrome.</p>
      ) : null}
      {canListen() ? (
        <p id={`${id}-p`} className="mt-4 text-body-sm text-on-surface-variant">
          Your browser asks for the microphone, turns your voice into text, and may speak {HER}'s words. Most browsers use their maker's online service for that,
          such as Google's or Microsoft's. We only ever get the text of your answers, and never a recording.
        </p>
      ) : null}
      <AiDataNote className="mt-4" />
    </Card>
  );
}

function Review({ feedback: f, tips, pace }: { feedback: Feedback | null; tips: string[]; pace: string }) {
  return (
    <div className="mt-4 space-y-3">
      <h3 data-start tabIndex={-1} className="flex scroll-mt-20 items-center gap-2 text-label-md text-on-surface focus:outline-none">
        {f ? <>{HER}'s feedback <Pill tone="brand">{f.score}/5</Pill></> : "Your answer is saved"}
      </h3>
      {f ? (
        <>
          <Points title="What worked" items={f.strengths ?? []} />
          <Points title="To improve" items={f.improvements ?? []} />
          {f.follow_up ? <Points title="She might ask next" items={[f.follow_up]} /> : null}
        </>
      ) : (
        <Points title="Check it against this" items={tips} />
      )}
      {pace ? <p className="text-body-sm text-on-surface-variant">{pace}</p> : null}
    </div>
  );
}

function Points({ title, items }: { title: string; items: string[] }) {
  if (!items.length) return null;
  return (
    <div>
      <p className="text-body-sm text-on-surface-variant">{title}</p>
      <ul className="list-disc pl-5 text-body-md text-on-surface">
        {items.map((t) => (
          <li key={t}>{t}</li>
        ))}
      </ul>
    </div>
  );
}

function AskBox({ pending, onAsk }: { pending: boolean; onAsk: (said: string) => void }) {
  const [said, setSaid] = useState("");
  return (
    <Card>
      <form
        className="flex flex-wrap items-end gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (!said.trim() || pending) return;
          onAsk(said.trim());
          setSaid("");
        }}
      >
        <div className="min-w-0 flex-1 basis-52">
          <Field label={`Ask ${HER} anything about this question`}>
            {({ id }) => <Input id={id} value={said} maxLength={500} placeholder="Give me a sample answer from my resume" onChange={(e) => setSaid(e.target.value)} />}
          </Field>
        </div>
        <Button type="submit" variant="secondary" loading={pending}>Ask</Button>
      </form>
    </Card>
  );
}

/** How long and how fast someone spoke, once there is enough of it to tell. */
function paceOf(words: number, seconds: number): string {
  if (seconds < 10 || words < 15) return "";
  const pace = Math.round((words * 60) / seconds / 5) * 5;
  const time = seconds < 60 ? `${Math.round(seconds)} seconds` : `${Math.floor(seconds / 60)} min ${Math.round(seconds % 60)} s`;
  return `You spoke for ${time}, about ${pace} words a minute${pace > 175 ? ". That is fast, so slow down a little" : pace < 95 ? ". That is slow, so try to pause less" : ", a good pace"}.`;
}
