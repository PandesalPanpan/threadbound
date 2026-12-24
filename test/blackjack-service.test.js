import test from 'node:test';
import assert from 'node:assert/strict';
import { BlackjackService } from '../src/application/BlackjackService.js';
import { SQLiteBankRepository } from '../src/infrastructure/SQLiteBankRepository.js';
import { SQLiteGameRepository } from '../src/infrastructure/SQLiteGameRepository.js';

function setup({ deck, roundId = 'blackjack-round-1', gold = 100, ...options } = {}) {
  const repository = new SQLiteGameRepository({ filename: ':memory:', idFactory: () => 'blackjack-player' });
  const player = repository.getOrCreatePlayer({ threadedUserId: 'blackjack-user', displayName: 'Blackjack Tester' });
  repository.addThreadDust(player.id, gold);
  const service = new BlackjackService({
    repository,
    idFactory: () => roundId,
    deckFactory: () => deck || ['10H', '9S', '7C', '7D', '5H', '10C'],
    ...options,
  });
  return { repository, player, service };
}

test('Blackjack start debits carried Gold once and replays the same idempotent response', () => {
  const { repository, player, service } = setup();
  try {
    const first = service.start(player.id, 10, { idempotencyKey: 'start-key-001' });
    assert.equal(first.replayed, false);
    assert.equal(first.carriedGold, 90);
    assert.equal(first.currency, 'Gold');
    assert.equal(first.round.status, 'active');
    assert.equal(first.round.wager, 10);
    assert.equal(first.round.dealerHiddenCardCount, 1);
    assert.equal(repository.getPlayer(player.id).threadDust, 90);

    const replay = service.start(player.id, 10, { idempotencyKey: 'start-key-001' });
    assert.equal(replay.replayed, true);
    assert.equal(replay.round.id, first.round.id);
    assert.equal(replay.carriedGold, 90);
    assert.equal(repository.getPlayer(player.id).threadDust, 90, 'replay must not debit the wager twice');

    assert.throws(
      () => service.start(player.id, 20, { idempotencyKey: 'start-key-001' }),
      (error) => error.code === 'blackjack_replay_mismatch',
    );
    assert.equal(repository.getPlayer(player.id).threadDust, 90);
  } finally {
    repository.close();
  }
});

test('Blackjack Hit settles cards and Gold atomically and cannot pay twice on replay', () => {
  const { repository, player, service } = setup({ deck: ['10H', '9S', '6C', '7D', '5H', '10C'] });
  try {
    const started = service.start(player.id, 10, { idempotencyKey: 'start-key-002' });
    assert.equal(started.carriedGold, 90);

    const resolved = service.hit(player.id, started.round.id, { idempotencyKey: 'hit-key-0001' });
    assert.equal(resolved.replayed, false);
    assert.equal(resolved.round.status, 'resolved');
    assert.equal(resolved.round.outcome, 'win');
    assert.equal(resolved.round.payoutGold, 20);
    assert.equal(resolved.carriedGold, 110);
    assert.equal(repository.getPlayer(player.id).threadDust, 110);

    const replay = service.hit(player.id, started.round.id, { idempotencyKey: 'hit-key-0001' });
    assert.equal(replay.replayed, true);
    assert.equal(replay.carriedGold, 110);
    assert.equal(repository.getPlayer(player.id).threadDust, 110, 'replay must not credit winnings twice');

    assert.throws(
      () => service.stand(player.id, started.round.id, { idempotencyKey: 'hit-key-0001' }),
      (error) => error.code === 'blackjack_replay_mismatch',
    );
  } finally {
    repository.close();
  }
});

test('Blackjack persists an active round and refuses a second concurrent wager', () => {
  const { repository, player, service } = setup();
  try {
    const started = service.start(player.id, 12, { idempotencyKey: 'start-key-003' });
    assert.equal(started.round.status, 'active');
    assert.throws(
      () => service.start(player.id, 5, { idempotencyKey: 'start-key-004' }),
      (error) => error.code === 'blackjack_round_active',
    );
    assert.equal(repository.getPlayer(player.id).threadDust, 88);

    const restored = new BlackjackService({ repository }).browse(player.id);
    assert.equal(restored.round.id, started.round.id);
    assert.equal(restored.round.status, 'active');
    assert.equal(restored.carriedGold, 88);
    assert.equal(restored.round.dealerHiddenCardCount, 1);
  } finally {
    repository.close();
  }
});

test('Blackjack wagers cannot spend banked Gold and invalid wagers never mutate balances', () => {
  const { repository, player, service } = setup({ gold: 50 });
  const bank = new SQLiteBankRepository({ database: repository.db });
  try {
    bank.deposit(player.id, 50);
    assert.deepEqual(bank.getBalance(player.id), { carriedGold: 0, bankedGold: 50 });
    assert.throws(
      () => service.start(player.id, 1, { idempotencyKey: 'start-key-005' }),
      (error) => error.code === 'insufficient_blackjack_gold',
    );
    assert.throws(
      () => service.start(player.id, 0, { idempotencyKey: 'start-key-006' }),
      (error) => error.code === 'invalid_blackjack_wager',
    );
    assert.deepEqual(bank.getBalance(player.id), { carriedGold: 0, bankedGold: 50 });
  } finally {
    repository.close();
  }
});

test('natural Blackjack settles wager and payout in the same start transaction', () => {
  const { repository, player, service } = setup({ deck: ['AH', '9S', 'KC', '7D'] });
  try {
    const result = service.start(player.id, 10, { idempotencyKey: 'start-key-007' });
    assert.equal(result.round.status, 'resolved');
    assert.equal(result.round.outcome, 'win');
    assert.equal(result.round.payoutGold, 20);
    assert.equal(result.carriedGold, 110);
    assert.equal(service.browse(player.id).round, null, 'resolved naturals must not block the next round');
  } finally {
    repository.close();
  }
});

