// Doreen's Hairgasm — WhatsApp Cloud API webhook (simple auto-responder)
//
// Real content sourced 1:1 from the live site's FAQ/config — do not invent new
// claims here that aren't already stated on the site.

const VERIFY_TOKEN = process.env.WHATSAPP_VERIFY_TOKEN;
const ACCESS_TOKEN = process.env.WHATSAPP_ACCESS_TOKEN;
const PHONE_NUMBER_ID = process.env.WHATSAPP_PHONE_NUMBER_ID;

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
    try {
      const entry = req.body?.entry?.[0];
      const change = entry?.changes?.[0];
      const message = change?.value?.messages?.[0];

      // Status callbacks (sent/delivered/read) and non-message events land here too — ignore them.
      if (!message || message.type !== "text") {
        return res.status(200).send("EVENT_RECEIVED");
      }

      const from = message.from;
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
