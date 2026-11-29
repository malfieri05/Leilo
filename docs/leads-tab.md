# Lead Generation

Three lists, each split by channel. The partner filter from other tabs is ignored.

## Channels

- **KEHE:** `source = 'kehe'` and `direction = 'through'`.
- **Direct:** Shopify Direct, with the same distributor-industry and warehouse rules as the Direct tab.
- **DSD:** `source` is `dsd` or `encompass` and `direction = 'through'`.

## At Risk and Past

Status uses the last ship date on that channel against today. At Risk is more than 90 days and within 150. Past is more than 150. An account can be Past on Direct and Active on KEHE. Switching the period does not change who is on these lists.

**Past customers** rank within each channel by **lifetime revenue on that channel** (highest to lowest). The table also shows revenue in the selected period when it differs. **At Risk** ranks by revenue in the selected period (All time behaves like lifetime). Each cohort shows at most 40 accounts per channel, with the full count beside the list.

## Upsell opportunities by channel

Active means the last ship on that channel is within 90 days. Accounts sort by **revenue in the selected period**, highest first. The sell list is the distinct cans and drink mixes seen on that channel. Kava flakes and kava extract are excluded. Missing SKUs are sell-list items absent from that account’s lines in the selected period. The tab shows up to 8 missing SKUs and 25 accounts per channel, with rank order in the UI.

## Display shipper

Among Active accounts, the top 30% by period revenue inside their Industry Type, or the top 30% of all Active accounts on that channel. Rank is 1-based and ties share a rank. A single-account group qualifies. Accounts with Industry Type “Needs a type” do not form an industry ranking; they can still qualify on the all-Active cut.

## New leads

HubSpot companies marked Prospect and ZoomInfo prospect accounts from Sources sync are listed together, capped at 50. Competitor names start with Kaviva, Melo, Kava Haven, and Recess. Weston can add a name. Store locators are not scraped. ZoomInfo company search is wired; lookalike scoring is not built.

## Outbound Callers (Ivee Drive)

The **Ivee outbound folder** on Google Drive holds caller research and account lists. It is shared with the ARK service account. Default folder id: `1Ppod6Fc-OQWREgC2rQ12pej5FPth7xPY` ([open folder](https://drive.google.com/drive/folders/1Ppod6Fc-OQWREgC2rQ12pej5FPth7xPY)). Override with `GOOGLE_DRIVE_IVEE_OUTBOUND_FOLDER_ID` in `.env`. The New Business tab links to Drive; Drive sync into ARK is not wired yet.

## Symbo webhooks

Production endpoint (HTTPS only):

`https://leilo-dashboard.vercel.app/api/webhooks/symbo`

Do not point Symbo at the site root. Subscribe to `call:completed`, `call:updated`, `action:completed`, and `action:updated`. Set `SYMBO_WEBHOOK_SECRET` in Vercel to the secret shown when the webhook is saved. Payloads land in `symbo_webhook_events` on ingest; UI metrics are not wired yet.

## HeyReach API

Set `HEYREACH_API_KEY` in Vercel and locally. ARK calls `CheckApiKey` and `campaign/GetAll` on the New Business tab (active / in-progress campaigns). Use the same workspace key other tools use; do not rotate unless you update every integration.

## HeyReach webhooks

1. Generate a long random string and set `HEYREACH_WEBHOOK_SECRET` in `.env.local` and Vercel (same value in both).
2. Deploy ARK so `POST /api/webhooks/heyreach` exists.
3. In HeyReach → Settings → Integrations → Webhooks → Create:

| Field | Value |
|-------|--------|
| Webhook name | `ARK — Leilo Sales HQ` |
| Webhook URL | `https://leilo-dashboard.vercel.app/api/webhooks/heyreach?secret=PASTE_SECRET_HERE` |
| Event type | `EVERY_MESSAGE_REPLY_RECEIVED` (first webhook; add more later for accepts / campaign completed) |
| Campaign | All campaigns |

Alternatively set **Advanced → Custom header** `X-Webhook-Secret` to the same secret and use the URL without `?secret=`.

Payloads land in `heyreach_webhook_events`. Reply KPIs on the tab are not wired yet.
