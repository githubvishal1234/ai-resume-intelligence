import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { aloud } from "./aloud";
import { breaths, canListen, command, listen, pickVoice, pieces, sentences, speak } from "./speech";

const voice = (name: string, lang: string) => ({ name, lang });

describe("pickVoice", () => {
  it("takes a voice that fits her, then an Indian one, then a natural one, and never a man's", () => {
    const ravi = voice("Microsoft Ravi - English (India)", "en-IN");
    const heera = voice("Microsoft Heera - English (India)", "en-IN");
    const zira = voice("Microsoft Zira - English (United States)", "en-US");
    const neerja = voice("Microsoft Neerja Online (Natural) - English (India)", "en-IN");
    const prabhat = voice("Microsoft Prabhat Online (Natural) - English (India)", "en-IN");
    const sapna = voice("Microsoft ಸಪ್ನಾ Online (Natural) - Kannada (India)", "kn-IN");
    const hindi = voice("Google हिन्दी", "hi-IN");
    const british = voice("Google UK English Female", "en-GB");
    expect(pickVoice([ravi, heera, neerja, prabhat, sapna])).toBe(sapna); // Edge
    expect(pickVoice([ravi, heera, zira, british, hindi])).toBe(hindi); // Chrome on Windows
    expect(pickVoice([ravi, heera, zira])).toBe(heera); // Firefox on Windows
    expect(pickVoice([ravi, prabhat, zira, british])).toBe(british);
    expect(pickVoice([zira, voice("English India", "en_IN")])?.lang).toBe("en_IN"); // Android's spelling
    // An iPhone: a man's Indian English, or an American woman's. Then a Mac with a woman's added.
    const apple = [voice("Rishi", "en-IN"), voice("Samantha", "en-US"), voice("Lekha", "hi-IN")];
    expect(pickVoice(apple)?.name).toBe("Lekha");
    expect(pickVoice([...apple, voice("Veena", "en-IN")])?.name).toBe("Veena");
    expect(pickVoice([voice("Google Deutsch", "de-DE")])).toBeNull();
  });
});

describe("pieces", () => {
  it("cuts at sentences, not inside names or numbers, and cuts very long ones at commas", () => {
    expect(pieces("You used Node.js for 2.5 years. What next? Tell me.")).toEqual(["You used Node.js for 2.5 years.", "What next?", "Tell me."]);
    const long = Array.from({ length: 12 }, (_, i) => `a fairly long clause number ${i}`).join(", ");
    expect(pieces(long).join(" ")).toBe(long);
    // In parts that are easy to say, and not at every comma.
    expect(pieces(long).every((p) => p.length <= 120)).toBe(true);
    expect(pieces(long)).toHaveLength(4);
  });

  it("goes by how long it is to say, numbers and all", () => {
    const figures = "You said that response time fell from 850ms to 120ms and that the service handled 2,50,000 requests a day with 99.95% uptime during 2022.";
    expect(figures.length).toBeLessThan(200);
    expect(pieces(figures).join(" ")).toBe(figures);
    expect(Math.max(...pieces(figures).map((p) => aloud(p).length))).toBeLessThan(200);
  });
});

describe("sentences", () => {
  it("has nothing too short to be said well by itself", () => {
    expect(sentences("Thank you. What worked well: the result. Good luck!")).toEqual(["Thank you. What worked well: the result. Good luck!"]);
    expect(sentences("What is your biggest weakness? Name a real one.")).toEqual(["What is your biggest weakness? Name a real one."]);
    expect(sentences("Tell me about your last project. What was the hardest part of it?")).toHaveLength(2);
    expect(sentences("Hello.")).toEqual(["Hello."]);
    expect(sentences("")).toEqual([]);
  });
});

