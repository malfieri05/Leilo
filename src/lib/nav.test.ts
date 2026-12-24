import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { describe, it } from "node:test";
import { accountsNavGroup, allNavItems, distributionNavGroup, financeNavGroup, oldMapHref, renamedRoutes, resourcesNavGroup, sidebarFor, sidebarNav } from "./nav";
import { pageMetaFor } from "./page-meta";

const pagesDir = join(process.cwd(), "src", "app", "(dashboard)");

function hasPage(href: string) {
  return existsSync(join(pagesDir, ...href.split("/").filter(Boolean), "page.tsx"));
}

describe("sidebar", () => {
  it("lists the entries in Weston's order", () => {
    const names = sidebarNav.map((entry) =>
      entry.kind === "sales" ? "Sales Overview" : entry.kind === "link" ? entry.item.label : entry.group.label,
    );
    assert.deepEqual(names, [
      "My Accounts",
      "Sales Overview",
      "Accounts",
      "Distribution",
      "Lead Gen",
      "Resources",
      "Finance",
      "Admin",
    ]);
  });

  it("puts Finance and Goals under the Finance dropdown", () => {
    assert.deepEqual(financeNavGroup.items.map((item) => item.href), ["/finance", "/goals"]);
    assert.equal(pageMetaFor("/goals").title, "Goals");
  });

  it("lists Greenspoon first under Resources", () => {
    assert.equal(resourcesNavGroup.items[0].href, "/greenspoon");
    assert.equal(pageMetaFor("/greenspoon").title, "Greenspoon");
  });

  it("puts Retailer Map last under Accounts and DSD Map last under Distribution", () => {
    assert.deepEqual(accountsNavGroup.items.map((item) => item.label), [
      "All Accounts",
      "Chain Accounts",
      "Reorder Radar",
      "New Customers",
      "POD Gaps",
      "Retailer Map",
    ]);
    assert.deepEqual(distributionNavGroup.items.map((item) => item.label), [
      "Distributors",
      "Stock Status / Fill Rates",
      "DSD Map",
    ]);
    assert.equal(accountsNavGroup.items.at(-1)?.href, "/retailer-map");
    assert.equal(distributionNavGroup.items.at(-1)?.href, "/dsd-map");
    assert.equal(pageMetaFor("/retailer-map").title, "Retailer Map");
    assert.equal(pageMetaFor("/dsd-map").title, "DSD Map");
  });

  it("shows Users and Product Fit to admins only, and nothing else changes", () => {
    const hrefs = (admin: boolean) =>
      sidebarFor(admin).flatMap((entry) => (entry.kind === "group" ? entry.group.items.map((item) => item.href) : []));
    assert.ok(hrefs(true).includes("/admin/users"));
    assert.ok(hrefs(true).includes("/admin/product-fit"));
    assert.deepEqual(hrefs(false), hrefs(true).filter((href) => href !== "/admin/users" && href !== "/admin/product-fit"));
    assert.equal(pageMetaFor("/admin/product-fit").title, "Product Fit");
  });

  it("links only to pages that exist, each with its own title", () => {
    for (const item of allNavItems()) {
      assert.ok(hasPage(item.href), `${item.href} has no page`);
      assert.notEqual(pageMetaFor(item.href).title, "Leilo", `${item.href} has no title`);
    }
  });

  it("never links to an old URL", () => {
    const old = new Set(renamedRoutes.map((route) => route.from));
    old.add("/map");
    for (const item of allNavItems()) assert.ok(!old.has(item.href), item.href);
  });
});

describe("the old Map page", () => {
  it("sends the retailer view to the Retailer Map and everything else to the DSD Map", () => {
    assert.equal(oldMapHref("?view=retail"), "/retailer-map");
    assert.equal(oldMapHref("?view=retailer"), "/retailer-map");
    assert.equal(oldMapHref("?view=dsd"), "/dsd-map");
    assert.equal(oldMapHref(""), "/dsd-map");
  });

  it("keeps the other parameters", () => {
    assert.equal(oldMapHref("?view=retail&q=san+diego&region=CA"), "/retailer-map?q=san+diego&region=CA");
    assert.equal(oldMapHref("?view=dsd&q=Alabev"), "/dsd-map?q=Alabev");
  });

  it("has no page of its own, only the redirect", () => {
    assert.ok(!hasPage("/map"));
    assert.ok(existsSync(join(pagesDir, "map", "route.ts")));
  });
});

describe("renamed pages", () => {
  it("send every old URL to a page that exists, and the old page is gone", () => {
    for (const { from, to } of renamedRoutes) {
      assert.ok(hasPage(to), `${to} has no page`);
      assert.ok(!hasPage(from), `${from} still has a page, which the redirect makes unreachable`);
    }
  });
});
