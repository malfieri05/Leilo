import assert from "node:assert/strict";
import test from "node:test";
import { channelThroughPredicate, classifyHubSpotChannelOrder } from "@/lib/sources/hubspot-channel-orders";

test("HubSpot order prefixes split KEHE and DSD sales through", () => {
  assert.equal(classifyHubSpotChannelOrder("#K-1044")?.orderingMethod, "KEHE");
  assert.equal(classifyHubSpotChannelOrder("K-9")?.orderingMethod, "KEHE");
  assert.equal(classifyHubSpotChannelOrder("#DSD-88")?.orderingMethod, "DSD");
  assert.equal(classifyHubSpotChannelOrder("#B-100"), null);
  assert.equal(classifyHubSpotChannelOrder("  #dsd-2 ")?.direction, "through");
});

test("through revenue prefers HubSpot once those orders exist", () => {
  const kehe = channelThroughPredicate("KEHE");
  assert.match(kehe, /source = 'hubspot'/);
  assert.match(kehe, /ordering_method = 'KEHE'/);
  assert.match(kehe, /source = 'kehe'/);
  const dsd = channelThroughPredicate("DSD", "orders");
  assert.match(dsd, /orders\.source IN \('dsd', 'encompass'\)/);
  assert.match(dsd, /ordering_method = 'DSD'/);
});