describe("breaths", () => {
  it("joins what the voice can say in one go", () => {
    const parts = ["a".repeat(90), "b".repeat(90), "c".repeat(90)];
    expect(breaths(parts, voice("Microsoft Neerja Online (Natural) - English (India)", "en-IN"))).toEqual([parts]);
    expect(breaths(parts, voice("Google UK English Female", "en-GB"))).toEqual([parts.slice(0, 2), parts.slice(2)]);
    expect(breaths([], null)).toEqual([]);
  });
});

describe("command", () => {
  it.each([
    ["repeat", "repeat"],
    ["Can you repeat the question please?", "repeat"],
    ["sorry, can you say that again", "repeat"],
    ["How should I answer this?", "help"],
    ["Ananya, how do I answer this question", "help"],
    ["next question", "next"],
    ["skip this one", "next"],
  ])("%s", (said, expected) => expect(command(said)).toBe(expected));

  it.each(["Next, I moved the reports to PostgreSQL", "I had to repeat the tests", "How I answer customers matters", "say we have two teams", "skipping meetings", ""])("an answer stays an answer: %s", (said) =>
    expect(command(said)).toBeNull(),
  );
});

describe("speak without a voice", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("goes through the sentences in the time saying them would take, and stops at once", async () => {
    const said: string[] = [];
    const whole = speak("One. Two.", { onPiece: (p) => said.push(p) });
    await vi.advanceTimersByTimeAsync(700);
    expect(said).toEqual(["One."]);
    await vi.advanceTimersByTimeAsync(2_000);
    await whole.done;
    expect(said).toEqual(["One.", "Two."]);

    const cut = speak("Three. Four.", { onPiece: (p) => said.push(p) });
    await vi.advanceTimersByTimeAsync(100);
    cut.stop();
    await cut.done;
    expect(said).toEqual(["One.", "Two.", "Three."]);
  });
});

describe("speak in Chrome or Edge", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("waits for the natural voices, which are listed after the robotic ones", async () => {
    let voices = [voice("Microsoft Heera - English (India)", "en-IN")];
    const said: (string | undefined)[] = [];
    vi.stubGlobal("navigator", { userAgent: "Mozilla/5.0 Chrome/150.0 Edg/150.0" });
    vi.stubGlobal("SpeechSynthesisUtterance", class { constructor(readonly text: string) {} });
    vi.stubGlobal("speechSynthesis", {
      getVoices: () => voices,
      cancel: () => undefined,
      speak: (u: { text: string; voice?: { name: string }; onstart: () => void; onboundary: (e: { charIndex: number }) => void; onend: () => void }) => {
        said.push(u.voice?.name, u.text);
        u.onstart();
        u.onboundary({ charIndex: 2 });
        u.onboundary({ charIndex: 14 });
        u.onend();
      },
    });
    const shown: string[] = [];
    const speech = speak("In 5 days? Yes.", { onPiece: (p) => shown.push(p) });
    await vi.advanceTimersByTimeAsync(300);
    expect(said).toEqual([]);
    voices = [...voices, voice("Microsoft ಸಪ್ನಾ Online (Natural) - Kannada (India)", "kn-IN")];
    await vi.advanceTimersByTimeAsync(200);
    await speech.done;
    // In one flow, with each sentence shown as she gets to it.
    expect(said).toEqual(["Microsoft ಸಪ್ನಾ Online (Natural) - Kannada (India)", "In five days? Yes."]);
    expect(shown).toEqual(["In 5 days?", "Yes."]);
  });

  it("tries again when the voice fails, and then leaves its words up to be read", async () => {
    const said: string[] = [];
    let works = 0;
    vi.stubGlobal("navigator", { userAgent: "Mozilla/5.0 Firefox/150.0" });
    vi.stubGlobal("SpeechSynthesisUtterance", class { constructor(readonly text: string) {} });
    vi.stubGlobal("speechSynthesis", {
      getVoices: () => [voice("Microsoft Heera - English (India)", "en-IN")],
      cancel: () => undefined,
      speak: (u: { text: string; onend: () => void; onerror: () => void }) => {
        said.push(u.text);
        if (said.length === works) u.onend();
        else u.onerror();
      },
    });
    works = 2;
    await speak("Hello. How are you?").done;
    expect(said).toEqual(["Hello. How are you?", "Hello. How are you?"]);

    said.length = works = 0;
    const shown: string[] = [];
    const speech = speak("Hello. How are you?", { onPiece: (p) => shown.push(p) });
    await vi.advanceTimersByTimeAsync(500);
    expect(said).toHaveLength(2);
    expect(shown.at(-1)).toBe("Hello.");
    await vi.advanceTimersByTimeAsync(1_000);
    expect(shown.at(-1)).toBe("How are you?");
    await vi.advanceTimersByTimeAsync(2_000);
    await speech.done;
  });

  it("goes on after a voice that gets stuck", async () => {
    const said: string[] = [];
    const cancel = vi.fn();
    vi.stubGlobal("navigator", { userAgent: "Mozilla/5.0 Firefox/150.0" });
    vi.stubGlobal("SpeechSynthesisUtterance", class { constructor(readonly text: string) {} });
    vi.stubGlobal("speechSynthesis", { getVoices: () => [voice("Microsoft Heera - English (India)", "en-IN")], cancel, speak: (u: { text: string }) => said.push(u.text) });
    const [one, two] = [`${"a".repeat(150)}.`, `${"b".repeat(150)}.`];
    const speech = speak(`${one} ${two}`);
    await vi.advanceTimersByTimeAsync(0);
    expect(said).toEqual([one]);
    cancel.mockClear();
    await vi.advanceTimersByTimeAsync(30_000);
    expect(cancel).toHaveBeenCalledOnce(); // or the second would wait behind the first for ever
    expect(said).toEqual([one, two]);
    speech.stop();
    await speech.done;
  });
});

