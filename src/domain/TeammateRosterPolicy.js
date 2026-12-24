import { pickFrom, seededRandom, shuffled } from './SeededRandom.js';

export const TEAM_RULES = Object.freeze({ maxTeammates: 3, coopTeammates: 1 });

export function rosterDay(now) {
  return new Date(now).toISOString().slice(0, 10);
}

export function rosterRefreshesAt(day) {
  return new Date(Date.parse(`${day}T00:00:00.000Z`) + 24 * 60 * 60 * 1000).toISOString();
}

export function freeRecruitOffer({ playerId, day, serial, freeRecruits, names }) {
  const random = seededRandom(`free-recruit:${playerId}:${day}:${serial}`);
  return {
    id: `${day}-free-${serial}`,
    templateId: pickFrom(freeRecruits, random).id,
    name: pickFrom(names, random),
    level: 1,
    price: 0,
    free: true,
    hired: false,
  };
}

/**
 * Four offers a day: one free level 1 recruit that is replaced each time it is
 * hired, plus one paid fighter for each job so a balanced team is always possible.
 */
export function dailyRoster({ playerId, day, heroLevel, freeRecruits, paidRecruits, names }) {
  const random = seededRandom(`roster:${playerId}:${day}`);
  const nameOrder = shuffled(names, random);
  const paid = ['frontline', 'ranged', 'support'].map((group, index) => {
    const template = pickFrom(paidRecruits.filter((candidate) => candidate.group === group), random);
    const level = Math.max(1, Math.floor(Number(heroLevel) || 1) - 1 + Math.floor(random() * 3));
    return {
      id: `${day}-${index + 1}`,
      templateId: template.id,
      name: nameOrder[index],
      level,
      price: template.price + (level - 1) * 2,
      free: false,
      hired: false,
    };
  });
  return [freeRecruitOffer({ playerId, day, serial: 0, freeRecruits, names }), ...paid];
}
