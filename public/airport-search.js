import { DETAILS } from "./airport-details.js";
import { AIRPORTS } from "./airports.js";
import { place } from "./places.js";

const POPULAR = 1000; // Ranks below this are hand-picked popular airports.
const CODE_ONLY = 4000; // Heliports and seaplane bases, which would clutter results for big cities.

// Local names, islands and regions that the airport data doesn't list.
const PLACE_ALIASES = {
  roma: "FCO CIA",
  milano: "MXP BGY LIN",
  firenze: "FLR",
  genova: "GOA",
  lisboa: "LIS",
  praha: "PRG",
  wien: "VIE",
  munchen: "MUC",
  crete: "HER CHQ",
  sicily: "CTA PMO",
  mallorca: "PMI",
  "canary islands": "TFS TFN LPA",
  "koh samui": "USM",
};

const COUNTRY_ALIASES = {
  GB: "uk england britain",
  US: "usa america",
  NL: "holland",
  AE: "uae emirates",
  CZ: "czech republic",
  TR: "turkey",
};
const LETTERS = { ı: "i", ł: "l", ø: "o", æ: "ae", ð: "d", þ: "th", ß: "ss" };

/** Lower case, no accents, no punctuation: "São Paulo" becomes "sao paulo". */
export function normalize(text) {
  return text
    .toLowerCase()
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .replace(/[ıłøæðþß]/g, (letter) => LETTERS[letter])
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}

const index = Object.keys(AIRPORTS).map((code) => {
  const { city, country } = place(code);
  const [rank, name, aliases = ""] = DETAILS[code];
  const entry = {
    code,
    rank,
    name,
    key: code.toLowerCase(),
    city: normalize(city),
    aliases: [
      ...aliases.split("|").map(normalize).filter(Boolean),
      ...Object.keys(PLACE_ALIASES).filter((alias) => PLACE_ALIASES[alias].includes(code)),
    ],
    country: normalize(`${country} ${COUNTRY_ALIASES[AIRPORTS[code].slice(0, 2)] ?? ""}`),
  };
  entry.words = [entry.key, entry.city, entry.country, normalize(name), ...entry.aliases].join(" ").split(" ");
  return entry;
});
const byKey = new Map(index.map((entry) => [entry.key, entry]));

/** How well an airport matches. Lower is better, null is no match. */
function score(entry, query, parts) {
  if (entry.rank >= CODE_ONLY) return entry.key === query ? 2 : null;
  const popular = entry.rank < POPULAR;
  if (entry.city === query || entry.aliases.includes(query)) return popular ? 0 : 3;
  // A popular city being typed beats an obscure code: "bar" is Barcelona, not BAR in China.
  if (popular && entry.city.startsWith(query)) return 1;
  const inCountry = ` ${entry.country} `.includes(` ${query} `);
  if (popular && inCountry) return 1.5; // "usa" is the country, not the airport with that code.
  if (entry.key === query) return 2;
  if (inCountry) return 4;
  if (entry.city.startsWith(query)) return 5;
  if (parts.every((part) => entry.words.some((word) => word.startsWith(part)))) return 6;
  return null;
}

function withinEdits(a, b, limit) {
  if (Math.abs(a.length - b.length) > limit) return false;
  let previous = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    for (let j = 1; j <= b.length; j++) {
      row.push(Math.min(previous[j] + 1, row[j - 1] + 1, previous[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)));
    }
    previous = row;
  }
  return previous[b.length] <= limit;
}

export function searchAirports(text, limit = 7) {
  const query = normalize(text);
  if (!query) return [];
  const parts = query.split(" ");

  let matches = [];
  for (const entry of index) {
    const value = score(entry, query, parts);
    if (value !== null) matches.push({ entry, value });
  }

  // Only when nothing matches, allow for a typo in the city.
  if (!matches.length && query.length >= 4) {
    const edits = query.length >= 8 ? 2 : 1;
    matches = index
      .filter((entry) => entry.rank < CODE_ONLY && withinEdits(query, entry.city, edits))
      .map((entry) => ({ entry, value: 0 }));
  }

  const found = matches
    .sort((a, b) => a.value - b.value || a.entry.rank - b.entry.rank || a.entry.city.localeCompare(b.entry.city))
    .slice(0, limit)
    .map(({ entry }) => entry);

  // An exact code is always offered, even when a country or city outranks it.
  const exact = byKey.get(query);
  if (exact && !found.includes(exact)) found.splice(limit - 1, 1, exact);

  return found.map((entry) => ({ ...place(entry.code), name: entry.name }));
}

/** What text means when the field is left without picking from the list, if that is unambiguous. */
export function resolveAirport(text) {
  const query = normalize(text);
  const results = searchAirports(text);
  if (results.length === 1) return results[0].code;
  const exact = byKey.get(query);
  return exact && results[0]?.code === exact.code ? exact.code : null;
}
