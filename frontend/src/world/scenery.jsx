/**
 * The places of each Area, drawn as flat ink-outlined shapes like the figures
 * that stand in them. Colours come from the Area's tokens in world.css, so one
 * drawing serves four Areas. Nothing here is loaded over the network.
 */
const Drawing = ({ width, height, children, className }) => <svg className={className} width={width} height={height} viewBox={`0 0 ${width} ${height}`} aria-hidden="true" focusable="false">{children}</svg>;

const Awning = ({ x, y, width, stripes = 5 }) => <g><rect x={x} y={y} width={width} height="26" className="w-roof" />{Array.from({ length: stripes }, (_, index) => <path key={index} className={index % 2 ? 'w-bone' : 'w-roof'} d={`M${x + (index * width) / stripes} ${y + 24}h${width / stripes}v8a${width / stripes / 2} 9 0 0 1-${width / stripes} 0z`} />)}</g>;

export const BUILDINGS = Object.freeze({
  shop: { width: 150, height: 150, draw: <><rect x="14" y="44" width="122" height="100" className="w-wall" /><rect x="28" y="76" width="94" height="40" className="w-dark" /><circle cx="48" cy="104" r="9" className="w-red" /><path className="w-green" d="M70 113c-6-14 2-22 8-24 6 4 12 12 6 24z" /><rect x="94" y="92" width="14" height="21" className="w-gold" /><rect x="8" y="112" width="134" height="14" className="w-wood" /><Awning x="6" y="38" width={138} /></> },
  smith: { width: 140, height: 150, draw: <><path className="w-roof" d="M4 60 70 14l66 46z" /><rect x="16" y="58" width="108" height="86" className="w-stone" /><path className="w-dark" d="M34 144V98a22 22 0 0 1 44 0v46z" /><path className="w-ember" d="M42 144c-2-18 10-22 12-36 12 12 18 22 14 36z" /><path className="w-iron" d="M88 112h34v9h-10v12h8v9H92v-9h8v-12H88z" /><rect x="96" y="2" width="16" height="40" className="w-stone" /></> },
  heal: { width: 140, height: 150, draw: <><path className="w-cloth" d="M70 12 134 144H6z" /><path className="w-dark" d="M70 70 92 144H48z" /><path className="w-line" d="M70 12v58" /><circle cx="70" cy="50" r="17" className="w-bone" /><path className="w-red" d="M66 39h8v7h7v8h-7v7h-8v-7h-7v-8h7z" /></> },
  bank: { width: 140, height: 150, draw: <><path className="w-stone" d="M6 58 70 20l64 38v10H6z" /><rect x="14" y="68" width="112" height="76" className="w-stone" /><path className="w-line" d="M34 68v76M106 68v76" /><circle cx="70" cy="106" r="28" className="w-iron" /><circle cx="70" cy="106" r="13" className="w-gold" /><path className="w-line" d="M70 78v12M70 122v12M42 106h12M86 106h12" /></> },
  quests: { width: 118, height: 130, draw: <><path className="w-wood" d="M14 30h10v96H14zM94 30h10v96H94z" /><rect x="6" y="28" width="106" height="66" className="w-wood" /><path className="w-roof" d="M0 30 59 6l59 24z" /><path className="w-paper" d="M18 42h24v30H18zM48 40h22v24H48zM76 44h26v34H76z" /><path className="w-thin" d="M23 50h14M23 57h14M23 64h9M53 48h12M53 55h8M81 53h16M81 61h16M81 69h10" /></> },
  travel: { width: 96, height: 140, draw: <><rect x="42" y="16" width="12" height="122" className="w-wood" /><path className="w-paper" d="M20 26h52l14 12-14 12H20z" /><path className="w-gold" d="M76 58H26L12 70l14 12h50z" /><path className="w-thin" d="M30 38h34M34 70h34" /></> },
  games: { width: 130, height: 140, draw: <><path className="w-roof" d="M65 8 126 56H4z" /><path className="w-cloth" d="M14 56h102l8 82H6z" /><path className="w-dark" d="M44 138c0-34 8-54 21-54s21 20 21 54z" /><g className="w-bone"><rect x="22" y="104" width="24" height="24" rx="4" /><rect x="84" y="108" width="24" height="24" rx="4" /></g><path className="w-dots" d="M29 111h.1M39 121h.1M91 115h.1M96 120h.1M101 125h.1" /><path className="w-gold" d="m65 26 5 10 11 1-8 8 2 11-10-6-10 6 2-11-8-8 11-1z" /></> },
  leaderboard: { width: 124, height: 140, draw: <><rect x="6" y="96" width="38" height="42" className="w-stone" /><rect x="80" y="106" width="38" height="32" className="w-stone" /><rect x="40" y="76" width="44" height="62" className="w-stone" /><path className="w-gold" d="M46 26h32v14c0 14-7 22-16 22s-16-8-16-22zM56 62h12v14H56z" /><path className="w-line" d="M46 32H34c0 14 6 18 14 18M78 32h12c0 14-6 18-14 18" /></> },
  codex: { width: 110, height: 130, draw: <><path className="w-wood" d="M44 74h22l8 54H36z" /><path className="w-paper" d="M55 32C40 20 18 22 6 28v46c12-6 34-8 49 4 15-12 37-10 49-4V28c-12-6-34-8-49 4z" /><path className="w-line" d="M55 32v46" /><path className="w-thin" d="M16 38c10-3 20-3 30 1M16 48c10-3 20-3 30 1M16 58c10-3 20-3 26 0M64 39c10-4 20-4 30-1M64 49c10-4 20-4 30-1" /></> },
  gate: { width: 170, height: 210, draw: <><path className="w-stone" d="M8 206V92C8 40 42 8 85 8s77 32 77 84v114h-34V98c0-30-18-52-43-52S42 68 42 98v108z" /><path className="w-void" d="M42 206V98c0-30 18-52 43-52s43 22 43 52v108z" /><path className="w-glow" d="M56 206c0-40 10-72 29-72s29 32 29 72z" /><path className="w-line" d="M10 128h32M8 166h34M128 128h32M128 166h34M46 44l20 22M124 44l-20 22" /></> },
});

