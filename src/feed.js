/* Paging state for the Community feed, kept apart from the DOM so it can be tested.
 * A reset() starts a new "generation": replies to older requests are ignored, so a slow
 * search can never overwrite or mix into the results of a newer one. */

/** `fetchPage(page)` must resolve to `{ items, total }`; it reads the current search and sort itself. */
export function createFeed(fetchPage) {
  let generation = 0;
  let page = 0;          // last page that loaded successfully
  let loading = false;
  const feed = { items: [], total: 0 };

  feed.reset = () => {
    generation += 1;
    page = 0;
    loading = false;
    feed.items = [];
    feed.total = 0;
  };

  /** Loads the next page. Resolves false if nothing changed (already loading, or outdated by a reset). */
  feed.loadNext = async () => {
    if (loading) return false;
    loading = true;
    const started = generation;
    try {
      const data = await fetchPage(page + 1);
      if (started !== generation) return false;
      page += 1;
      feed.items = feed.items.concat(data.items);
      feed.total = data.total;
      return true;
    } catch (err) {
      if (started !== generation) return false;
      throw err;
    } finally {
      if (started === generation) loading = false;
    }
  };

  feed.remove = id => {
    const before = feed.items.length;
    feed.items = feed.items.filter(item => item.id !== id);
    feed.total = Math.max(0, feed.total - 1);
    return before !== feed.items.length;
  };

  return feed;
}
