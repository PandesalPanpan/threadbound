import { randomUUID } from 'node:crypto';
import { FREE_RECRUITS, PAID_RECRUITS, RECRUIT_NAMES } from '../content/TeammateCatalog.js';
import { normalizeEquipmentSlot } from '../domain/EquipmentSlotPolicy.js';
import { publicFighter } from '../domain/FighterPolicy.js';
import { placeFighters } from '../domain/TeamFormationPolicy.js';
import { TEAM_RULES, dailyRoster, freeRecruitOffer, rosterDay, rosterRefreshesAt } from '../domain/TeammateRosterPolicy.js';
import { projectTeamTraits } from '../domain/TraitPolicy.js';
import { GameCommandRunner } from './GameCommandRunner.js';
import { TeamReader } from './TeamReader.js';

function rejected(code, message) {
  const error = new Error(message);
  error.code = code;
  return error;
}

export class TeamService {
  constructor({ repository, idFactory = randomUUID, now = () => new Date(), teamReader = null, commandRunner = null }) {
    this.repository = repository;
    this.idFactory = idFactory;
    this.now = now;
    this.reader = teamReader || new TeamReader({ repository });
    this.teams = this.reader.teamRepository;
    this.locks = repository.activityLocks;
    this.commands = commandRunner || new GameCommandRunner({ repository });
  }

  view(playerId) {
    const now = this.now();
    const fighters = this.reader.team(playerId, now);
    const roster = this.#roster(playerId, now);
    return {
      fighters: fighters.map(publicFighter),
      maxTeammates: TEAM_RULES.maxTeammates,
      traits: projectTeamTraits(fighters),
      gold: this.repository.getPlayer(playerId).threadDust,
      locked: this.locks.kindFor(playerId) || (this.repository.getActiveRun(playerId) ? 'dungeon-run' : null),
      roster: {
        refreshesAt: rosterRefreshesAt(roster.day),
        offers: roster.offers.map((offer) => ({
          id: offer.id,
          price: offer.price,
          hired: offer.hired,
          fighter: publicFighter(this.reader.recruit(offer).fighter),
        })),
      },
    };
  }

