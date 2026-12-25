# Find Us store locator: the sheet against HubSpot

Checked Dec 24, 2026. The sheet, HubSpot and the database were only read. Nothing was written to the sheet.

- **Sheet:** "Leilo locations (synced with Leilo.com)", tab `CURRENT`, last edited Dec 10, 2026. ARK's service account can view it but not edit it.
- **Should be listed:** exactly what the Retailer Map shows when it opens. That is every HubSpot location with a paid order whose ARK customer type is Key, At risk, New or Mature (`src/config/store-locator.ts`).
- **Files:** [`find-us-changes.csv`](find-us-changes.csv) has every add, remove and change with its reason and HubSpot link. [`find-us-proposed.csv`](find-us-proposed.csv) is the full proposed list in the sheet's own columns.

## Counts

All counts are locations.

| | Locations |
| --- | --- |
| On the sheet now | 2,200 |
| Should be listed | 2,527 |
| Already on the sheet, stay | 820 |
| of those, name or address to change | 612 |
| **ADD** | **1,707** |
| **REMOVE** | **1,380** |

Of the 2,527, 373 have no map pin in ARK because their address could not be placed. They still belong on the list.

## Read this before removing anything

1. **582 of the rows to remove are not in HubSpot at all**, and many belong to chains. HubSpot may only have the chain, or the stores may buy from a distributor that sends no store list. Someone who knows these accounts should look first:

   | Chain | Rows not in HubSpot |
   | --- | --- |
   | Cloud 9 Smoke & Vape | 50 |
   | Shag | 13 |
   | Savi Provisions | 10 |
   | Smoker's Destiny | 9 |
   | Hookah Hookup | 8 |
   | Sprouts | 7 |
   | Wild Side Smoke Shop | 7 |
   | Erewhon | 6 |
   | Pimo Liquors | 5 |

2. **42 rows are customers in HubSpot but have no paid order in ARK.** Their HubSpot Type is Key, Customer, At Risk or New. Most are branches of Smokers Haven (New Hampshire) and Ra Shop (Louisiana), where the chain probably orders through one location. The rule removes them. They may well sell Leilo.
3. **HubSpot names are not written for shoppers.** Some would look wrong on the website: "Falcon Wings llc", "Terra Convenience (BMB Oil, INC)", "7-11 #38062 (York) Ave 54".

## ADD: 1,707

| Customer type | Locations |
| --- | --- |
| Mature | 686 |
| New | 372 |
| At risk | 344 |
| Key | 305 |

Most are in CA (558), NY (145), CO (143), FL (139) and TX (105).

Check these before they go on the site. Each has a note in the changes file.

- 79 have no street in HubSpot, so a shopper could not find them.
- 11 have an Industry Type that is probably not a store: Manufacturer, Sub-Distributor, Online Retailer, Supplement or Partner.
- 3 are outside the United States (British Virgin Islands, Cayman Islands).

## REMOVE: 1,380

| Reason | Rows |
| --- | --- |
| Not found in HubSpot | 582 |
| Past customer | 510 |
| In HubSpot, but no paid order in ARK, so no customer type | 231 |
| Second row for a store that is already matched | 57 |

HubSpot Type of the 231: Prospect 127, blank 47, Key 21, Customer 19, Past Distributor 6, Active Distributor 5, Past Customer 3, and one each of At Risk, New and Partner.

"Not found" means no HubSpot company matched by street, by ZIP and house number, or by name in the same city. A store that moved and changed its name would also land here.

## CHANGE: 612

| What differs | Rows |
| --- | --- |
| Name only | 548 |
| Address only | 40 |
| Both | 24 |

Most name changes are wording. About 350 are Sprouts, for example "Sprouts (Mesa) #43" and "Sprouts Farmers Market #43 – Mesa, AZ". Differences in capitals, punctuation and common abbreviations are not counted, and those rows keep the sheet's text. Most suite differences are left out too, but a few still show as address changes ("Street D124" and "Street, D124").

23 rows have the right address but a very different name. Seven are Wild Side stores that HubSpot calls Purple Haze. Either the store changed or HubSpot uses a company name. Check these by hand:

