import assert from "node:assert/strict";
import { test } from "node:test";
import { chainsWithRevenue, showsZeroChains } from "@/lib/sources/chain-account-industry";

test("chains with no revenue this year, or only credits, are left out until they are switched on", () => {
  const chains = [{ revenueYtd: 12.5 }, { revenueYtd: 0 }, { revenueYtd: -40 }];
  assert.deepEqual(chainsWithRevenue(chains, false), [{ revenueYtd: 12.5 }]);
  assert.equal(chainsWithRevenue(chains, true).length, 3);
  assert.equal(showsZeroChains(undefined), false);
  assert.equal(showsZeroChains("1"), true);
  assert.equal(showsZeroChains(["1", "0"]), true);
});