describe("her clock", () => {
  type Said = { text: string; rate: number; onerror: () => void; onstart: () => void; onboundary: (e: { charIndex: number }) => void; onend: () => void };
  beforeEach(() => {
    vi.useFakeTimers();
    vi.stubGlobal("SpeechSynthesisUtterance", class { constructor(readonly text: string) {} });
  });
  afterEach(() => vi.useRealTimers());

  /** Starts to speak with the only voice of a browser, whose events the test sends. */
  const start = async (name: string, lang: string, text: string) => {
    const said: Said[] = [];
    vi.stubGlobal("speechSynthesis", { getVoices: () => [voice(name, lang)], cancel: () => undefined, speak: (u: Said) => said.push(u) });
    const speech = speak(text);
    await vi.advanceTimersByTimeAsync(2_100); // Chrome and Edge are given time to add their voices
    return { speech, said };
  };

  it("runs from her first sound in Chrome, until she is done or stopped", async () => {
    const { speech, said } = await start("Google हिन्दी", "hi-IN", "Good. Now the next one.");
    expect(speech.beats().map((beat) => beat.talks)).toEqual([true, false, true, false]);
    expect(speech.in(0)).toBeNull();
    expect(said[0]!.rate).toBe(0.86); // this one then takes 1.2 times as long
    said[0]!.onstart();
    await vi.advanceTimersByTimeAsync(100);
    expect(speech.in(0)).toBeNull(); // she has not been heard yet
    await vi.advanceTimersByTimeAsync(405);
    expect(speech.in(0)).toBeCloseTo(400, -1);
    expect(speech.in(300)).toBeCloseTo(700, -1);
    expect(speech.said()).toBe(1); // of "Good. Now the next one."
    expect(speech.in(60_000)).toBeCloseTo(speech.beats().at(-1)!.to); // no further than the end
    said[0]!.onend();
    await speech.done;
    expect(speech.in(0)).toBeNull();
    expect(speech.said()).toBe(5);
  });

  it("waits at the end of what she says in one go until the next is heard", async () => {
    const one = "This sentence is rather long, because Chrome can say only so much of a text before it falls silent. ";
    const { speech, said } = await start("Google हिन्दी", "hi-IN", `${one}${one}The end.`);
    said[0]!.onstart();
    await vi.advanceTimersByTimeAsync(20_000);
    const waiting = speech.in(0)!;
    expect(waiting).toBeLessThan(speech.beats().at(-1)!.to);
    expect(speech.in(300)).toBe(waiting);
    said[0]!.onend();
    await vi.advanceTimersByTimeAsync(0);
    said[1]!.onstart();
    await vi.advanceTimersByTimeAsync(605);
    expect(speech.in(0)).toBeCloseTo(waiting + 500, -1);
    speech.stop();
    expect(speech.in(0)).toBeNull();
  });

  it("goes by the words that Edge tells", async () => {
    const { speech, said } = await start("Microsoft ಸಪ್ನಾ Online (Natural) - Kannada (India)", "kn-IN", "Good, now the next one.");
    said[0]!.onstart();
    await vi.advanceTimersByTimeAsync(500);
    expect(speech.in(0)).toBeNull(); // this voice can take a while before its first word
    said[0]!.onboundary({ charIndex: 0 });
    expect(speech.in(0)).toBe(0);
    await vi.advanceTimersByTimeAsync(50);
    said[0]!.onboundary({ charIndex: 6 });
    expect(speech.in(0)).toBeCloseTo(speech.beats()[2]!.from); // at "now"
    expect(speech.said()).toBe(2);
    speech.stop();
  });

  it("takes 1.2 times as long as this voice did when it was timed", async () => {
    const { speech } = await start("Google हिन्दी", "hi-IN", "What is your biggest weakness?");
    expect(speech.beats()[0]!.to).toBeCloseTo(1_480 * 1.2);
    speech.stop();
  });

  it("begins its words again when the voice fails and tries again, and leaves the rest to the voice", async () => {
    const one = "This sentence is rather long, because Edge can say only so much of a text in one go before it stops.";
    const { speech, said } = await start("Microsoft Heera - English (India)", "en-IN", `${one} ${one}`);
    said[0]!.onstart();
    said[0]!.onboundary({ charIndex: one.indexOf("sentence") });
    expect(speech.said()).toBe(2);
    said[0]!.onerror();
    await vi.advanceTimersByTimeAsync(1_500);
    expect(speech.said()).toBe(0);
    said[1]!.onstart();
    said[1]!.onerror(); // now her words are there to be read, but not the next sentence
    await vi.advanceTimersByTimeAsync(100);
    expect(speech.said()).toBe(21);
    speech.stop();
  });

  it("counts the words as they are written, however many she says for them", async () => {
    const { speech, said } = await start("Microsoft ಸಪ್ನಾ Online (Natural) - Kannada (India)", "kn-IN", "With 99.95% uptime for 2M users.");
    expect(said[0]!.text).toBe("With ninety nine point nine five percent uptime for two million users.");
    said[0]!.onstart();
    for (const [word, count] of [["ninety", 2], ["percent", 2], ["uptime", 3], ["two", 5], ["million", 5], ["users", 6]] as const) {
      said[0]!.onboundary({ charIndex: said[0]!.text.indexOf(word) });
      expect(speech.said(), word).toBe(count);
    }
    speech.stop();
  });

  it("runs along with the subtitles when her voice is off", async () => {
    const speech = speak("One. Two.", { silent: true });
    await vi.advanceTimersByTimeAsync(700);
    expect(speech.in(0)).toBe(speech.beats()[2]!.from); // waits for the next subtitle
    expect(speech.said()).toBe(2); // nothing is heard, so nobody has to wait for the words
    await vi.advanceTimersByTimeAsync(2_000);
    await speech.done;
    expect(speech.in(0)).toBeNull();
  });

  // Last: what it learns stays for the voices after it.
  it("learns the pace of a voice that tells no words", async () => {
    const text = "Tell me what you did there.";
    const first = await start("English India", "en-IN", text);
    const usual = first.speech.beats().at(-1)!.to;
    first.said[0]!.onstart();
    await vi.advanceTimersByTimeAsync(usual * 1.25);
    first.said[0]!.onend();
    await first.speech.done;
    const second = await start("English India", "en-IN", text);
    second.said[0]!.onstart();
    await vi.advanceTimersByTimeAsync(105 + 1_000);
    expect(second.speech.in(0)).toBeCloseTo(800, -1);
    second.speech.stop();
  });
});

