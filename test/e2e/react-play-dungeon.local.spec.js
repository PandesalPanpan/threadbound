import { test, expect } from '@playwright/test';
import { createPlayServer, sampleTeam } from '../fixtures/play-contract.js';
import { expectPhoneReady, installPlayServer, signIn } from './helpers/play-mock.js';

const PHONE = { width: 390, height: 844 };

// These runs live in the test server, so the signed-in player is never changed.
async function enter(page, { team = null, ...options } = {}) {
  await page.setViewportSize(PHONE);
  const character = await signIn(page, 'd');
  const server = createPlayServer({ playerId: character.id, heroName: character.displayName, team: team && team(sampleTeam(character.id, character.displayName)), ...options });
  await installPlayServer(page, server);
  await page.goto('/game?view=dungeon');
  await page.getByTestId('dungeon-door-frayed-hollow').click();
  return { server, character };
}

async function goTo(page, node) {
  await page.getByTestId(`run-node-${node}`).click();
  await page.getByTestId('run-go').click();
}

async function fightAndSkip(page) {
  await page.getByTestId('run-fight').click();
  const battle = page.getByTestId('run-battle');
  await expect(battle.getByTestId('shared-battle-surface')).toHaveAttribute('data-replay-state', 'playing');
  await expect(page.getByTestId('run-after-fight')).toHaveCount(0);
  await battle.getByRole('button', { name: 'Skip to battle result' }).click();
  await page.getByTestId('run-after-fight').click();
}

