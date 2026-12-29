/** What can be played on the page for this link: { kind: 'youtube' | 'spotify', id } or null. */
export function embedFor(link) {
  let url;
  try { url = new URL(link); } catch (_) { return null; }
  const host = url.hostname.replace(/^(www|m|music)\./, '');
  if (host === 'youtu.be' || host === 'youtube.com') {
    const id = host === 'youtu.be' ? url.pathname.slice(1)
      : url.searchParams.get('v') || (url.pathname.match(/^\/(?:embed|shorts|live)\/([^/]+)/) || [])[1];
    return /^[\w-]{11}$/.test(id || '') ? { kind: 'youtube', id } : null;
  }
  if (host === 'open.spotify.com') {
    const m = url.pathname.match(/^(?:\/intl-[a-z-]+)?\/((?:track|album|playlist|episode)\/[A-Za-z0-9]+)/i);
    return m && { kind: 'spotify', id: m[1] };
  }
  return null;
}
