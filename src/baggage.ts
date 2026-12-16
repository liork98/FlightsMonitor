// SerpApi returns luggage prices as English text, for example:
//   "1 free carry-on", "1st checked bag: 99-187", "1st checked bag up to 23 kg free"
// Anything not clearly understood is null (unknown), never free.

export type Bag = "carry_on" | "checked";

const PATTERNS: Record<Bag, RegExp> = {
  carry_on: /carry-on/i,
  checked: /\b(?:1st|first|1) (?:free )?checked bag/i,
};

export function bagFee(lines: string[] | undefined, bag: Bag): number | null {
  const line = lines?.find((text) => PATTERNS[bag].test(text));
  if (!line || /not (?:available|included|allowed)|unavailable/i.test(line)) return null;

  if (line.includes(":")) {
    const afterColon = line.slice(line.lastIndexOf(":") + 1);
    const amounts = afterColon.replaceAll(",", "").match(/\d+(?:\.\d+)?/g);
    // For a range, take the top end so that an alert never promises too low a price.
    if (amounts) return Math.ceil(Math.max(...amounts.map(Number)));
  }
  return /\bfree\b/i.test(line) ? 0 : null;
}

export function luggageCost(lines: string[] | undefined, bags: Bag[], passengers: number): number | null {
  let total = 0;
  for (const bag of bags) {
    const fee = bagFee(lines, bag);
    if (fee === null) return null;
    total += fee * passengers;
  }
  return total;
}
