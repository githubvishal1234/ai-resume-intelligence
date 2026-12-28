export type Sample = { short: string; ask: string; help: string; proven?: string; worked: string; improve: string; next: string };

// Written for this page, in the way she really replies (backend/app/interview/coach.py).
export const SAMPLES: Sample[] = [
  {
    short: "About your work",
    ask: "Tell me about something you built that had to stay up.",
    help: "Say what it was, how big it was, and the result. Then say in one sentence what you did on the day it nearly went down.",
    proven: "I designed REST APIs serving 2M requests a day with 99.95% uptime.",
    worked: "You named the system, its size and the result.",
    improve: "Say what you did yourself, not only the team.",
    next: "What happened the last time it went down?",
  },
  {
    short: "Your weakness",
    ask: "What is your biggest weakness?",
    help: "Name a real one, and spend most of the answer on what you do about it. For example: I used to take on too much myself, so now I plan each week with my lead.",
    worked: "A real weakness, and a habit that helps.",
    improve: "Add one result, such as a release that went out on time.",
    next: "When did handing work over go wrong?",
  },
  {
    short: "Your salary",
    ask: "What are your salary expectations?",
    help: "Give a range you would accept, and say what it is based on. Find out the usual pay for this job in your city first.",
    worked: "A clear range, with a reason behind it.",
    improve: "Ask for their budget before you give your number.",
    next: "What is your notice period?",
  },
];

export const helpOf = ({ help, proven }: Sample) => `${help}${proven ? ` For example: ${proven}` : ""}`;

const FILES = import.meta.glob<string>("../../assets/interviewer/lines/*.mp3", { query: "?no-inline", import: "default", eager: true });

/** The file a sentence is recorded in: voice/record.py names them the same way. */
export const fileOf = (sentence: string) => sentence.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60);

/** A sentence of this page in her own voice. They never change, so they are kept with the page. */
export async function recordingOf(sentence: string): Promise<ArrayBuffer> {
  const url = FILES[`../../assets/interviewer/lines/${fileOf(sentence)}.mp3`];
  const response = url ? await fetch(url) : null;
  if (!response?.ok) throw new Error("no recording");
  return response.arrayBuffer();
}
