// Doreen's Hairgasm — WhatsApp Cloud API webhook (simple auto-responder)
//
// Real content sourced 1:1 from the live site's FAQ/config — do not invent new
// claims here that aren't already stated on the site.

import crypto from "node:crypto";

const VERIFY_TOKEN = process.env.WHATSAPP_VERIFY_TOKEN;
const ACCESS_TOKEN = process.env.WHATSAPP_ACCESS_TOKEN;
const PHONE_NUMBER_ID = process.env.WHATSAPP_PHONE_NUMBER_ID;
// Meta signs every webhook POST with HMAC-SHA256(appSecret, rawBody). Without
// this, anyone who finds the URL could forge "incoming message" payloads and
// make the business number send WhatsApp messages to arbitrary numbers.
const APP_SECRET = process.env.WHATSAPP_APP_SECRET;

// Disable Vercel's automatic body parsing: signature verification must run over
// the exact raw bytes Meta signed, before anything parses them.
export const config = { api: { bodyParser: false } };

async function readRawBody(req) {
  const chunks = [];
  for await (const chunk of req) {
    chunks.push(typeof chunk === "string" ? Buffer.from(chunk) : chunk);
  }
  return Buffer.concat(chunks);
}

// Constant-time verification of the X-Hub-Signature-256 header against the raw body.
function isValidSignature(rawBody, signatureHeader) {
  if (!APP_SECRET || !signatureHeader) return false;
  const expected =
    "sha256=" +
    crypto.createHmac("sha256", APP_SECRET).update(rawBody).digest("hex");
  const a = Buffer.from(signatureHeader);
  const b = Buffer.from(expected);
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

// Lightweight per-sender cooldown to blunt reply floods. In-memory, so it only
// covers bursts hitting the same warm serverless instance — the signature check
// above is the real gate; this just reduces duplicate auto-replies.
const REPLY_COOLDOWN_MS = 2000;
const lastReplyAt = new Map();
function rateLimited(sender) {
  const now = Date.now();
  const prev = lastReplyAt.get(sender) || 0;
  if (now - prev < REPLY_COOLDOWN_MS) return true;
  lastReplyAt.set(sender, now);
  if (lastReplyAt.size > 1000) {
    // Bound the map so it can't grow unbounded on a long-lived instance.
    for (const [k, t] of lastReplyAt) {
      if (now - t > 60000) lastReplyAt.delete(k);
    }
  }
  return false;
}

const SITE_URL = "https://giftedchild75-bot.github.io/doreens-hairgasm-site/";

const MENU_TEXT =
  "Hi! Welcome to Doreen's Hairgasm 👑\n\n" +
  "How can I help?\n" +
  "1️⃣ See the collection\n" +
  "2️⃣ Pricing\n" +
  "3️⃣ Delivery\n" +
  "4️⃣ Custom install\n" +
  "5️⃣ Is this human hair?\n" +
  "6️⃣ Talk to Doreen\n\n" +
  "Reply with a number, or just tell me what you're looking for.";

const RESPONSES = {
  "1":
    `Here's the full collection: ${SITE_URL}#collection\n\n` +
    "Straightening Service, Custom Install, Auburn Curls, and Skull Cap Wig — Honey Blonde. " +
    "Want details on any of these?",
  "2":
    "Pricing depends on the style and any customization, so it's always confirmed directly " +
    "rather than fixed — tell me which piece you're interested in and I'll get you a straight answer.",
  "3":
    "Yes — we ship nationwide within Nigeria and internationally. Share your location and " +
    "we'll confirm delivery timing and cost.",
  "4":
    "Custom Install means your color, cut, and texture, styled to match a reference photo or " +
    "however you describe it. Want to start one?",
  "5":
    "Every piece has full specs available — tell me which item you're eyeing and we'll confirm " +
    "hair type, length, and density before you order.",
  "6": "Got it — Doreen will jump in personally from here 💛",
};

// Keyword fallback so a customer typing naturally still gets routed correctly,
// not just users who reply with a bare menu number.
function normalizeChoice(text) {
  const t = text.trim().toLowerCase();
  if (["1", "2", "3", "4", "5", "6"].includes(t)) return t;
  if (/collection|styles|catalog|see (your|the) (hair|wigs)/.test(t)) return "1";
  if (/price|cost|how much/.test(t)) return "2";
  if (/deliver|ship/.test(t)) return "3";
  if (/custom/.test(t)) return "4";
  if (/human hair|real hair|virgin hair/.test(t)) return "5";
  if (/doreen|human agent|talk to (someone|a person)|representative/.test(t)) return "6";
  return null;
}

async function sendMessage(to, body) {
  const resp = await fetch(
    `https://graph.facebook.com/v20.0/${PHONE_NUMBER_ID}/messages`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${ACCESS_TOKEN}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        messaging_product: "whatsapp",
        to,
        type: "text",
        text: { body },
      }),
    }
  );
  if (!resp.ok) {
    const errText = await resp.text();
    console.error("WhatsApp send failed:", resp.status, errText);
  }
}

export default async function handler(req, res) {
  // Meta's webhook verification handshake — required once, on registration.
  if (req.method === "GET") {
    const mode = req.query["hub.mode"];
    const token = req.query["hub.verify_token"];
    const challenge = req.query["hub.challenge"];
    if (mode === "subscribe" && token === VERIFY_TOKEN) {
      return res.status(200).send(challenge);
    }
    return res.status(403).send("Forbidden");
  }

  if (req.method === "POST") {
    // Fail closed if the app secret isn't configured — never process unsigned traffic.
    if (!APP_SECRET) {
      console.error("WHATSAPP_APP_SECRET is not set; rejecting webhook POST.");
      return res.status(500).send("Server misconfigured");
    }

    let rawBody;
    try {
      rawBody = await readRawBody(req);
    } catch (err) {
      console.error("Failed to read webhook body:", err);
      return res.status(400).send("Bad Request");
    }

    // Reject any POST whose signature doesn't match — this is the forgery gate.
    if (!isValidSignature(rawBody, req.headers["x-hub-signature-256"])) {
      return res.status(403).send("Invalid signature");
    }

    try {
      const payload = JSON.parse(rawBody.toString("utf8"));
      const entry = payload?.entry?.[0];
      const change = entry?.changes?.[0];
      const message = change?.value?.messages?.[0];

      // Status callbacks (sent/delivered/read) and non-message events land here too — ignore them.
      if (!message || message.type !== "text") {
        return res.status(200).send("EVENT_RECEIVED");
      }

      const from = message.from;

      // Drop reply floods from a single sender (see rateLimited note above).
      if (rateLimited(from)) {
        return res.status(200).send("EVENT_RECEIVED");
      }

      const text = message.text?.body || "";
      const choice = normalizeChoice(text);

      if (choice && RESPONSES[choice]) {
        await sendMessage(from, RESPONSES[choice]);
      } else {
        await sendMessage(from, MENU_TEXT);
      }
    } catch (err) {
      console.error("Webhook handler error:", err);
      // Still 200 — Meta retries aggressively on non-2xx, which would duplicate-send replies.
    }
    return res.status(200).send("EVENT_RECEIVED");
  }

  return res.status(405).send("Method Not Allowed");
}
