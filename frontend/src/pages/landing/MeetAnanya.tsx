import { Lightbulb, Square, Volume2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { ProofText } from "@/components/brand/Proof";
import { FilmLayer } from "@/components/interview/FilmLayer";
import { filmOf, playFilm } from "@/components/interview/films";
import { Interviewer, INTERVIEWER } from "@/components/interview/Interviewer";
import { Words } from "@/components/interview/Words";
import { ButtonLink } from "@/components/ui/Button";
import { cn } from "@/lib/cn";
import type { Speech } from "@/lib/speech";
import { helpOf, recordingOf, SAMPLES } from "./ananyaSamples";

const { name: HER } = INTERVIEWER;

/** The practice interviewer on the home page: visitors can hear her ask, and how she would help. */
export function MeetAnanya({ start }: { start: string }) {
  const [at, setAt] = useState(0);
  const [met, setMet] = useState(false); // her clips load only once someone talks to her
  const [talks, setTalks] = useState(false);
  const [line, setLine] = useState<{ text: string; before: number } | null>(null); // what she is saying, after so many words
  const [trouble, setTrouble] = useState("");
  const speech = useRef<Speech | null>(null);
  const turn = useRef(0);
  const film = useRef<HTMLVideoElement>(null);
  const [filmed, setFilmed] = useState(false); // her film is what shows
  const s = SAMPLES[at]!;

  useEffect(
    () => () => {
      turn.current++;
      speech.current?.stop();
    },
    [],
  );

  const say = async (text: string) => {
    const mine = ++turn.current;
    speech.current?.stop();
    setFilmed(false);
    setLine(null);
    setMet(true);
    setTalks(true);
    setTrouble("");
    // Fails without a connection, or when a newer version went live while this page was open.
    const voice = await import("@/lib/speech").catch(() => null);
    if (turn.current !== mine) return;
    if (!voice) {
      setTalks(false);
      setTrouble("Her voice did not load. Check your connection, then open this page again.");
      return;
    }
    const onPiece = (piece: string, before: number) => void (turn.current === mine && setLine({ text: piece, before }));
    const found = filmOf(text);
    const shown = found && film.current ? await playFilm(film.current, found, voice.pieces(text), { onPiece }) : null;
    if (turn.current !== mine) return shown?.stop();
    setFilmed(shown !== null);
    speech.current = shown ?? voice.speak(text, {
      recordings: recordingOf,
      onPiece,
      onNoVoice: () => setTrouble("This browser has no voice for her, so read her words on the picture."),
    });
    await speech.current.done;
    if (turn.current !== mine) return;
    setFilmed(false);
    setTalks(false);
  };
  const hush = () => {
    turn.current++;
    speech.current?.stop();
    setFilmed(false);
    setTalks(false);
    setLine(null);
  };

  return (
    <section id="ananya" aria-labelledby="ananya-title" className="mx-auto max-w-6xl scroll-mt-20 px-4 pb-24 sm:px-6">
      <div className="proof-end">
        <svg viewBox="0 0 48 48" className="absolute left-0 top-0 size-9 overflow-visible lg:size-12" fill="none" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
          <path d="M2 -4v18c0 8 4 12 12 12h1l8 9L43 7" vectorEffect="non-scaling-stroke" className="stroke-proof" />
        </svg>
        <h2 id="ananya-title" className="landing-h2 max-w-3xl">Then {HER} asks you about it</h2>
        <p className="mt-4 max-w-2xl text-body-lg text-on-surface-variant">
          She is an AI interviewer who asks about the job, your own experience and the usual HR questions. Answer her out loud or in writing, as often as you like, before a real person asks.
        </p>
      </div>
      <div className="mt-10 grid gap-8 lg:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)] lg:gap-12">
        <div>
          <div className="relative overflow-hidden rounded-panel">
            {met ? (
              <Interviewer talks={talks && !filmed} speech={speech} />
            ) : (
              <img src={INTERVIEWER.portrait} alt={`${HER}, the AI interviewer`} width={1280} height={720} loading="lazy" className="aspect-video w-full object-cover object-[50%_20%]" />
            )}
            <FilmLayer film={film} shows={filmed} />
            <p className="absolute left-3 top-3 rounded-full bg-ink-deep/75 px-3 py-1 text-label-sm font-semibold text-on-ink">{HER}, AI {INTERVIEWER.role}</p>
            {/* Read out only when she has no voice, so nobody hears the words twice. */}
            <p aria-live={trouble ? "polite" : "off"} aria-hidden={line !== null && !talks} className={cn("absolute inset-x-3 bottom-3 mx-auto w-fit max-w-full rounded-control bg-ink-deep/80 px-4 py-2 text-center text-body-lg text-on-ink has-[>span:first-child:empty]:invisible", !line && "sr-only", !talks && "opacity-0 transition-opacity delay-1000")}>
              {line && talks && !trouble ? <Words {...line} speech={speech} later="opacity-0" /> : line?.text}
            </p>
          </div>
          <div className="mt-4 flex flex-wrap gap-3">
            <button type="button" onClick={() => (talks ? hush() : void say(s.ask))} className="inline-flex h-12 min-w-44 items-center justify-center gap-2 rounded-control bg-primary px-5 text-body-lg font-semibold text-on-primary hover:bg-primary-hover">
              {talks ? <Square className="size-4 fill-current" aria-hidden /> : <Volume2 className="size-5" aria-hidden />} {talks ? "Stop" : "Hear her ask"}
            </button>
            <button type="button" onClick={() => void say(helpOf(s))} className="inline-flex h-12 items-center gap-2 rounded-control border border-hairline-strong px-5 text-body-lg font-semibold text-on-surface hover:bg-surface-container-low">
              <Lightbulb className="size-5" aria-hidden /> How should I answer?
            </button>
          </div>
          <p role="status" className={cn("text-body-md text-on-surface-variant", trouble && "mt-3")}>{trouble}</p>
        </div>
        <div>
          <div role="group" aria-label="Choose a question" className="flex flex-wrap gap-2">
            {SAMPLES.map(({ short }, i) => (
              <button
                key={short}
                type="button"
                aria-pressed={i === at}
                onClick={() => {
                  setAt(i);
                  if (met) void say(SAMPLES[i]!.ask); // no sound before someone asks for it
                }}
                className={cn("h-10 rounded-full border px-4 text-body-md font-medium", i === at ? "border-primary bg-primary-fixed text-on-primary-fixed" : "border-hairline-strong text-on-surface-variant hover:text-on-surface")}
              >
                {short}
              </button>
            ))}
          </div>
          <p className="mt-6 font-display text-headline-md font-semibold text-balance">“{s.ask}”</p>
          <h3 className="mt-6 text-body-lg font-semibold">If you ask her how to answer</h3>
          <p className="mt-1 text-body-lg text-on-surface-variant">{s.help}</p>
          {s.proven ? <p className="mt-2 text-body-lg"><ProofText>{s.proven}</ProofText></p> : null}
          <h3 className="mt-6 text-body-lg font-semibold">After you answer</h3>
          <dl className="mt-1 space-y-1.5 text-body-lg text-on-surface-variant">
            <div><dt className="inline font-medium text-on-surface">What worked: </dt><dd className="inline">{s.worked}</dd></div>
            <div><dt className="inline font-medium text-on-surface">To improve: </dt><dd className="inline">{s.improve}</dd></div>
            <div><dt className="inline font-medium text-on-surface">She might ask next: </dt><dd className="inline">{s.next}</dd></div>
          </dl>
          <ButtonLink to={start} className="mt-8">Practice for my own job</ButtonLink>
          <p className="mt-3 text-body-sm text-on-surface-variant">{HER} is not a real person. These are sample questions and replies.</p>
        </div>
      </div>
    </section>
  );
}
