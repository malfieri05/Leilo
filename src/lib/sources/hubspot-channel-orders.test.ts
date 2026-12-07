import assert from "node:assert/strict";
import test from "node:test";
import { channelThroughPredicate, classifyHubSpotChannelOrder } from "@/lib/sources/hubspot-channel-orders";
import { keheFillOrderSql } from "@/lib/sources/kehe-overview";

test("HubSpot order prefixes split KEHE, DSD, and UNFI sales through", () => {
  assert.equal(classifyHubSpotChannelOrder("#K-1044")?.orderingMethod, "KEHE");
  assert.equal(classifyHubSpotChannelOrder("K-9")?.orderingMethod, "KEHE");
  assert.equal(classifyHubSpotChannelOrder("#DSD-88")?.orderingMethod, "DSD");
  assert.equal(classifyHubSpotChannelOrder("#U-12")?.orderingMethod, "UNFI");
  assert.equal(classifyHubSpotChannelOrder("#B-100"), null);
  assert.equal(classifyHubSpotChannelOrder("  #dsd-2 ")?.direction, "through");
});

test("through revenue is HubSpot channel orders only", () => {
  const kehe = channelThroughPredicate("KEHE");
  assert.match(kehe, /source = 'hubspot'/);
  assert.match(kehe, /ordering_method = 'KEHE'/);
  assert.doesNotMatch(kehe, /source = 'kehe'/);
  const dsd = channelThroughPredicate("DSD", "orders");
  assert.match(dsd, /orders\.source = 'hubspot'/);
  assert.match(dsd, /ordering_method = 'DSD'/);
  assert.match(dsd, /revenue, 0\) <> 0/);
  assert.doesNotMatch(dsd, /encompass/);
  const fill = keheFillOrderSql();
  assert.match(fill, /source = 'hubspot'/);
  assert.match(fill, /ordering_method = 'KEHE'/);
  assert.match(fill, /direction = 'through'/);
  assert.doesNotMatch(fill, /source = 'kehe'/);
  assert.doesNotMatch(fill, /revenue/);
  assert.match(fill, /971689544/);
  assert.match(fill, /1508836188/);
});
