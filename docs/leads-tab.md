# Lead Generation

Three lists, each split by channel. The partner filter from other tabs is ignored.

## Channels

- **KEHE:** HubSpot `#K-` (`ordering_method = KEHE`, `direction = through`).
- **Direct:** HubSpot `#B-` Direct, with the same distributor-industry and warehouse rules as the Direct tab.
- **DSD:** HubSpot `#DSD-` (`ordering_method = DSD`, `direction = through`).

## At Risk and Past

Status uses the last ship date on that channel against today. At Risk is more than 90 days and within 150. Past is more than 150. An account can be Past on Direct and Active on KEHE. Switching the period does not change who is on these lists.

Each row is a HubSpot **company** (not a contact): company name, industry type, last order, **channel revenue**, and **all-channel lifetime revenue**. **Past customers** rank within each channel by **lifetime revenue on that channel**. **At Risk** ranks by revenue in the selected period. Each cohort shows at most 40 companies per channel in a full-width chart.

## Shipper opportunities

Key, New, and Mature locations are high volume when they sit in the top 30% of their Industry Type by period revenue, or the top 30% of all active locations on that channel. Rank is 1-based and ties share a rank. A shipper opportunity is a high-volume location that already carries at least one of the six can flavors or three Kava powders in the **past 6 months**. Lists are sorted by location revenue and show five rows before scrolling.

## Upsell opportunities

Same high-volume locations, ranked by location revenue, when the past-6-month assortment is incomplete for that channel:

- **KEHE:** missing any of the 6 cans or any of the 3 powders.
- **Direct (not a kava bar):** same as KEHE.
- **Direct (kava bar):** carries extract or flakes but not cans; or carries cans but not extract/flakes; or missing any of the 6 cans.
- **DSD:** missing any of the 6 cans.

Coverage is shown as Cans n/6 and Powders n/3. The tab lists up to 25 accounts per channel chart.

## New leads

The Find New Leads panel at the top of the page is described in [`lead-finder.md`](lead-finder.md). The rest of this section is about the older list below it.

Parameterized searches (industry, state, and “not a current customer”) are not built yet. Synced HubSpot Prospect companies and ZoomInfo prospects stay behind **Preview synced prospects**.

## Competitor names

The list starts with the SPINS comparison brands. Extra names can be added for scrape targets that are not on that list. The door filter reads `store_locator_doors` for the selected competitor channel, state, and industry type, and hides names that already match an account. Automated locator scrapes are not running; `lead_scrape_runs` is ready for that job.

## Outbound Callers (Ivee Drive)

The **Ivee outbound folder** on Google Drive holds caller research and account lists. It is shared with the ARK service account. Default folder id: `1Ppod6Fc-OQWREgC2rQ12pej5FPth7xPY` ([open folder](https://drive.google.com/drive/folders/1Ppod6Fc-OQWREgC2rQ12pej5FPth7xPY)). Override with `GOOGLE_DRIVE_IVEE_OUTBOUND_FOLDER_ID` in `.env`. The New Business tab links to Drive; Drive sync into ARK is not wired yet.

## Symbo webhooks

Production endpoint (HTTPS only):

`https://leilo-dashboard.vercel.app/api/webhooks/symbo`

Do not point Symbo at the site root. Subscribe to `call:completed`, `call:updated`, `action:completed`, and `action:updated`. Set `SYMBO_WEBHOOK_SECRET` in Vercel to the secret shown when the webhook is saved. Payloads land in `symbo_webhook_events`. The New Business tab counts `call:completed` and `call:updated` per user for today, 7 days, and 30 days, using `received_at`. Set `SYMBO_USER_LABELS` to a JSON object of Symbo user id to display name. Ivee’s 90-day new-account revenue waits on a reorganized outbound folder.

## HeyReach API

Set `HEYREACH_API_KEY` in Vercel and locally. ARK lists in-progress campaign names from `campaign/GetAll` and sums messages sent for the last 14 days from `stats/GetOverallStatsByCampaign`. Set `HEYREACH_INBOX_REPLY=true` to allow replies from the Unibox through `inbox/SendMessage`.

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

Payloads land in `heyreach_webhook_events`. Reply events from the last 14 days show in the Unibox.
