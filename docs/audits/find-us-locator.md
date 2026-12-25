# Find Us store locator: the sheet against HubSpot

Checked Dec 24, 2026. The sheet, HubSpot and the database were only read. Nothing was written to the sheet.

- **Sheet:** "Leilo locations (synced with Leilo.com)", tab `CURRENT`, last edited Dec 10, 2026. ARK's service account can view it but not edit it.
- **Should be listed:** exactly what the Retailer Map shows when it opens. That is every HubSpot location with a paid order whose ARK customer type is Key, At risk, New or Mature (`src/config/store-locator.ts`), and every store of a self-distribution chain.
- **Weston's rules (Dec 24, 2026):** a store already on the sheet keeps the sheet's name. New stores use HubSpot's name. A row that is not in HubSpot is never removed, only marked for review. Customers in HubSpot stay listed even without a recent order. Phones stay blank on new rows.
- **Files:** [`find-us-changes.csv`](find-us-changes.csv) has every line with its reason and HubSpot link. [`find-us-proposed.csv`](find-us-proposed.csv) is the full proposed list in the sheet's own columns. [`find-us-legal-names.csv`](find-us-legal-names.csv) lists the names to fix in HubSpot.

## Counts

All counts are locations.

| | Locations |
| --- | --- |
| On the sheet now | 2,200 |
| Should be listed | 2,567 |
| Already on the sheet, stay | 857 |
| of those, address to **CHANGE** | 66 |
| **ADD** | **1,701** |
| Should be listed, not added until a review row is checked | 9 |
| **REMOVE** | **624** |
| **REVIEW** by hand, stay until then | **728** |
| **KEEP**, customer in HubSpot without a recent retailer order | **16** |
| Proposed list | 3,277 |

The 728 to review include 25 of the 857. The other 703 and the 16 are extra rows that stay on the sheet, which is why the proposed list is longer than 2,567.

Of the 2,567, 378 have no map pin in ARK because their address could not be placed. They still belong on the list.

## Self-distribution chains

Leilo ships to one store and that store supplies the others, so the others have no orders. HubSpot marks them with **Self-Distribution**. Seven chains have it. The rule adds 39 locations and turns one Past location active (Island Vibes Orlando).

| Chain | Locations listed | Added by the rule | Orders are on | Customer type |
| --- | --- | --- | --- | --- |
| Ra Shop | 14 | 13 | #5 Baton Rouge (Nicholson) | Mature |
| Smokers Haven | 13 | 12 | Laconia (979 Union Ave) | Key |
| Sonder Unlimited (Roots & Leaves, Colorado Mountain Kava) | 9 | 7 | Mile High Kava, Colorado Mountain Kava | Key |
| Island Kava | 3 | 2 | Lindenhurst | Key |
| Northland Vapor | 3 | 2 | South Fargo (25th St S) | Key |
| Acadia Canna & Kratom | 3 | 2 | Rochester | Mature |
| Island Vibes | 3 | 1 | Island Vibes Franchise inc | Mature |

For Island Vibes only the franchise company is marked in HubSpot, not its stores. Its Orlando store last ordered in July 2024. HubSpot also has the Cape Coral store as the parent of the franchise company, so Cape Coral is treated as the parent record and is not listed.

## ADD: 1,701

| Customer type | Locations |
| --- | --- |
| Mature | 678 |
| New | 372 |
| At risk | 337 |
| Key | 314 |

Most are in CA (551), CO (147), NY (144), FL (138) and TX (104).

Check these before they go on the site. Each has a note in the changes file.

- 79 have no street in HubSpot, so a shopper could not find them.
- 67 more have a street but no city or no ZIP.
- 7 have a delivery note in their HubSpot address, such as "Please deliver between 12-7pm". It would show on the website.
- 11 have an Industry Type that is probably not a store: Manufacturer, Sub-Distributor, Online Retailer, Supplement or Partner.
- 3 are outside the United States (British Virgin Islands, Cayman Islands).

## REMOVE: 624

Only rows matched to a HubSpot company of a similar name whose type is not listed. "No recent order" means ARK gives it no customer type: it has no paid retailer order, or it is a distributor.

| Reason | Rows |
| --- | --- |
| Past customer | 489 |
| No recent order, HubSpot Type Prospect | 121 |
| No recent order, HubSpot Type Past Distributor | 6 |
| No recent order, HubSpot Type Active Distributor | 4 |
| No recent order, HubSpot Type Past Customer | 3 |
| No recent order, HubSpot Type Partner | 1 |

## REVIEW: 728

These stay on the sheet until someone looks.

| Reason | Rows |
| --- | --- |
| Not in HubSpot – review | 559 |
| Second row for a store that is already matched | 56 |
| Same address as a Past or other unlisted company with a different name, so maybe another store | 40 |
| HubSpot Type is blank and no recent order in ARK | 39 |
| Same address as a listed store, very different name | 25 |
| May be a listed store, which is not added until someone checks | 9 |

