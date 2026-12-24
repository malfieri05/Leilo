// Stands in for next/cache and server-only when the snapshot runs loaders outside Next: every cached function runs
// uncached, so the snapshot tests the calculations, not what a cache holds.
module.exports = {
  cacheLife() {},
  cacheTag() {},
  revalidateTag() {},
  updateTag() {},
  revalidatePath() {},
  refresh() {},
  unstable_cache: (fn) => fn,
};