const Tree = ({ x, y, size = 1, className = 'w-leaf' }) => <g transform={`translate(${x} ${y}) scale(${size})`}><path className="w-wood" d="M-7 0c4-20 2-34 2-46H6c0 14-1 28 3 46z" /><path className={className} d="M0-126c22 0 34 14 32 30 18 6 20 34 0 42-8 10-54 12-64 0-22-6-20-38-2-42-2-18 12-30 34-30z" /></g>;
const Pine = ({ x, y, size = 1 }) => <g transform={`translate(${x} ${y}) scale(${size})`}><path className="w-wood" d="M-6 0v-22H6V0z" /><path className="w-leaf" d="M0-122 26-78H14l22 34H20l18 26h-76l18-26h-16l22-34h-12z" /></g>;
const Snag = ({ x, y, size = 1 }) => <g transform={`translate(${x} ${y}) scale(${size})`}><path className="w-wood" d="M-9 0c5-34 2-50-3-64l-22-20 6-7 18 15-2-36h9l2 44 22-30 8 5-21 36c-2 20 0 38 6 57z" /></g>;
const Tuft = ({ x, y, size = 1 }) => <path className="w-leaf" transform={`translate(${x} ${y}) scale(${size})`} d="M-22 0c2-14-4-20-8-24 10 2 16 8 18 14 0-14 2-22 8-30 4 10 6 18 5 30 4-8 10-14 20-16-6 8-8 16-7 26z" />;

