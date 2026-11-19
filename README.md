# Doreen's Hairgasm — WhatsApp Bot

Simple auto-responder on the official WhatsApp Cloud API. Content is pulled straight from the live site's real FAQ — nothing invented here that isn't already stated on doreenshairgasm's site.

## What it does (v1 scope, as agreed)

Greets, offers a 6-option menu (collection / pricing / delivery / customization / human-hair confirmation / talk to Doreen), matches free-typed messages by keyword too, answers 1-5 automatically, and on option 6 tells the customer Doreen is taking over.

## Known limitation (honest, not hidden)

This is stateless — it doesn't track "this customer already asked for a human" between messages, since that needs a database and wasn't in the agreed v1 scope. Practical effect: if a customer picks "6" then messages again before Doreen replies, they'll get the menu again rather than silence. Fine for low volume; worth adding a small KV store (Vercel KV / Upstash Redis) if volume grows enough for this to matter.

## What's already done

- [x] Webhook code written and deployed (`api/webhook.js`)
- [x] Handles Meta's verification handshake (GET)
- [x] Handles incoming messages (POST), replies via the Cloud API

## What only you can do (Meta ties this to your business identity — I can't do this step for you)

1. **Meta Business verification** — via [business.facebook.com](https://business.facebook.com), if not already done for this business.
2. **Create a Meta App** at [developers.facebook.com](https://developers.facebook.com) → Add Product → WhatsApp.
3. **Register/port the real number** (2349130213524) to the WhatsApp product in that app. Heads up (already flagged before building this): this changes how the number works with the regular consumer WhatsApp app — Meta provides a free web inbox at business.facebook.com ("WhatsApp Manager") for manually replying once a number is on the Cloud API, so Doreen isn't cut off from replying personally, just not via the phone's normal WhatsApp app in the usual way.
4. **Get these values** from that app's WhatsApp → API Setup page (and the App Secret from App Settings → Basic):
   - Temporary or permanent **access token**
   - **Phone number ID**
   - Pick your own **verify token** (any string you choose — used only for the handshake in step 6)
   - **App Secret** (App Settings → Basic → "App secret" → Show) — used to verify that incoming webhooks genuinely came from Meta
5. **Send me those four values** (or set them yourself — see below) so the bot can actually send messages and reject forged ones.
6. **Register the webhook** in the same app page: Callback URL = the deployed URL below + `/api/webhook`, Verify token = whatever you picked in step 4. Subscribe to the `messages` field.

## Environment variables (set in Vercel project settings, or tell me and I'll set them)

```
WHATSAPP_VERIFY_TOKEN    = <whatever you picked in step 4>
WHATSAPP_ACCESS_TOKEN    = <from Meta App dashboard>
WHATSAPP_PHONE_NUMBER_ID = <from Meta App dashboard>
WHATSAPP_APP_SECRET      = <App Settings → Basic → App secret>
```

Nothing will actually send/receive until these are set and the webhook is registered in step 6 — the code is real and deployed, but it's inert without your Meta-side credentials. **`WHATSAPP_APP_SECRET` is required**: the webhook rejects any POST whose `X-Hub-Signature-256` doesn't match (and returns 500 if the secret is unset), so forged "incoming message" payloads can't make the business number send messages.