| Sheet row | Name on the sheet | Name in HubSpot | Address on the sheet |
| --- | --- | --- | --- |
| 21 | SIP N'NIP MARKET | SQUARE K LLC/DBA SIPN'NIP MARKET | 27792 Aliso Creek RD ste B100, Aliso Viejo, CA, 92656 |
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
| 1734 | Wild Side Smoke Shop | Purple Haze Smoke Shop - Los Angeles, CA (3101 Overland Ave) | 3101 Overland Ave Unit C Los Angeles CA 90025 |
| 1873 | Bob's Market - National | Bob's Food Mart & Liquors | 10000 National Blvd, Los Angeles, CA 90034 |
| 1901 | Wild Side Smoke Shop | Smoke Zone Smoke Shop - Manhattan, KS | 708 N. Manhattan Ave Manhattan KS 66502 |
| 2079 | Orangily | SPARKLING HAMILTON COUNTY LLC (D.B.A. Loren's Alcohol-Free Beverages) | 5790 East Main Street, Carmel, Indiana 46033 |

## Columns

| # | Sheet column | Filled now (of 2,200) | From HubSpot |
| --- | --- | --- | --- |
| 1 | `id` | 2,199 | None. The locator gives each row its own ID. Kept as is, blank on new rows |
| 2 | `Title` | 2,200 | Company name |
| 3 | `Address` | 2,200 (8 hold only commas) | Street address, Street address 2, City, State, Postal code, as "street, city, ST 12345" |
| 4 | `Website` | 1,231 | Website URL, else Company domain name. New rows only |
| 5 | `Phone` | 556 | Phone number. **Left blank on new rows**: 1,364 have one, but some may be an owner's own phone |
| 6 | `Categories` | 1,315 | Industry Type, turned into the words the sheet already uses (Kava Bars becomes Kava Bar). New rows only. Blank when nothing fits |
| 7 | `Email` | 3 | Not filled |
| 8 | `Description` | 1 | Not filled |
| 9 to 15 | `Hours Sun` to `Hours Sat` | 310 to 363 | HubSpot has no store hours. Kept as is |
| 16 | `Priority` | 2,199 (all FALSE) | FALSE on new rows |
| 17, 18 | `Custom Button Text`, `Custom Button URL` | 0 | Not filled |

On a row that stays, only Title and Address change. Its website, phone, category and hours are kept.

## How stores were matched

The Retailer Map no longer reads this sheet, so there was no match to reuse. The new one is in `src/lib/sources/locator/compare.ts`, with tests, and uses the addresses behind the map pins. Each row and each company is used once, in this order:

1. Same street, and the same ZIP or city. The Census address behind the company's map pin counts as its street too.
2. Same ZIP and house number, similar street and similar name.
3. Same name in the same city, when only one of each fits.
4. Similar name in the same city, when HubSpot has no street and only one of each fits.

To run it again (reads only):

```
npx tsx --env-file=.env.local -r ./scripts/snapshot/hook.cjs scripts/find-us-audit.mts
```

Five addresses appear twice in the proposed list because HubSpot has two companies there: 18875 Kirkcolm Ln (Porter Ranch, CA), 4976 Newport Ave (San Diego, CA), 130 W Main St (Denison, TX), 42 Cross Creek Ln (Leavenworth, WA) and 415 E Menomonee St (Milwaukee, WI).

## Plan: an admin page that updates the sheet (not built)

**What an admin sees.** A "Find Us" page under Admin with three lists, Add, Remove and Change, each with counts, reasons and HubSpot links. Every line has a checkbox. Lines that need a person (not in HubSpot, very different name, no street, not a store) start unchecked. A "Keep on the site" choice takes a store out of the Remove list for good, and a "Website name" field lets a store use a different name than HubSpot's.

**What Approve does.**

1. Reads the sheet again and stops if a row in the approval has changed since the page loaded.
2. Saves a full copy of the tab in ARK, so an update can be undone.
3. Edits the same tab of the same file, so the link never changes. It changes only the Title and Address cells that were approved, deletes approved rows by their `id` from the bottom up, and adds new rows at the end.
4. Reads the sheet back, checks the result, and records who approved what.

It never clears or rewrites the tab, so hours, phones and IDs stay.

**Access it needs.**

- Change the sheet's sharing for `leilo-ark-sheets@leilo-ark-system.iam.gserviceaccount.com` from Viewer to Editor.
- The Google permission to write to Sheets. ARK's code already has it for the old "Publish to sheet" button. Once that is gone, use it in one file only, with a test that fails if any other file does. The HubSpot write token is guarded the same way.
- New ARK tables for approvals, "keep" choices, website names and the saved copies.

**How often.** Compare once a day after a sync, and show the number waiting on the page. Approve once a week. Nothing should reach the sheet without a click.

**First steps.**

1. Settle the chains and the 42 customers above. Otherwise the first approval takes stores off the site that may sell Leilo.
2. Try one new row with a blank `id` and see whether the locator fills it in. That decides how new rows are added.
3. Turn off the old "Publish to sheet" button on the Store list page. It uses another rule (a paid order in the last 180 days) and other columns, and its tab, "Find Us export", is not in the sheet.