function clock(start = '2026-12-24T12:00:00.000Z') {
  let time = Date.parse(start);
  return { now: () => new Date(time), advance: (seconds) => { time += seconds * 1000; } };
}

test('an open hand shows when it stands by itself, and each action restarts that time', () => {
  const time = clock();
  const { repository, player, service } = setup({ deck: ['2H', '9S', '3C', '7D', '4H', '5H', '10C', 'KC'], now: time.now });
  try {
    const started = service.start(player.id, 10, { idempotencyKey: 'timer-start-1' });
    assert.equal(started.round.expiresAt, '2026-12-24T12:10:00.000Z');
    time.advance(300);
    const hit = service.hit(player.id, started.round.id, { idempotencyKey: 'timer-hit-01' });
    assert.equal(hit.round.status, 'active');
    assert.equal(hit.round.expiresAt, '2026-12-24T12:15:00.000Z');
    assert.deepEqual(service.resumeItem(player.id), {
      kind: 'blackjack', id: started.round.id, title: 'Blackjack hand', detail: 'You 9 · Dealer 9+ · 10 Gold bet', expiresAt: '2026-12-24T12:15:00.000Z',
    });
    time.advance(599);
    assert.equal(service.browse(player.id).round.status, 'active');
    time.advance(1);
    assert.equal(service.browse(player.id).round, null);
    assert.equal(service.resumeItem(player.id), null);
  } finally {
    repository.close();
  }
});

test('an idle hand stands exactly once with one receipt however many requests and sweeps race', () => {
  const time = clock();
  const receipts = [];
  const published = [];
  const { repository, player, service } = setup({
    now: time.now,
    recordAutoStand: (playerId, result) => { receipts.push([playerId, result.round.outcome]); return { id: `receipt-${receipts.length}` }; },
    publishAutoStand: (_playerId, receipt) => published.push(receipt.id),
  });
  try {
    // Player 17 against dealer 16, who draws a five for 21.
    const started = service.start(player.id, 10, { idempotencyKey: 'idle-start-1' });
    assert.equal(repository.getPlayer(player.id).threadDust, 90);
    // A second service is a second server process with a list read before the first one settled.
    const other = new BlackjackService({ repository, now: time.now, recordAutoStand: () => assert.fail('settled twice') });
    time.advance(600);
    const staleList = service.blackjackRepository.listIdleRounds({ lastActionAt: new Date(time.now().getTime() - 600_000) });
    assert.equal(staleList.length, 1);
    assert.equal(service.settleIdleHands().length, 1);
    other.blackjackRepository.listIdleRounds = () => staleList;
    assert.deepEqual(other.settleIdleHands(), []);
    assert.deepEqual(service.settleIdleHands(), []);
    assert.deepEqual(receipts, [[player.id, 'loss']]);
    assert.deepEqual(published, ['receipt-1']);
    assert.equal(repository.getPlayer(player.id).threadDust, 90);

    // A late tap is refused, and a retry of the original deal still replays.
    assert.throws(() => service.hit(player.id, started.round.id, { idempotencyKey: 'idle-late-hit' }), (error) => error.code === 'blackjack_round_resolved');
    assert.equal(service.start(player.id, 10, { idempotencyKey: 'idle-start-1' }).replayed, true);
    assert.equal(repository.getPlayer(player.id).threadDust, 90);
  } finally {
    repository.close();
  }
});

test('an idle winning hand pays before the next deal checks carried Gold', () => {
  const time = clock();
  let round = 0;
  const { repository, player, service } = setup({ gold: 10, deck: ['10H', '10S', '9C', '7D', '10C'], idFactory: () => `paid-round-${++round}`, now: time.now });
  try {
    service.start(player.id, 10, { idempotencyKey: 'paid-start-1' });
    assert.equal(repository.getPlayer(player.id).threadDust, 0);
    time.advance(3600);
    const next = service.start(player.id, 20, { idempotencyKey: 'paid-start-2' });
    assert.equal(next.round.id, 'paid-round-2');
    assert.equal(next.carriedGold, 0);
  } finally {
    repository.close();
  }
});

test('a failed receipt leaves the idle hand open with its wager instead of half settling it', () => {
  const time = clock();
  let fail = true;
  const { repository, player, service } = setup({ gold: 10, deck: ['10H', '10S', '9C', '7D', '10C'], now: time.now, recordAutoStand: () => { if (fail) throw new Error('disk full'); return {}; } });
  const error = console.error;
  console.error = () => {};
  try {
    service.start(player.id, 10, { idempotencyKey: 'atomic-start-1' });
    time.advance(601);
    assert.deepEqual(service.settleIdleHands(), []);
    assert.equal(repository.getPlayer(player.id).threadDust, 0);
    fail = false;
    assert.equal(service.settleIdleHands().length, 1);
    assert.equal(repository.getPlayer(player.id).threadDust, 20);
  } finally {
    console.error = error;
    repository.close();
  }
});

test('hands saved before auto-stand existed settle from their old SQLite timestamp', () => {
  const { repository, player, service } = setup();
  try {
    const started = service.start(player.id, 10, { idempotencyKey: 'legacy-start-1' });
    repository.db.prepare("UPDATE blackjack_rounds SET updated_at = datetime('now', '-9 minutes') WHERE id = ?").run(started.round.id);
    assert.equal(service.browse(player.id).round.status, 'active');
    repository.db.prepare("UPDATE blackjack_rounds SET updated_at = datetime('now', '-11 minutes') WHERE id = ?").run(started.round.id);
    assert.equal(service.browse(player.id).round, null);
  } finally {
    repository.close();
  }
});
