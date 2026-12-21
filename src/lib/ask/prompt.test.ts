import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { askCatalog, askNavItems, splitAskText } from "./catalog";
import { askSystemPrompt, lastUserText, LIVE_DATA_REFUSAL } from "./prompt";
import { formatAskSearch, searchAsk } from "./search";

const BRAIN = `# Core Definitions

## POD (point of distribution)

Each account × SKU sold during the selected period counts as one POD.

## Sales to vs. sales through a distributor

Sales to a distributor is Leilo's invoice. Sales through is the distributor's sales to retailers.

## KEHE

Stock status shows inventory for each SKU in each DC.
`;

describe("ask catalog", () => {
  it("includes every sidebar href", () => {
    const catalog = askCatalog();
    for (const item of askNavItems()) {
      assert.ok(
        catalog.some((tab) => tab.href === item.href),
        item.href,
      );
    }
  });

  it("links the longer sales path", () => {
    const parts = splitAskText("Open /sales/kehe, not the overview.");
    assert.deepEqual(
      parts.filter((part) => part.kind === "link"),
      [{ kind: "link", href: "/sales/kehe" }],
    );
  });
});

describe("ask search", () => {
  it("finds POD in Brain", () => {
    const result = searchAsk("What is a POD?", BRAIN);
    assert.ok(result.sections.some((section) => /POD/i.test(section.heading)));
    assert.match(formatAskSearch(result), /account/);
  });

  it("finds POD in a Google Doc plain-text export", () => {
    const buried = `ARK Brain: Start Here\r\n${"x".repeat(800)}\r\nPOD (point of distribution): Each account × SKU sold during the selected period counts as one POD.\r\n`;
    const result = searchAsk("What is a POD?", buried);
    assert.match(formatAskSearch(result), /account × SKU/);
    assert.equal(result.liveData, false);
  });

  it("points KEHE stock at Stock Status / Fill Rates", () => {
    const result = searchAsk("Where is KEHE stock?", BRAIN);
    assert.ok(result.tabs.some((tab) => tab.href === "/stock-status"));
  });

  it("refuses live revenue questions", () => {
    const text = formatAskSearch(searchAsk("How much revenue this month?", BRAIN));
    assert.match(text, new RegExp(LIVE_DATA_REFUSAL.replace(/[.]/g, "\\.")));
  });
});

describe("ask prompt", () => {
  it("refuses live data and names the current page", () => {
    const prompt = askSystemPrompt({ search: "POD: one account times one SKU.", pathname: "/sales", liveData: true });
    assert.match(prompt, new RegExp(LIVE_DATA_REFUSAL.replace(/[.]/g, "\\.")));
    assert.match(prompt, /Current page: \/sales/);
    assert.match(prompt, /\/sales\/kehe/);
    assert.match(prompt, /one account times one SKU/);
  });

  it("does not refuse definition questions", () => {
    const prompt = askSystemPrompt({ search: "POD: one account times one SKU.", pathname: "/sales" });
    assert.doesNotMatch(prompt, /Say exactly:/);
    assert.match(prompt, /definition or navigation/);
  });

  it("reads the last user text", () => {
    assert.equal(
      lastUserText([
        { id: "1", role: "user", parts: [{ type: "text", text: "first" }] },
        { id: "2", role: "assistant", parts: [{ type: "text", text: "ok" }] },
        { id: "3", role: "user", parts: [{ type: "text", text: "What is a POD?" }] },
      ]),
      "What is a POD?",
    );
  });
});
