import assert from "node:assert/strict";
import test from "node:test";
import { contactFullName, pickPrimaryContact } from "@/lib/sources/hubspot-contacts";

test("primary contact is the lowest HubSpot id", () => {
  const picked = pickPrimaryContact([
    { id: "90", fullName: "Later" },
    { id: "12", fullName: "First" },
    { id: "40", fullName: "Middle" },
  ]);
  assert.equal(picked?.id, "12");
});

test("contact name falls back to email", () => {
  assert.equal(contactFullName("Ada", "Lovelace", null), "Ada Lovelace");
  assert.equal(contactFullName("", "", "ada@example.com"), "ada@example.com");
  assert.equal(pickPrimaryContact([]), null);
});
