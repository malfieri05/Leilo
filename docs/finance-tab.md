# Finance tab

Scaffold for finance workflows that are not fully specified yet. Primary nav sits under **Marketing**.

## Grocery ROI parameters

Google Sheet template for grocery spend assumptions. Shared with the ARK service account.

- Default id: `1_wNVWhvNu4CdR98y7HpgG-HPtFY5NVJTknBIRtMftDM` (override with `GOOGLE_SHEET_GROCERY_ROI_ID`, optional `GOOGLE_SHEET_GROCERY_ROI_GID`).
- **In ARK:** Grocery spend calculator (`GrocerySpendCalculator`) uses the template math and a retailer dropdown from synced orders (grocery Industry Types). Region and period filters match Sales Overview.
- Fixture copy: `fixtures/grocery-roi-parameters-template.csv`.

## Placeholders

- **DSD promotion parameters** — not connected.
- **Glimpse / billbacks** — not connected.
- **QuickBooks** — not connected.