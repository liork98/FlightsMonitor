// Connects your Telegram bot to the local site: `npm run telegram`, in a normal Terminal window.
// The token is typed here, is never shown, and is saved only in .dev.vars, which Git ignores.
import { randomBytes } from "node:crypto";
import { chmodSync, existsSync, readFileSync, utimesSync, writeFileSync } from "node:fs";
import { createInterface } from "node:readline";
import { Writable } from "node:stream";

const API = process.env.TELEGRAM_API ?? "https://api.telegram.org"; // Only overridden for testing.
const FILE = ".dev.vars";
const WAIT = 5 * 60_000;

function stop(message) {
  console.error(`\n❌ ${message}`);
  process.exit(1);
}

function askHidden(question) {
  const silent = new Writable({ write: (_chunk, _encoding, done) => done() });
  const reader = createInterface({ input: process.stdin, output: silent, terminal: true });
  // Only ask once echo is off, or a quick paste would be shown.
  process.stdout.write(question);
  return new Promise((resolve) => {
    reader.question("", (answer) => {
      reader.close();
      process.stdout.write("\n");
      resolve(answer.trim());
    });
    reader.on("SIGINT", () => stop("Cancelled. Nothing was changed."));
  });
}

async function telegram(token, method, body = {}) {
  let response;
  try {
    response = await fetch(`${API}/bot${token}/${method}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(40_000),
    });
  } catch {
    // The original error could contain the URL, and with it the token.
    throw new Error("Could not reach Telegram. Check your internet connection.");
  }
  const result = await response.json().catch(() => ({}));
  if (!result.ok) throw new Error(`Telegram said: ${result.description ?? response.status}`);
  return result.result;
}

/** Waits for the one-time code, so a stranger who finds the bot can't receive your alerts. */
async function waitForChat(token, code) {
  const deadline = Date.now() + WAIT;
  let offset;
  while (Date.now() < deadline) {
    const updates = await telegram(token, "getUpdates", { offset, timeout: 20, allowed_updates: ["message"] });
    for (const { update_id: id, message } of updates) {
      offset = id + 1;
      if (message?.chat.type === "private" && message.text?.includes(code)) return message.chat;
    }
  }
  throw new Error("No message arrived within 5 minutes. Run the command again.");
}

function save(token, chatId) {
  const values = { TELEGRAM_BOT_TOKEN: token, TELEGRAM_CHAT_ID: chatId };
  const lines = readFileSync(existsSync(FILE) ? FILE : ".dev.vars.example", "utf8")
    .trimEnd()
    .split("\n")
    .filter((line) => !/^(TELEGRAM_BOT_TOKEN|TELEGRAM_CHAT_ID|TELEGRAM_URL)=/.test(line));
  for (const [key, value] of Object.entries(values)) lines.push(`${key}=${value}`);
  writeFileSync(FILE, `${lines.join("\n")}\n`, { mode: 0o600 });
  chmodSync(FILE, 0o600);
  // A running `wrangler dev` only re-reads .dev.vars when its config file changes.
  const now = new Date();
  utimesSync("wrangler.jsonc", now, now);
}

if (!process.stdin.isTTY) stop("Run this in a normal Terminal window, so the token can be typed privately.");

console.log(`
Connect Telegram to Flights Monitor

1. In Telegram, open @BotFather (https://t.me/BotFather)
2. Send /newbot and follow the questions
3. Copy the token it gives you
`);

try {
  const token = await askHidden("Paste the token here (it stays hidden), then press Enter: ");
  if (!/^\d+:[\w-]{30,}$/.test(token)) stop("That doesn't look like a bot token. It looks like 123456789:AAE...");

  const bot = await telegram(token, "getMe");
  const code = randomBytes(5).toString("hex");
  console.log(`
✅ Found @${bot.username}

4. Open this link on your phone or Mac and press START:

   https://t.me/${bot.username}?start=${code}

   No START button? Send the bot this code instead: ${code}

Waiting...`);

  const chat = await waitForChat(token, code);
  await telegram(token, "sendMessage", {
    chat_id: chat.id,
    text: "✅ Flights Monitor is connected. Price drops will arrive here.",
  });
  save(token, chat.id);
  console.log(`
✅ Done! A message is waiting for you in Telegram.
   Saved to ${FILE}. The local site picks it up by itself.
   For deploying later, your TELEGRAM_CHAT_ID is ${chat.id}
`);
} catch (error) {
  stop(error.message);
}