describe("listen", () => {
  type Ear = { onresult: (e: unknown) => void; onend: () => void; onerror: (e: { error: string }) => void };
  let ears: (Ear & { start: ReturnType<typeof vi.fn>; abort: ReturnType<typeof vi.fn> })[];
  beforeEach(() => {
    vi.useFakeTimers();
    ears = [];
    vi.stubGlobal("webkitSpeechRecognition", function (this: (typeof ears)[number]) {
      this.start = vi.fn();
      this.abort = vi.fn();
      ears.push(this);
    });
  });
  afterEach(() => vi.useRealTimers());
  const result = (transcript: string, isFinal: boolean) => Object.assign([{ transcript }], { isFinal });

  it("hears settled and unsettled words, and carries on through a silence until stopped", () => {
    const words: string[] = [];
    let hearing = "";
    let hearingThen = "none yet";
    const onWords = (w: string) => {
      hearingThen = hearing; // settled words must not still be there as unsettled ones
      words.push(w);
    };
    const stop = listen({ onWords, onHearing: (w) => (hearing = w), onProblem: vi.fn() });
    const ear = ears[0]!;
    ear.onresult({ resultIndex: 0, results: [result(" I led ", true), result("the team", true), result(" and then", false)] });
    expect(words).toEqual(["I led", "the team"]);
    expect(hearing).toBe("and then");
    ear.onresult({ resultIndex: 0, results: [result("and then we shipped", true)] });
    expect(hearingThen).toBe("");
    ear.onresult({ resultIndex: 0, results: [result("on time", false)] });
    ear.onerror({ error: "no-speech" });
    ear.onend(); // it ended without settling them, so they count as said
    expect(words).toEqual(["I led", "the team", "and then we shipped", "on time"]);
    vi.advanceTimersByTime(300);
    expect(ear.start).toHaveBeenCalledTimes(2);
    stop();
    ear.onend();
    vi.advanceTimersByTime(300);
    expect(ear.abort).toHaveBeenCalledOnce();
    expect(ear.start).toHaveBeenCalledTimes(2);
  });

  it("reports a blocked microphone once and does not ask again", () => {
    const onProblem = vi.fn();
    const onWords = vi.fn();
    listen({ onWords, onHearing: vi.fn(), onProblem });
    const ear = ears[0]!;
    ear.onerror({ error: "not-allowed" });
    ear.onend();
    vi.advanceTimersByTime(300);
    expect(onProblem.mock.calls).toEqual([["blocked"]]);
    expect(ear.start).toHaveBeenCalledOnce();
    // A lost connection keeps the words on screen, and is not called blocked.
    listen({ onWords, onHearing: vi.fn(), onProblem });
    ears[1]!.onresult({ resultIndex: 0, results: [result("nearly done", false)] });
    ears[1]!.onerror({ error: "network" });
    expect(onWords.mock.calls).toEqual([["nearly done"]]);
    listen({ onWords, onHearing: vi.fn(), onProblem });
    ears[2]!.onerror({ error: "service-not-allowed" }); // Dictation is off on an iPhone
    expect(onProblem.mock.calls).toEqual([["blocked"], ["unavailable"], ["unavailable"]]);
  });

  it("knows when the browser can't", () => {
    expect(canListen()).toBe(true);
    vi.stubGlobal("webkitSpeechRecognition", undefined);
    expect(canListen()).toBe(false);
  });
});
