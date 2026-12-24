const GROCERY_ORDER = [
  "natural chain grocery",
  "conventional grocery",
  "natural grocery",
  "supermarket",
  "independent grocery",
];

/** Grocery first, then other industries, with smoke shops and kava bars last. */
export function compareChainIndustries(left: string, right: string) {
  const rank = industryRank(left) - industryRank(right);
  if (rank !== 0) return rank;
  return left.localeCompare(right);
}

export function groupChainsByIndustry<T extends { industryType: string }>(chains: T[]) {
  const groups = new Map<string, T[]>();
  for (const chain of chains) {
    const industry = chain.industryType.trim() || "Needs a type";
    const list = groups.get(industry) ?? [];
    list.push(chain);
    groups.set(industry, list);
  }
  return [...groups.entries()]
    .sort(([left], [right]) => compareChainIndustries(left, right))
    .map(([industry, accounts]) => ({ industry, accounts }));
}

/** `zero=1` in the address shows chains with no revenue this year too. */
export function showsZeroChains(value: string | string[] | undefined | null) {
  return (Array.isArray(value) ? value[0] : value) === "1";
}

/** Chain Accounts lists chains with revenue this year to date, the page's period, unless $0 accounts are switched on. */
export function chainsWithRevenue<T extends { revenueYtd: number }>(chains: T[], showZero: boolean) {
  return showZero ? chains : chains.filter((chain) => chain.revenueYtd > 0);
}

function industryRank(industry: string) {
  const key = industry.trim().toLowerCase();
  const grocery = GROCERY_ORDER.indexOf(key);
  if (grocery !== -1) return grocery;
  if (key === "needs a type") return 400;
  if (key.includes("kava bar")) return 300;
  if (key.includes("smoke")) return 200;
  return 100;
}
