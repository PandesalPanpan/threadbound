/** Serves the contract fixture to one page. Everything else reaches the real server. */
export async function installPlayServer(page, server, { actorId = undefined } = {}) {
  await page.route(/\/api\/(team|dungeon-runs|resume|auto-hunt)(\/|\?|$)/, async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const reply = server.handle(request.method(), url.pathname, request.postDataJSON() || {}, actorId, request.headers()['idempotency-key'] || null);
    if (!reply) return route.fallback();
    return route.fulfill({ status: reply.status, contentType: 'application/json', body: JSON.stringify(reply.body) });
  });
}

/** Signs a test player in and returns their real character. */
export async function signIn(page, slot) {
  await page.goto('/');
  await page.getByTestId(`local-login-${slot}`).click();
  const { character } = await (await page.context().request.get('/api/dashboard')).json();
  return character;
}

/** The page itself never scrolls sideways, and what is tappable is big enough to tap. */
export async function expectPhoneReady(page, expect) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
  const small = await page.locator('.play-screen button:visible, .play-nav a:visible').evaluateAll((nodes) => nodes
    .map((node) => { const { width, height } = node.getBoundingClientRect(); return { name: node.getAttribute('aria-label') || node.textContent, width, height }; })
    .filter(({ width, height }) => height < 39.5 || width < 39.5));
  expect(small).toEqual([]);
}