  hire(playerId, { offerId }, idempotencyKey) {
    return this.#command(playerId, idempotencyKey, 'team-hire', { offerId }, 'hire', () => {
      const now = this.now();
      const roster = this.#roster(playerId, now);
      const offer = roster.offers.find((candidate) => candidate.id === offerId);
      if (!offer) throw rejected('offer_not_found', 'That recruit is no longer available. Refresh to see today’s recruits.');
      if (offer.hired) throw rejected('already_hired', `You already hired ${offer.name}.`);
      if (this.teams.list(playerId).length >= TEAM_RULES.maxTeammates) {
        throw rejected('team_full', `Your team is full. Dismiss someone to hire ${offer.name}.`);
      }
      const { threadDust: gold } = this.repository.getPlayer(playerId);
      if (gold < offer.price) throw rejected('insufficient_gold', `You need ${offer.price} Gold to hire ${offer.name}. You carry ${gold}.`);

      const { fighter, experience } = this.reader.recruit(offer);
      if (offer.price > 0) this.repository.addThreadDust(playerId, -offer.price);
      this.teams.add({
        id: this.idFactory(),
        ownerPlayerId: playerId,
        templateId: offer.templateId,
        name: offer.name,
        experience,
        hp: fighter.maxHp,
        hpUpdatedAt: now.toISOString(),
      });
      // Someone weak is always free, even right after hiring the last free recruit.
      const offers = roster.offers.map((candidate) => {
        if (candidate.id !== offer.id) return candidate;
        if (!offer.free) return { ...candidate, hired: true };
        const serial = Number(offer.id.split('-').at(-1)) + 1;
        return freeRecruitOffer({ playerId, day: roster.day, serial, freeRecruits: FREE_RECRUITS, names: RECRUIT_NAMES });
      });
      this.teams.saveRoster(playerId, { day: roster.day, offers });
      return this.#receipt(playerId, 'TeammateHired', `hired ${offer.name} · ${fighter.roleLabel} · Level ${offer.level} · ${offer.price ? `−${offer.price} Gold` : 'Free'}`, {
        teammate: { name: offer.name, level: offer.level, roleLabel: fighter.roleLabel, visualAssetId: fighter.visualAssetId },
        goldSpent: offer.price,
      });
    });
  }

  dismiss(playerId, { fighterId }, idempotencyKey) {
    return this.#command(playerId, idempotencyKey, 'team-dismiss', { fighterId }, 'team', () => {
      if (fighterId === playerId) throw rejected('hero_cannot_leave', 'Your Hero always stays on the team.');
      const teammate = this.#teammate(playerId, fighterId);
      const returned = Object.values(this.teams.loadout(teammate.id)).filter(Boolean).length;
      this.teams.remove(teammate.id);
      return this.#receipt(playerId, 'TeammateDismissed', `dismissed ${teammate.name}${returned ? ` · ${returned} equipment returned` : ''}`, {
        teammate: { name: teammate.name }, returned,
      });
    });
  }

  equip(playerId, { fighterId, itemId }, idempotencyKey) {
    return this.#command(playerId, idempotencyKey, 'team-equip', { fighterId, itemId }, 'equip', () => {
      const name = this.#settleHealth(playerId, fighterId);
      const item = this.teams.wear(playerId, fighterId, String(itemId || ''));
      if (!item) throw rejected('item_not_found', 'You do not own that item.');
      return {
        ...this.#receipt(playerId, 'TeamEquipmentChanged', fighterId === playerId ? `equipped ${item.name}` : `gave ${item.name} to ${name}`, {
          item: { id: item.id, name: item.name, slot: item.slot, visualAssetId: item.visualAssetId }, fighterName: name,
        }),
        events: fighterId === playerId ? [{ type: 'ItemEquipped', playerId, itemId: item.id, silentStream: true }] : [],
      };
    });
  }

  unequip(playerId, { fighterId, slot }, idempotencyKey) {
    return this.#command(playerId, idempotencyKey, 'team-unequip', { fighterId, slot }, 'equip', () => {
      let equipmentSlot;
      try { equipmentSlot = normalizeEquipmentSlot(slot); } catch { throw rejected('invalid_slot', 'Choose one of the five equipment slots.'); }
      const name = this.#settleHealth(playerId, fighterId);
      const loadout = fighterId === playerId ? this.reader.equipmentRepository.getLoadout(playerId) : this.teams.loadout(fighterId);
      const item = loadout[equipmentSlot];
      if (!item) throw rejected('slot_empty', `${name} has nothing in that slot.`);
      this.teams.takeOffSlot(playerId, fighterId, equipmentSlot);
      return this.#receipt(playerId, 'TeamEquipmentChanged', fighterId === playerId ? `took off ${item.name}` : `took ${item.name} from ${name}`, {
        item: { id: item.id, name: item.name, slot: item.slot, visualAssetId: item.visualAssetId }, fighterName: name,
      });
    });
  }

  formation(playerId, { placements }, idempotencyKey) {
    return this.#command(playerId, idempotencyKey, 'team-formation', { placements }, 'team', () => {
      const placed = placeFighters(this.reader.team(playerId, this.now()), placements, playerId);
      // Older party Dungeons require every Hero in a party to start on a separate tile.
      const hero = placed[0].position;
      const partner = (this.repository.getPartyForPlayer(playerId)?.members || []).find((member) => {
        const other = member.playerId === playerId ? null : this.repository.getArenaFormation(member.playerId).position;
        return other?.x === hero.x && other?.y === hero.y;
      });
      if (partner && placements[playerId]) throw rejected('invalid_formation', 'Another party member already starts on that tile.');
      for (const fighter of placed) {
        if (fighter.kind === 'hero') {
          if (placements[playerId]) this.teams.setHeroPosition(playerId, fighter.position);
        } else this.teams.setPosition(fighter.id, fighter.position);
      }
      return {};
    });
  }

  #command(playerId, idempotencyKey, action, payload, activity, operation) {
    const outcome = this.commands.run({ playerId, idempotencyKey, action, payload }, () => {
      if (this.repository.getActiveRun(playerId)) throw rejected('activity_locked', 'Finish your current Dungeon before changing your team.');
      this.locks.assertAllowed(playerId, activity);
      return operation();
    });
    return { ...outcome, view: this.view(playerId) };
  }

  #receipt(playerId, eventType, text, metadata) {
    const playerName = this.repository.getPlayer(playerId).displayName;
    return { receipt: { eventType, body: `${playerName} ${text}.`, metadata: { playerId, playerName, ...metadata } } };
  }

  #teammate(playerId, fighterId) {
    const teammate = this.teams.get(playerId, String(fighterId || ''));
    if (!teammate) throw rejected('fighter_not_found', 'That fighter is not on your team.');
    return teammate;
  }

  /** Banks recovery at the old max HP before a gear change moves it. */
  #settleHealth(playerId, fighterId) {
    const now = this.now();
    if (fighterId === playerId) return this.repository.getPlayer(playerId).displayName;
    const teammate = this.#teammate(playerId, fighterId);
    const { hp } = this.reader.teammates(playerId, now).find((fighter) => fighter.id === teammate.id);
    this.teams.setHealth(teammate.id, hp, this.reader.recoveredAt(playerId, now).get(teammate.id));
    return teammate.name;
  }

  /** Derived from the date, so viewing it needs no write; hiring saves it. */
  #roster(playerId, now) {
    const day = rosterDay(now);
    const saved = this.teams.getRoster(playerId);
    if (saved?.day === day) return saved;
    return {
      day,
      offers: dailyRoster({
        playerId, day, heroLevel: this.reader.heroLevel(playerId), freeRecruits: FREE_RECRUITS, paidRecruits: PAID_RECRUITS, names: RECRUIT_NAMES,
      }),
    };
  }
}
