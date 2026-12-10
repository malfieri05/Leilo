import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { readThemeChoice, resolveTheme } from "./theme";

describe("theme", () => {
  it("uses an explicit choice over the system", () => {
    assert.equal(resolveTheme("dark", false), "dark");
    assert.equal(resolveTheme("light", true), "light");
  });

  it("defaults to dark when nothing is stored", () => {
    assert.equal(readThemeChoice(null), "dark");
    assert.equal(readThemeChoice("nope"), "dark");
    assert.equal(resolveTheme("system", true), "dark");
    assert.equal(resolveTheme("system", false), "light");
  });

  it("reads a stored light or dark choice", () => {
    assert.equal(readThemeChoice("light"), "light");
    assert.equal(readThemeChoice("dark"), "dark");
  });
});
