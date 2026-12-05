# HubSpot line item → Master SKU

Client workbook (Dec 2026): [Leilo HubSpot Line Item to SKU Mapping](https://docs.google.com/spreadsheets/d/1WSvhdbHZbJ_NiK3W9QQWQfDcIsGlMVyGsghg-f5-v4k/edit). Shared with the ARK service account. Snapshot CSVs: `fixtures/hubspot-sku-map/`.

This is **naming and unit rules only**. It does not replace the distributor pricelist ([sku-tab.md](sku-tab.md)) or order/channel classification ([hubspot-ark-key.md](hubspot-ark-key.md)). Ingest maps HubSpot line names through `fixtures/hubspot-sku-map/`. An order with no line items still stores one line (`sku` = order name).

## Lookup

Match **pipeline + line item name**, case-insensitive.

| HubSpot pipeline | Order prefix | Tab name in the workbook |
| --- | --- | --- |
| Order Pipeline | `#B-` (Shopify Direct / sales-to) and Rep Rally (`RepRally` tag) | Order Pipeline |
| KEHE Orders | `#K-` | KEHE Orders |
| DSD to Retailer Orders | `#DSD-` | DSD to Retailer Orders |

A name that is not listed is new: map it by the same patterns and add a row. UNFI is not in the sheet; treat it like KEHE when `#U-` appears.

## Cans vs paid product

1. **Paid (Sample if $0)** — paid when the line has dollars; sample when amount is `$0` (samples can sit on paid orders).
2. **Sample** — always sample.
3. Samples count toward **cans/sticks out the door**, never toward paid product.
4. POS, merch, packaging, test, and discount-adjustment (`-10%`) lines are **not product**. Leave them out of can totals. They still sit inside HubSpot `hs_total_price` today.

**Do not add KEHE or DSD cans to Order Pipeline cans.** Distributors buy through Order Pipeline (`#B-` sales-to). KEHE/DSD are sell-through. Same split as revenue in [revenue-truth.md](revenue-truth.md).

## Quantity units

Never infer cans from the pack size in the name. Multiply HubSpot qty by **Cans / sticks per qty** on Line Item Mapping.

| Channel | Qty on the HubSpot line | Cans / sticks per qty |
| --- | --- | --- |
| Order Pipeline | Usually 1 “pack” | 1, 4, 12, 36, 72, … as mapped (name can lie) |
| KEHE singles | 12-can cases | 12 |
| KEHE 4-packs | Cases of 6 four-packs | 24 |
| KEHE drink mix | Sticks | 1 |
| DSD | Already cans | 1 |

Name vs mapped qty (do not “fix” from the title):

- `luna sleep (melatonin) variety: … 12 pack` → **72** (priced as a mastercase).
- Some `… - default title` Sunset rows → **1**, not 72.

Matches standing case math on the pricelist: 12 cans per single-can case, 24 cans per 4-pack case.

## Master SKUs vs catalog vs website

Single cans and 4-packs of the **same flavor are always different Master SKUs**. Join to `sku_catalog` on **KEHE UPC** (workbook “KEHE UPC” = pricelist unit UPC). HubSpot product codes (`RH`, `TB`, `LLCP`, …) are aliases, not GTINs.

| Namespace | Example | Do not mix with |
| --- | --- | --- |
| Master SKU (this sheet) | `Raspberry Hibiscus – Single Can` | Pricelist description `Leilo Kava Tonic, Raspberry Hibiscus` |
| HubSpot product code | `RH`, `CLASSIC`, `SUNSET` | Website `FG-12-RH` |
| Website SKU ([leilo.md](leilo.md)) | Classic Variety = `FG-12-SUNSET` | HubSpot `SUNSET` = **retired 72-pack General Variety**, not Classic |

Legacy names roll up by HubSpot product code:

| Old HubSpot name | Master SKU | Code |
| --- | --- | --- |
| Tango Berry | Tangerine Mango – Single Can | TB |
| Lemon Ginger | Moscow Mule – Single Can | LG |
| Leilo Lite / Lite / Coconut Pineapple Mango / sugar-free Pina | Pina Colada – Single Can | LLCP |
| Sunset / Leilo / Pina Colada Variety | General Variety (72-pack, retired) | SUNSET |

DSD HubSpot lines already use current names (`dsd – moscow mule …`). The “DSD already maps Lemon Ginger” note is HubSpot import, not ARK code.

## Variety Routing

Keep the variety as its **own Master SKU**, then split cans for flavor mix. Shares scale with pack size (a Classic 72-pack is the same 1:1:1 as the 36-pack → 24 of each).

| Recipe | Pack | Split |
| --- | --- | --- |
| Classic Variety | 36 (or 72) | RH / BO / TM equal |
| Mocktail Variety | 36 (or 72) | MM / PC / LM equal |
| General Variety | 72 | 12 of each of the six RTD flavors (no Luna) |
| Older 72-pack mix (5 flavors) | 72 | 12 RH, 12 BO, 12 TM, 12 LG, 24 PC |
| Variety Sampler (6 / 12) | 6 / 12 | one / two of each of the six (confirmed Dec 2026) |
| Pina/Luna Sampler (6) | 6 | **assumed** 3 PC + 3 Luna |
| Sampler – contents unknown | 1 | unassigned cans (8/10/16-can and cans & powder kits) |
| Drink Mix Variety (60) | 60 | 20 Berry / 20 Lemon Lime / 20 Orange (`FG-60-VAR-STICK`) |

## Product types (sheet)

Cans/RTDs · Kava Powders · Shots · Kava Extract · Kava Flakes · Kava Supply.

ARK `sku_catalog` only has RTD cans and Powder (plus Other). Shots, Luna, extract, flakes, tincture, capsules, variety packs, and merch **are not on the pricelist**. They still map here for HubSpot Order Pipeline.

## What is in HubSpot vs the pricelist

KEHE UPCs on the crosswalk match the 2026 pricelist unit UPCs where both exist (RH/BO/TM/PC/LM/MM singles, RH/PC 4-packs, Berry and Lemon Lime sticks).

Present in catalog, **no** HubSpot KEHE line in the sheet: BO/LM/MM/TM 4-packs, Orange sticks. Present in HubSpot Order Pipeline, **not** in catalog: Luna, variety packs, shots, extract/flakes/supply, drink-mix variety.

DSD has no drink-mix or shots lines. One DSD catch-all: `dsd – assorted flavors (not reported)` → Assorted – Flavor Not Reported (DSD).

## Still assumed (client)

- Pina/Luna sampler = 3 + 3.
- `Calming Kava Drink Mix` with no flavor = Berry.
- 8-, 10-, 16-can and cans & powder kits stay unassigned until contents are known.

## Ingest

1. Read line items (name + qty + amount).
2. Match pipeline + lowercase name → Line Item Mapping.
3. Drop non-product rows from can/SKU mix.
4. Mark sample vs paid from Default line type and `$0`.
5. Cans = qty × Cans/sticks per qty.
6. Variety recipes store **flavor** Master SKUs (revenue split by can/stick share) so SKU mix is by flavor, not the pack name.
7. Display names come from the stored Master SKU. `sku_catalog` still matches UPC/GTIN when the line looks like a code.

Do not sync this workbook as a second pricelist. Names HubSpot uses live here; commercial identity (UPC, GTIN, FOB) stays on `sku_catalog`.
