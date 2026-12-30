const mate = (templateId, name) => Object.freeze({ templateId, name });

/**
 * Who each Guild Hall rival brings to a Duel, in the order they join. They are the
 * same recruits players hire, at the rival's own level.
 */
const RIVAL_TEAMMATES = Object.freeze({
  'guild-lio': Object.freeze([mate('stable-hand', 'Pip'), mate('fence-lookout', 'Tansy'), mate('field-hand', 'Bram')]),
  'guild-mira': Object.freeze([mate('road-sellsword', 'Odell'), mate('wall-archer', 'Sorrel'), mate('rune-novice', 'Finch')]),
  'guild-rook': Object.freeze([mate('mine-breaker', 'Harrow'), mate('trail-hunter', 'Vale'), mate('wayfarer-healer', 'Isolde')]),
});

export function rivalTeammates(rivalId) {
  return RIVAL_TEAMMATES[rivalId] || Object.freeze([]);
}
