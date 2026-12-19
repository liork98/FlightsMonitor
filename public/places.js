import { AIRPORTS } from "./airports.js";

const countries = new Intl.DisplayNames(["en"], { type: "region" });

// A flag emoji is the two country letters written as "regional indicator" characters.
const flagOf = (country) => String.fromCodePoint(...[...country].map((letter) => 0x1f1a5 + letter.charCodeAt(0)));

export function place(code) {
  if (!Object.hasOwn(AIRPORTS, code)) return { code, known: false, flag: "📍", city: code, country: "" };
  const country = AIRPORTS[code].slice(0, 2);
  return { code, known: true, flag: flagOf(country), city: AIRPORTS[code].slice(2), country: countries.of(country) };
}
