import { expect } from '@playwright/test';

/** Pushes everything so far up the chat. Four people talk, because one alone is told to slow down. */
export async function fillTheChat(playwright, baseURL, count = 32) {
  const crowd = await Promise.all(['a', 'b', 'c', 'e'].map(async (slot) => {
    const someone = await playwright.request.newContext({ baseURL });
    await someone.post('/auth/local', { form: { slot } });
    return someone;
  }));
  for (let index = 0; index < count; index += 1) {
    const said = await crowd[index % crowd.length].post('/api/stream/messages', { data: { body: `filler ${index}` } });
    expect(said.status()).toBe(201);
  }
  await Promise.all(crowd.map((someone) => someone.dispose()));
}
