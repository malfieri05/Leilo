import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { describe, it } from "node:test";
import { allNavItems, renamedRoutes, sidebarNav } from "./nav";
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

  it("links only to pages that exist, each with its own title", () => {
    for (const item of allNavItems()) {
      assert.ok(hasPage(item.href), `${item.href} has no page`);
      assert.notEqual(pageMetaFor(item.href).title, "Leilo", `${item.href} has no title`);
    }
  });

  it("never links to an old URL", () => {
    const old = new Set(renamedRoutes.map((route) => route.from));
    for (const item of allNavItems()) assert.ok(!old.has(item.href), item.href);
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