/** Props that make each Area itself. x runs along the land; y is where a thing meets the ground. */
const PROPS = Object.freeze({
  1: <><Tree x={345} y={196} size={1.1} /><Tree x={905} y={190} /><Tree x={1500} y={192} size={1.25} /><Tuft x={300} y={330} /><Tuft x={760} y={344} size={0.8} /><g className="w-flowers"><circle cx="420" cy="334" r="6" /><circle cx="446" cy="346" r="6" /><circle cx="980" cy="340" r="6" /><circle cx="1010" cy="350" r="6" /><circle cx="1290" cy="338" r="6" /></g><path className="w-rope" d="M560 78c60 34 120 34 180 0M740 78c60 34 120 34 180 0" /><g className="w-gold"><path d="M600 98h16l5 16h-26zM676 102h16l5 16h-26zM780 98h16l5 16h-26zM856 100h16l5 16h-26z" /></g></>,
  2: <><Tree x={330} y={196} size={1.15} /><Tree x={740} y={188} /><Tree x={1180} y={190} size={1.05} /><Tree x={1490} y={194} size={1.3} /><g className="w-lantern"><path d="M318 96v18M352 106v16M726 98v18M1166 98v18M1196 104v14M1470 78v20M1508 92v18" /><circle cx="318" cy="122" r="9" /><circle cx="352" cy="130" r="9" /><circle cx="726" cy="124" r="9" /><circle cx="1166" cy="124" r="9" /><circle cx="1196" cy="126" r="9" /><circle cx="1470" cy="106" r="10" /><circle cx="1508" cy="118" r="10" /></g><path className="w-stone" d="M440 340l14-20 22 4 8 18zM1010 348l10-16 24 2 10 14z" /></>,
  3: <><Pine x={330} y={196} size={1.1} /><Pine x={375} y={204} size={0.8} /><Pine x={905} y={192} /><Pine x={1480} y={196} size={1.25} /><Pine x={1535} y={206} size={0.9} /><path className="w-stone" d="M250 346l24-34 34 6 20 30zM960 350l18-26 30 4 14 22z" /><path className="w-rope" d="M600 150C590 90 620 60 640 34M1160 150c20-40 10-80 40-112" /><g className="w-kite"><path className="w-red" d="m640 8 18 24-18 30-18-30z" /><path className="w-gold" d="m1200 12 18 24-18 30-18-30z" /></g></>,
  4: <><Snag x={330} y={200} size={1.2} /><Snag x={895} y={194} /><Snag x={1495} y={198} size={1.3} /><g className="w-pool"><ellipse cx="470" cy="346" rx="70" ry="13" /><ellipse cx="1010" cy="350" rx="84" ry="13" /><ellipse cx="1360" cy="342" rx="60" ry="11" /></g><g className="w-shard"><path d="m720 200 12-54 14 50zM746 202l8-34 13 34zM1230 200l14-62 12 58zM1190 204l10-36 12 36z" /></g><Tuft x={560} y={344} /><Tuft x={1110} y={346} size={0.9} /></>,
});

const FAR = Object.freeze({
  1: 'M0 150C90 84 190 84 280 140 380 70 520 76 610 142 720 86 830 90 940 150V260H0z',
  2: 'M0 150c60-40 120-40 170 0 50-44 130-44 180 0 60-46 130-44 190 0 50-42 120-42 180 0 60-40 150-40 220 0v110H0z',
  3: 'M0 170 90 60l70 74 110-108 96 116 74-62 90 88 104-116 90 104 70-52 146 90v96H0z',
  4: 'M0 176c120-22 180 8 300-8 110-16 210 12 330-4 110-14 210 10 310-2v98H0z',
});

export function FarHills({ area }) {
  return <span className="world__far"><svg viewBox="0 0 940 260" preserveAspectRatio="none" aria-hidden="true"><path className="w-far" d={FAR[area] || FAR[1]} /></svg></span>;
}

export function Ground({ area, width, height }) {
  return <Drawing className="world__ground" width={width} height={height}>
    <path className="w-hill" d={`M-9 176C220 150 420 196 640 176s420 14 640-4 340 6 ${width - 1262} 4V${height + 9}H-9z`} />
    <path className="w-path" d={`M-9 262c260-26 520 16 820-4s560 18 ${width - 802}-2v74c-320 22-620-14-920 6S240 326-9 344z`} />
    {PROPS[area] || PROPS[1]}
  </Drawing>;
}

export function Building({ kind }) {
  const { width, height, draw } = BUILDINGS[kind];
  return <Drawing width={width} height={height}>{draw}</Drawing>;
}
