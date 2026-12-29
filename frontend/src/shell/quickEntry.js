/**
 * Lets the next visit from Threaded open from the phone, with no trip to either server.
 *
 * Threaded's link says who tapped it. `public/sw.js` opens the kept game only when that is the
 * person noted here. The note is no proof of anything: the server still checks the session on
 * every request, and an ended session signs in again.
 */
const CACHE = 'threadbound-v1';
const NOTE = '/signed-in';
const RETRIED = 'threadbound.signing-in-again';
let fromThreaded = false;

export function arrivedFromThreaded() { fromThreaded = true; }

export async function rememberEntry({ threadedUser, character, quickEntryUntil }) {
  try {
    sessionStorage.removeItem(RETRIED);
    if (!quickEntryUntil || !threadedUser?.id || !character?.id) return await forgetEntry();
    const note = { user: String(threadedUser.id), player: character.id, until: Date.parse(quickEntryUntil) };
    await (await caches.open(CACHE)).put(NOTE, new Response(JSON.stringify(note), { headers: { 'Content-Type': 'application/json' } }));
  } catch { /* A blocked store only costs the head start. */ }
}

export async function forgetEntry() {
  try { await (await caches.open(CACHE)).delete(NOTE); } catch { /* Nothing was noted. */ }
}

/** Someone who just tapped the link in Threaded wants in, so an ended session signs in again, once. */
export function addressAfterSignOut() {
  try {
    if (!fromThreaded || sessionStorage.getItem(RETRIED)) return '/';
    sessionStorage.setItem(RETRIED, '1');
    return '/auth/threaded';
  } catch { return '/'; }
}
