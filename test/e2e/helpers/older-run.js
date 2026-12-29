/**
 * Starts one of the older room-by-room Dungeons the way an older phone still
 * can. The game itself only opens branching runs now, but a saved older run
 * must keep playing to its end.
 */
export async function startOlderRun(page, dungeonId) {
  return page.evaluate(async (id) => {
    const response = await fetch(`/api/dungeons/${id}/start-shared`, { method: 'POST', headers: { 'Idempotency-Key': `older-run-${crypto.randomUUID()}` } });
    return { ok: response.ok, body: await response.json() };
  }, dungeonId);
}
