import { expect, it } from "vitest";
import { aloud } from "./aloud";

it.each([
  ["99.95% uptime, 40% faster.", "ninety nine point nine five percent uptime, forty percent faster."],
  ["In 2023 and 2005 I led 5+ people", "In twenty twenty three and two thousand five I led five plus people"],
  ["served 2M requests in 210 ms", "served two million requests in two hundred ten milliseconds"],
  ["10K+ users, 1,000,000+ rows", "ten thousand plus users, one million plus rows"],
  ["12 lakh a year and 30 days.", "twelve laakh a year and thirty days."],
  ["₹12,00,000 or ₹1,25,50,000", "twelve laakh rupees or one crore twenty five laakh fifty thousand rupees"],
  ["₹10-12 lakh, or 8.5 LPA", "ten to twelve laakh rupees, or eight point five LPA"],
  ["$1.2M saved, or $1,200", "one point two million dollars saved, or one thousand two hundred dollars"],
  ["$500K, ₹50L, ₹2 Cr and ₹35-45 LPA", "five hundred thousand dollars, fifty laakh rupees, two crore rupees and thirty five to forty five LPA"],
  ["10-15 years, 2020–2023, 5% - 10%", "ten to fifteen years, twenty twenty to twenty twenty three, five percent to ten percent"],
  ["the 1st, 2nd and 3rd round, then the 20th and 21st", "the first, second and third round, then the twentieth and twenty first"],
  ["24/7 support, a 5-year plan at 10:30 or 9:00", "twenty four seven support, a five year plan at ten thirty or nine"],
  ["scored 7/10, then ranked #1", "scored seven out of ten, then ranked number one"],
  ["Java 17.0.2, S3, B2B and (3x) growth", "Java seventeen point zero point two, S three, B two B and (three times) growth"],
  ["No numbers in C# or C++.", "No numbers in C# or C++."],
])("%s", (text, said) => expect(aloud(text)).toBe(said));
