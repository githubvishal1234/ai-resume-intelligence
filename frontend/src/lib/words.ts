/**
 * How many times as long she takes as she would by herself, whoever speaks for her: 155 to 165 words
 * a minute, when it was 190 to 200. The speech model stops in odd places when it is asked to speak
 * slower, so its sound is stretched instead (recorded.ts).
 */
export const SLOWER = 1.2;

export const countWords = (text: string) => text.match(/\S+/g)?.length ?? 0;

/** How many words there are before each part. */
export const firstWords = (parts: string[]) => parts.map((_, i) => countWords(parts.slice(0, i).join(" ")));