"Not in HubSpot" means no HubSpot company matched by street, by house number and name, or by name in the same city. A store that moved and changed its name would also land here. Many belong to chains: Cloud 9 Smoke & Vape (50 rows), Shag (13), Savi Provisions (10), Smoker's Destiny (9), Hookah Hookup (8), Sprouts (7), Wild Side Smoke Shop (7), Erewhon (6), Pimo Liquors (5).

The 25 listed stores with a very different name keep the sheet's name. Seven are Wild Side stores that HubSpot calls Purple Haze. Either the store changed or HubSpot uses a company name.

| Sheet row | Name on the sheet | Name in HubSpot | Address on the sheet |
| --- | --- | --- | --- |
| 21 | SIP N'NIP MARKET | SQUARE K LLC/DBA SIPN'NIP MARKET | 27792 Aliso Creek RD ste B100, Aliso Viejo, CA, 92656 |
| 32 | Elevate Island | Roots & Leaves – The Vibery | 6200 Smith Bay Road Suite 3, Red Hook, St. Thomas, 00802 |
| 113 | Gourmet A'Fare | Lincoln Market Greenpoint | 1133 Manhattan Ave, Brooklyn, NY, 11222 |
| 184 | 7-Eleven - Los Angeles_106 | 7-11 #38062 (York) Ave 54 | 5326 York Blvd, Los Angeles, CA 90042 |
| 252 | Wild Side Smoke Shop | Purple Haze Smoke Shop - Los Angeles, CA (11279 Santa Monica Blvd) | 11279 Santa Monica Blvd Los Angeles CA 90025 |
| 312 | Surf Liqour | Falcon Wings llc | 2522 Main St, Santa Monica, CA, 90405 |
| 339 | Wild Side Smoke Shop | Purple Haze Smoke Shop - Winnetka, CA | 7576 Winnetka Ave Winnetka CA 91306 |
| 444 | Balport Liquor | Bal-Port Liquors | 4521 West Coast Hwy, Newport Beach, CA 92663 |
| 532 | Bills Liquors - Los Angeles | Bill's Liquor-Culver Blvd | 11700 Culver Blvd, Los Angeles, CA 90066 |
| 681 | 76 - Pasadena_2 | Terra Convenience (BMB Oil, INC) | 155 E Glenarm St, Pasadena, CA 91105 |
| 693 | The Kwik Stop | Jadoon's Park Circle Market | 5137 North Rhett Ave, North Charleston, South Carolina, 29405 |
| 720 | Wild Side Smoke Shop | Purple Haze Smoke Shop - Sherman Oaks, CA | 12910 Magnolia Blvd Sherman Oaks CA 91423 |
| 766 | N7th Market Deli | Classy Bite 2(Cod | 183 Bedford Ave, Brooklyn, NY, 11211 |
| 939 | Lifted Botanical Wellness Bar | Renew Performance Center | 600 E Colorado Blvd, Pasadena, CA, 91101 |
| 1033 | AMERICAN GASOLINE | VP Racing (Long Beach) | 3605 E 7TH ST, Long Beach, CA 90804 |
| 1073 | Pine Tree Natural Organic Land | Mr Kale\* | 744 Franklin Ave, Brooklyn, NY, 11238 |
| 1470 | Wild Side Smoke Shop | Purple Haze Smoke Shop - Chatsworth, CA | 9857 Topanga Canyon Blvd Chatsworth CA 91311 |
| 1486 | Earth Fare | Sprouts Farmers Market #549 – Concord, NC | 8885 Christenbury Pkwy, Concord, NC 28027 |
| 1626 | Wild Side Smoke Shop | Purple Haze Smoke Shop - Northridge, CA | 8678 Lindley Ave. Northridge CA 91325 |
| 1637 | Wild Side Smoke Shop | Purple Haze Smoke Shop - Studio City, CA | 4358 Laurel Canyon Blvd Studio City CA 91604 |
| 1640 | North Land Vapor | Northland Vapor – Fargo (45th St S) | 4265 45th St S, Fargo, MN, 58104 |
| 1734 | Wild Side Smoke Shop | Purple Haze Smoke Shop - Los Angeles, CA (3101 Overland Ave) | 3101 Overland Ave Unit C Los Angeles CA 90025 |
| 1873 | Bob's Market - National | Bob's Food Mart & Liquors | 10000 National Blvd, Los Angeles, CA 90034 |
| 1901 | Wild Side Smoke Shop | Smoke Zone Smoke Shop - Manhattan, KS | 708 N. Manhattan Ave Manhattan KS 66502 |
| 2079 | Orangily | SPARKLING HAMILTON COUNTY LLC (D.B.A. Loren's Alcohol-Free Beverages) | 5790 East Main Street, Carmel, Indiana 46033 |

## KEEP: 16

Customers in HubSpot (Type Key, Customer, At Risk or New) with no recent retailer order in ARK. They stay listed. The changes file names them.

## CHANGE: 66

Only the address changes. The sheet's name stays, also on the 604 rows where HubSpot words it differently. A HubSpot address with no street, city or ZIP never replaces the one on the sheet. Differences in capitals, punctuation and common abbreviations are not counted. Most suite differences are left out too, but a few still show ("Street D124" and "Street, D124").

## Names to fix in HubSpot: 71

71 listed locations have a HubSpot name that looks like a legal name (LLC, Inc, Corp, Ltd, DBA). On 50 of them it would show on the website, because the row is new.

## Columns

| # | Sheet column | Filled now (of 2,200) | From HubSpot |
| --- | --- | --- | --- |
| 1 | `id` | 2,199 | None. The locator gives each row its own ID. Kept as is, blank on new rows |
| 2 | `Title` | 2,200 | Company name |
| 3 | `Address` | 2,200 (8 hold only commas) | Street address, Street address 2, City, State, Postal code, as "street, city, ST 12345" |
| 4 | `Website` | 1,231 | Website URL, else Company domain name. New rows only |
| 5 | `Phone` | 556 | Phone number. **Left blank on new rows**: 1,360 have one, but some may be an owner's own phone |
| 6 | `Categories` | 1,315 | Industry Type, turned into the words the sheet already uses (Kava Bars becomes Kava Bar). New rows only. Blank when nothing fits |
| 7 | `Email` | 3 | Not filled |
| 8 | `Description` | 1 | Not filled |
| 9 to 15 | `Hours Sun` to `Hours Sat` | 310 to 363 | HubSpot has no store hours. Kept as is |
| 16 | `Priority` | 2,199 (all FALSE) | FALSE on new rows |
| 17, 18 | `Custom Button Text`, `Custom Button URL` | 0 | Not filled |

On a row that stays, only Address changes. Its name, website, phone, category and hours are kept.

## How stores were matched

The Retailer Map no longer reads this sheet, so there was no match to reuse. The new one is in `src/lib/sources/locator/compare.ts`, with tests, and uses the addresses behind the map pins. Each row and each company is used once, in this order:

1. Same street, and the same ZIP or city. The Census address behind the company's map pin counts as its street too.
2. Same ZIP and house number, similar street and similar name. When a ZIP is missing, the same in one state.
3. Same name in the same city, when only one of each fits.
4. Similar name in the same city, when HubSpot has no street and only one of each fits.

To run it again (reads only):

```
npx tsx --env-file=.env.local -r ./scripts/snapshot/hook.cjs scripts/find-us-audit.mts
```

Thirteen addresses appear twice in the proposed list, mostly because a row on the sheet stays until someone reviews it. Five are two HubSpot companies at one address: 18875 Kirkcolm Ln (Porter Ranch, CA), 4976 Newport Ave (San Diego, CA), 130 W Main St (Denison, TX), 42 Cross Creek Ln (Leavenworth, WA) and 415 E Menomonee St (Milwaukee, WI).

## Plan: an admin page that updates the sheet (not built)

**What an admin sees.** A "Find Us" page under Admin with three lists, Add, Remove and Change, each with counts, reasons and HubSpot links. Every line has a checkbox. Lines that need a person (not in HubSpot, very different name, no street, not a store) start unchecked. A "Keep on the site" choice takes a store out of the Remove list for good. A store already on the sheet keeps its name. A "Website name" field sets the name of a new store when HubSpot's is a legal name.

**What Approve does.**

1. Reads the sheet again and stops if a row in the approval has changed since the page loaded.
2. Saves a full copy of the tab in ARK, so an update can be undone.
3. Edits the same tab of the same file, so the link never changes. It changes only the Address cells that were approved, deletes approved rows by their `id` from the bottom up, and adds new rows at the end.
4. Reads the sheet back, checks the result, and records who approved what.

It never clears or rewrites the tab, so hours, phones and IDs stay.

**Access it needs.**

- Change the sheet's sharing for `leilo-ark-sheets@leilo-ark-system.iam.gserviceaccount.com` from Viewer to Editor.
- The Google permission to write to Sheets. ARK's code already has it for the old "Publish to sheet" button. Once that is gone, use it in one file only, with a test that fails if any other file does. The HubSpot write token is guarded the same way.
- New ARK tables for approvals, "keep" choices, website names and the saved copies.

**How often.** Compare once a day after a sync, and show the number waiting on the page. Approve once a week. Nothing should reach the sheet without a click.

**First steps.**

1. Look at the 728 rows to review, chains first, and fix the 50 legal names that would show on new rows.
2. Try one new row with a blank `id` and see whether the locator fills it in. That decides how new rows are added.
3. Turn off the old "Publish to sheet" button on the Store list page. It uses another rule (a paid order in the last 180 days) and other columns, and its tab, "Find Us export", is not in the sheet.