test('a run: honest risk, fight, elite card, shop, rest, and out with the loot', async ({ page }) => {
  const { server } = await enter(page);
  await expect(page.getByTestId('run-risk')).toContainText('2 teammates die for good');
  await expect(page.getByTestId('run-risk')).toContainText('64 Gold you carry is lost');
  await expectPhoneReady(page, expect);
  await page.getByTestId('enter-dungeon').click();

  await expect(page.getByTestId('run-map')).toBeVisible();
  await expect(page.locator('.play-frame')).toHaveAttribute('data-mood', 'dread');
  await expect(page.getByTestId('run-node-a2')).toBeInViewport();
  await page.getByTestId('run-node-h1').click();
  await expect(page.getByTestId('run-choice')).toContainText('The First Needle');
  await expect(page.getByTestId('run-go')).toBeDisabled();

  await page.getByTestId('nav-town').click();
  await expect(page.getByTestId('run-notice')).toContainText('Your team is in Frayed Hollow');
  await page.getByRole('button', { name: 'Back to the Dungeon' }).click();

  await goTo(page, 'a2');
  await expect(page.getByTestId('run-prepare')).toContainText('Hollow Stalker22 HP, 7 Attack');
  await expect(page.getByTestId('run-risk')).toContainText('Orla Fen and Tomas Reed die for good');
  await page.getByTestId('run-potions').click();
  await page.getByRole('button', { name: 'Give Minor Health Potion to Tomas Reed' }).click();
  await expect(page.getByTestId('run-prepare')).toContainText('17/26');
  await page.getByTestId('formation-2-7').click();
  await page.getByTestId('formation-0-7').click();
  await expect(page.getByTestId('formation-0-7')).toHaveAttribute('aria-label', /Tomas Reed/);
  await fightAndSkip(page);
  await expect(page.getByTestId('run-aftermath')).toContainText('14 Gold');
  // Leaving or going on is decided here, so everything that decision needs is here.
  await expect(page.getByTestId('run-team')).toContainText('Tomas Reed');
  for (const line of await page.getByTestId('run-team').locator('li').allInnerTexts()) expect(line).toMatch(/\d+\/\d+/);
  await expect(page.getByTestId('run-stakes')).toContainText(/\d+\/\d+ team HP/);
  await expect(page.getByTestId('run-ahead').locator('li').first()).toBeVisible();
  await expectPhoneReady(page, expect);
  await page.getByTestId('run-deeper').click();

  await goTo(page, 'b1');
  await fightAndSkip(page);
  await page.getByTestId('run-deeper').click();
  await expect(page.getByTestId('run-card-take')).toBeDisabled();
  await page.getByTestId('run-card-last-light').click();
  await page.getByTestId('run-card-take').click();
  await expect(page.getByText('1 card in play')).toBeVisible();

  await goTo(page, 'c1');
  // The shop takes only Gold found in the run: 28 here, whatever the Hero carries.
  await expect(page.getByTestId('run-offer-item-c1')).toContainText('32 Gold short');
  await page.getByRole('button', { name: 'Buy Iron Oath for 12 Gold' }).click();
  await expect(page.getByTestId('run-offer-card-iron-oath')).toContainText('Sold');
  await page.getByTestId('run-continue').click();
  await goTo(page, 'd1');
  await page.getByTestId('run-rest-heal').click();
  await page.getByTestId('run-leave').click();
  await page.getByTestId('leave-confirm').getByRole('button', { name: 'Leave with loot' }).click();
  await expect(page.getByTestId('run-end')).toContainText('You got out');
  await expect(page.getByTestId('run-kept')).toContainText('16 Gold');
  await page.getByTestId('run-done').click();
  await expect(page.getByTestId('screen-town')).toBeVisible();
  const versions = server.state.requests.filter((request) => /dungeon-runs\/run-1\//.test(request.path));
  expect(versions.every((request) => request.key && Number.isInteger(request.body.version))).toBe(true);
});

test('a potion after the fight heals on the tap, and a refusal takes it back', async ({ page }) => {
  const { server } = await enter(page);
  await page.getByTestId('enter-dungeon').click();
  await goTo(page, 'a2');
  // The fight is simulated and its healer may mend everyone, so the wound is made as it ends.
  const handle = server.handle;
  server.handle = (method, path, ...rest) => {
    const reply = handle(method, path, ...rest);
    if (path.endsWith('/fight')) {
      const team = server.state.run.team.map((fighter, index) => index === 1 ? { ...fighter, hp: fighter.maxHp - 20 } : fighter);
      server.state.run.team = team;
      reply.body.team = team;
    }
    return reply;
  };
  await fightAndSkip(page);
  const row = page.getByTestId('run-team').locator('li').filter({ has: page.getByRole('button') }).first();
  const read = async () => Number((await row.locator('p span').innerText()).split('/')[0]);
  const before = await read();
  let refuse = true;
  let answer;
  let answered = new Promise((resolve) => { answer = resolve; });
  await page.route(/\/api\/dungeon-runs\/run-1\/potion/, async (route) => {
    await answered;
    if (refuse) return route.fulfill({ status: 409, contentType: 'application/json', body: JSON.stringify({ error: 'potion_unavailable', message: 'That potion is gone.' }) });
    return route.fallback();
  });
  await row.getByRole('button').click();
  await expect.poll(read, { timeout: 1000 }).toBeGreaterThan(before);
  answer();
  await expect.poll(read).toBe(before);
  await expect(page.getByTestId('run-error')).toBeVisible();

  refuse = false;
  answered = new Promise((resolve) => { answer = resolve; });
  await row.getByRole('button').click();
  await expect.poll(read, { timeout: 1000 }).toBeGreaterThan(before);
  const healed = await read();
  answer();
  await page.waitForResponse(/\/api\/dungeon-runs\/run-1\/potion/);
  await page.waitForTimeout(200);
  expect(await read()).toBe(healed);
});

test('losing names the dead and what is gone, only after the fight has played', async ({ page }) => {
  await enter(page, { team: (fighters) => fighters.map((fighter) => ({ ...fighter, hp: 1, attack: 1, defense: 0 })) });
  await page.getByTestId('enter-dungeon').click();
  await goTo(page, 'a2');
  await page.getByTestId('run-fight').click();
  await expect(page.getByTestId('run-battle')).toBeVisible();
  await expect(page.getByTestId('run-battle')).not.toContainText(/fallen|Defeat/);
  await page.getByRole('button', { name: 'Skip to battle result' }).click();
  await expect(page.getByTestId('run-battle').getByTestId('shared-battle-result')).toContainText('Defeat');
  await page.getByTestId('run-after-fight').click();
  await expect(page.getByTestId('run-end')).toContainText('Everyone fell');
  await expect(page.getByTestId('run-lost')).toContainText('64 Gold');
  // The server no longer calls this run active, so a reload has to ask for it by id.
  await page.reload();
  await expect(page.getByTestId('run-end')).toContainText('Everyone fell');
  await expect(page.getByTestId('run-fallen')).toContainText('Orla Fen');
  await expect(page.getByTestId('run-fallen')).toContainText('Tomas Reed');
  await expect(page.getByTestId('run-kept')).toContainText('Gold in the Bank');
  await page.getByTestId('run-done').click();
  await expect(page.getByTestId('screen-team')).toBeVisible();
});

test('a dead or hurt Hero is told why the door stays shut', async ({ page }) => {
  await enter(page, { team: (fighters) => fighters.map((fighter, index) => ({ ...fighter, hp: index ? fighter.hp : 0 })) });
  await expect(page.getByTestId('enter-blocked')).toContainText('0 HP');
  await expect(page.getByTestId('enter-dungeon')).toBeDisabled();
});

test('two players: the leader waits for the partner, who can place only their own fighters', async ({ browser }) => {
  const leaderPage = await (await browser.newContext({ viewport: PHONE })).newPage();
  const partnerPage = await (await browser.newContext({ viewport: PHONE })).newPage();
  const partner = await signIn(partnerPage, 'c');
  const { server } = await enter(leaderPage, { partner: { playerId: partner.id, name: partner.displayName } });
  await installPlayServer(partnerPage, server, { actorId: partner.id });
  await leaderPage.getByTestId('enter-dungeon').click();
  await partnerPage.goto('/game?view=dungeon');
  await expect(partnerPage.getByTestId('run-go')).toBeDisabled();
  await expect(partnerPage.getByTestId('run-choice')).toContainText('The leader picks the way');
  await goTo(leaderPage, 'a2');
  await partnerPage.reload();
  await expect(partnerPage.getByTestId('formation-3-5')).toBeDisabled();
  await expect(partnerPage.getByTestId('formation-5-5')).toBeEnabled();
  await expect(partnerPage.getByTestId('run-fight')).toHaveCount(0);
  await expect(leaderPage.getByTestId('run-fight')).toBeDisabled();
  await partnerPage.getByTestId('run-ready').click();
  await expect(partnerPage.getByTestId(`ready-${partner.id}`)).toHaveClass(/is-ready/);

  // The leader still holds the older version. Nothing on the board changed, so the tap still counts.
  await leaderPage.getByTestId('run-ready').click();
  await expect(leaderPage.getByTestId(`ready-${partner.id}`)).toHaveClass(/is-ready/);
  await expect(leaderPage.getByTestId('run-fight')).toBeEnabled();

  // Either player may end the run, and both then see how it ended. The mock sends no live updates, so reload first.
  await partnerPage.reload();
  await partnerPage.getByTestId('run-leave').click();
  await expect(partnerPage.getByTestId('leave-confirm')).toContainText('The run ends here for');
  await partnerPage.getByTestId('leave-confirm').getByRole('button', { name: 'Leave with loot' }).click();
  await expect(partnerPage.getByTestId('run-end')).toContainText('You got out');
  await leaderPage.reload();
  await expect(leaderPage.getByTestId('run-end')).toContainText('You got out');
  await leaderPage.context().close();
  await partnerPage.context().close();
});
