import { useState } from 'react';
import { goldValue, healthValue } from '../shell/presentation.js';
import { LookSheet, TitleSheet, useHeroStyle } from './HeroStyle.jsx';
import { usePlay } from './playContext.js';
import { SLOTS, SLOT_ICONS, SLOT_LABELS, itemStats, roleCopy } from './presentation.js';
import { Button, Figure, Gold, Icon, ItemArt, Meter, ScreenHead, StatList } from './ui.jsx';

export function ProfileScreen() {
  const { shell, navigate, back } = usePlay();
  const { dashboard } = shell;
  const character = dashboard.character;
  const health = healthValue(character);
  const stats = character.stats || {};
  const progress = character.levelProgression || {};
  const style = useHeroStyle();
  const [open, setOpen] = useState(null);
  const close = () => setOpen(null);
  const news = style.data?.titleNews.length || 0;
  const buffs = dashboard.activeFightBuffs || [];
  return <>
    <ScreenHead title={character.displayName} copy={character.title ? <><b className="hero-title">{character.title}</b> Level {character.level || 1}</> : `Level ${character.level || 1}`} onBack={() => back()}><Gold amount={goldValue(character)} /></ScreenHead>
    <div className="profile-hero"><Figure entity={character} size={190} move="idle" /><div><p><b>{health.current}/{health.max} HP</b></p><Meter value={health.current} max={health.max} /><p><b>{progress.experienceIntoLevel ?? 0}/{progress.experienceNeededForLevel ?? 0} XP</b> to level {(character.level || 1) + 1}</p><Meter value={progress.experienceIntoLevel} max={progress.experienceNeededForLevel} tone="gold" /></div></div>
    <div className="play-actions hero-choices"><Button onClick={() => setOpen('look')} testId="open-looks">Change look</Button><Button onClick={() => setOpen('titles')} testId="open-titles">Titles{news ? <em>{news} new</em> : null}</Button></div>
    <StatList stats={[['Attack', stats.attack ?? 0], ['Defense', stats.defense ?? 0], ['Speed', stats.speed ?? 0], ['Crit', `${stats.critChancePercent ?? 0}%`]]} />
    {character.combatLoadout ? <p className="play-skill"><Icon id="icon.attack-sword.v1" size={26} /><span><strong>{character.combatLoadout.role}</strong> {roleCopy(character.combatLoadout.role)}</span></p> : null}
    {character.signatureSkill ? <p className="play-skill"><Icon id="icon.mana.v1" size={26} /><span><strong>{character.signatureSkill.name}</strong> {character.signatureSkill.description}</span></p> : null}
    {buffs.length ? <section className="play-section"><header><h2>Working for you now</h2></header><ul className="play-list">{buffs.map((buff, index) => <li key={buff.id || index}><Icon id="icon.level-up.v1" size={36} /><div><strong>{buff.name}</strong><small>{buff.remainingFights ? `${buff.remainingFights} fights left` : buff.description || ''}</small></div></li>)}</ul></section> : null}
    <section className="play-section"><header><h2>Equipment</h2></header><ul className="play-list">{SLOTS.map((slot) => { const item = character.equipment?.[slot]; return <li key={slot}>{item ? <ItemArt item={item} size={48} /> : <span className="play-item-art is-empty" style={{ width: 48, height: 48 }}><Icon id={SLOT_ICONS[slot]} size={30} /></span>}<div><strong>{item?.name || `No ${SLOT_LABELS[slot].toLowerCase()}`}</strong><small>{item ? itemStats(item).map((stat) => `${stat.text} ${stat.label}`).join(', ') : ''}</small></div></li>; })}</ul></section>
    <div className="play-actions"><Button onClick={() => navigate('team')}>Team</Button><Button tone="primary" onClick={() => navigate('bag')}>Change Equipment</Button></div>
    <div className="play-actions"><Button onClick={() => navigate('news')} testId="profile-news">What’s new</Button></div>
    <LookSheet open={open === 'look'} style={style} onClose={close} />
    <TitleSheet open={open === 'titles'} style={style} onClose={close} />
  </>;
}
