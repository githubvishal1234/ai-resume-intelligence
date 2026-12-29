import { existsSync } from "node:fs";
import path from "node:path";
import { expect, it } from "vitest";
import { sentences } from "@/lib/speech";
import { fileOf } from "@/components/interview/films";
import { helpOf, SAMPLES } from "./ananyaSamples";

it("has a recording of everything she says on the home page", () => {
  const said = SAMPLES.flatMap((s) => [...sentences(s.ask), ...sentences(helpOf(s))]);
  const missing = said.filter((words) => !existsSync(path.join(import.meta.dirname, "../../assets/interviewer/lines", `${fileOf(words)}.mp3`)));
  expect(missing, "record these with voice/record.py").toEqual([]);
  expect(new Set(said.map(fileOf)).size).toBe(new Set(said).size);
});
