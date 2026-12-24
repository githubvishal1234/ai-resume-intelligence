const ONES = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve", "thirteen", "fourteen", "fifteen", "sixteen", "seventeen", "eighteen", "nineteen"];
const TENS = ["", "", "twenty", "thirty", "forty", "fifty", "sixty", "seventy", "eighty", "ninety"];
const SIZES: [number, string][] = [[1e9, "billion"], [1e6, "million"], [1e3, "thousand"], [100, "hundred"]];
const INDIAN: [number, string][] = [[1e7, "crore"], [1e5, "lakh"], [1e3, "thousand"], [100, "hundred"]];
const NTH: Record<string, string> = { one: "first", two: "second", three: "third", five: "fifth", eight: "eighth", nine: "ninth", twelve: "twelfth" };
const MONEY: Record<string, string> = { "₹": "rupees", $: "dollars", "€": "euros", "£": "pounds" };
const SCALE: Record<string, string> = { k: "thousand", m: "million", b: "billion", bn: "billion", l: "lakh", cr: "crore" };
const UNIT: Record<string, string> = { "%": " percent", ms: " milliseconds", x: " times", k: " thousand", m: " million" };

const digits = (text: string) => [...text].map((d) => ONES[Number(d)]).join(" ");

function whole(n: number, sizes = SIZES): string {
  if (n < 20) return ONES[n]!;
  if (n < 100) return TENS[Math.floor(n / 10)]! + (n % 10 ? ` ${ONES[n % 10]}` : "");
  const [size, name] = sizes.find(([s]) => n >= s)!;
  return `${whole(Math.floor(n / size), sizes)} ${name}${n % size ? ` ${whole(n % size, sizes)}` : ""}`;
}

function number(text: string): string {
  const [head = "", ...rest] = text.replace(/,/g, "").split(".");
  const year = Number(head);
  const said =
    !rest.length && !text.includes(",") && /^(?:19|20)[1-9]\d$/.test(head)
      ? `${whole(Math.floor(year / 100))} ${whole(year % 100)}`
      : head.length > 12 || /^0\d/.test(head)
        ? digits(head)
        : whole(Number(head), /^\d{1,2}(?:,\d\d)+,\d{3}\b/.test(text) ? INDIAN : SIZES); // 12,00,000
  return [said, ...rest.map((r) => (rest.length > 1 ? whole(Number(r)) : digits(r)))].join(" point ");
}

/**
 * Text with its numbers in English words, for a voice of another language: it would read the
 * digits in its own. "99.95% of 2M" becomes "ninety nine point nine five percent of two million".
 */
export function aloud(text: string): string {
  return text
    .replace(
      /([₹$€£])\s?(\d+(?:[.,]\d+)*(?:\s?[-–]\s?\d+(?:[.,]\d+)*)?)(?:\s?(lakhs?|crores?|thousand|million|billion|lpa|bn|cr|[kmbl])\b)?/gi,
      (_, sign: string, n: string, size = "") => `${n} ${SCALE[size.toLowerCase()] ?? size} ${/lpa/i.test(size) ? "" : MONEY[sign]}`,
    )
    .replace(/(\d+)(?:st|nd|rd|th)\b/gi, (_, n: string) => whole(Number(n)).replace(/\w+$/, (w) => NTH[w] ?? `${w.replace(/y$/, "ie")}th`))
    .replace(/(\d%?)\s?[-–]\s?(?=\d)/g, "$1 to ") // 10-15 years
    .replace(/(\d+(?:\.\d+)?)\/(4|5|10|100)\b/g, (all, n: string, of: string) => (Number(n) > Number(of) ? all : `${n} out of ${of}`))
    .replace(/(\d):00\b/g, "$1")
    .replace(/(\d)(?:[/:](?=\d)|-(?=[a-z]))/gi, "$1 ") // 24/7, 10:30, a 5-year plan
    .replace(/#(?=\d)/g, "number ")
    .replace(/(\d+(?:[.,]\d+)*)(?:\s?(%|ms\b)|(x|k|m)\b)?(\+)?/gi, (_, n: string, a = "", b = "", plus = "") => ` ${number(n)}${UNIT[(a || b).toLowerCase()] ?? ""}${plus && " plus"} `)
    .replace(/\blakh/gi, "laakh") // spelled so that the Kannada voice says it right
    .replace(/\s+/g, " ")
    .replace(/ ([.,;:!?)])/g, "$1")
    .replace(/\( /g, "(")
    .trim();
}
