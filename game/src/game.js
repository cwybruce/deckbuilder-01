// Emberbound Atlas — an original roguelike deckbuilder.
// You are the Lantern Cartographer, charting a sea of ash one island at a time.
// Every run is seeded: the map, the enemies, the card rewards and the events all
// come from one mulberry32 stream, so a seed always charts the same voyage.
// No network, no assets: art is inline SVG + CSS, sound is WebAudio oscillators.

const $ = (s, r = document) => r.querySelector(s);
const app = $('#app');
const params = new URLSearchParams(location.search);

/* ---------------- seeded RNG ---------------- */
function hashSeed(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}
function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
let rng = mulberry32(1);
const ri = (lo, hi) => lo + Math.floor(rng() * (hi - lo + 1));
const pick = arr => arr[Math.floor(rng() * arr.length)];
function shuffle(arr) {
  for (let i = arr.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [arr[i], arr[j]] = [arr[j], arr[i]]; }
  return arr;
}
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

/* ---------------- sound (WebAudio, starts on first gesture) ---------------- */
let AC = null;
function beep(freq, dur = 0.12, type = 'sine', vol = 0.05, slide = 0) {
  try {
    AC = AC || new (window.AudioContext || window.webkitAudioContext)();
    if (AC.state === 'suspended') AC.resume();
    const o = AC.createOscillator(), g = AC.createGain(), t = AC.currentTime;
    o.type = type; o.frequency.setValueAtTime(freq, t);
    if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(40, freq + slide), t + dur);
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(AC.destination); o.start(t); o.stop(t + dur);
  } catch (e) { /* sound is optional */ }
}
const sfx = {
  card: () => beep(660, 0.09, 'triangle', 0.04, 240),
  hit: () => beep(160, 0.16, 'sawtooth', 0.055, -90),
  block: () => beep(320, 0.12, 'square', 0.03, -60),
  hurt: () => beep(110, 0.22, 'sawtooth', 0.06, -50),
  gold: () => { beep(1180, 0.09, 'sine', 0.04); setTimeout(() => beep(1560, 0.13, 'sine', 0.04), 70); },
  heal: () => beep(520, 0.25, 'sine', 0.045, 320),
  win: () => [523, 659, 784, 1046].forEach((f, i) => setTimeout(() => beep(f, 0.3, 'triangle', 0.05), i * 130)),
  lose: () => [392, 330, 262, 196].forEach((f, i) => setTimeout(() => beep(f, 0.34, 'triangle', 0.05), i * 170)),
  turn: () => beep(440, 0.1, 'triangle', 0.035),
};

/* ---------------- cards ----------------
   fx fields: dmg, hits, block, draw, energy, heal, str (strength), vuln, weak,
   aoe, exhaust, retainBlock, thorns, gold, selfDmg, discardDraw, vulnerableSelf.
   `up` overrides fields when the card is upgraded (+).                        */
const CARDS = {
  // starter deck
  spark:      { name: 'Lantern Spark', cost: 1, type: 'attack', rarity: 'starter', icon: '🔥', hue: 24,  dmg: 6,  up: { dmg: 9 }, text: c => `Deal <b>${c.dmg}</b> damage.` },
  brace:      { name: 'Brace the Mast', cost: 1, type: 'skill', rarity: 'starter', icon: '🛡️', hue: 205, block: 5, up: { block: 8 }, text: c => `Gain <b>${c.block}</b> Block.` },
  // common attacks
  flare:      { name: 'Signal Flare', cost: 0, type: 'attack', rarity: 'common', icon: '✨', hue: 42, dmg: 4, up: { dmg: 6 }, text: c => `Deal <b>${c.dmg}</b> damage.` },
  harpoon:    { name: 'Brass Harpoon', cost: 1, type: 'attack', rarity: 'common', icon: '🔱', hue: 190, dmg: 8, vuln: 1, up: { dmg: 11 }, text: c => `Deal <b>${c.dmg}</b> damage. Apply <b>1</b> Exposed.` },
  twin:       { name: 'Twin Currents', cost: 1, type: 'attack', rarity: 'common', icon: '🌊', hue: 200, dmg: 4, hits: 2, up: { dmg: 5 }, text: c => `Deal <b>${c.dmg}</b> damage <b>twice</b>.` },
  cinder:     { name: 'Cinder Toss', cost: 1, type: 'attack', rarity: 'common', icon: '🌋', hue: 14, dmg: 7, weak: 1, up: { dmg: 10 }, text: c => `Deal <b>${c.dmg}</b> damage. Apply <b>1</b> Doused.` },
  ram:        { name: 'Hull Ram', cost: 2, type: 'attack', rarity: 'common', icon: '⛵', hue: 32, dmg: 14, up: { dmg: 18 }, text: c => `Deal <b>${c.dmg}</b> damage.` },
  // common skills
  chart:      { name: 'Chart the Shoals', cost: 1, type: 'skill', rarity: 'common', icon: '🗺️', hue: 96, block: 4, draw: 1, up: { block: 7 }, text: c => `Gain <b>${c.block}</b> Block. Draw <b>1</b> card.` },
  gust:       { name: 'Tailwind Gust', cost: 0, type: 'skill', rarity: 'common', icon: '💨', hue: 170, draw: 2, exhaust: 1, up: { draw: 3 }, text: c => `Draw <b>${c.draw}</b> cards. Exhaust.` },
  oilskin:    { name: 'Oilskin Coat', cost: 1, type: 'skill', rarity: 'common', icon: '🧥', hue: 150, block: 8, up: { block: 11 }, text: c => `Gain <b>${c.block}</b> Block.` },
  ration:     { name: 'Salt Rations', cost: 1, type: 'skill', rarity: 'common', icon: '🍞', hue: 46, heal: 4, exhaust: 1, up: { heal: 7 }, text: c => `Heal <b>${c.heal}</b> HP. Exhaust.` },
  lookout:    { name: "Lookout's Call", cost: 1, type: 'skill', rarity: 'common', icon: '🔭', hue: 210, weak: 2, up: { weak: 3 }, text: c => `Apply <b>${c.weak}</b> Doused to ALL enemies.` , aoe: 1},
  // uncommon
  broadside:  { name: 'Broadside', cost: 2, type: 'attack', rarity: 'uncommon', icon: '💥', hue: 8, dmg: 9, aoe: 1, up: { dmg: 12 }, text: c => `Deal <b>${c.dmg}</b> damage to ALL enemies.` },
  anchor:     { name: 'Drop Anchor', cost: 2, type: 'attack', rarity: 'uncommon', icon: '⚓', hue: 220, dmg: 10, block: 8, up: { dmg: 13, block: 11 }, text: c => `Deal <b>${c.dmg}</b> damage. Gain <b>${c.block}</b> Block.` },
  stoke:      { name: 'Stoke the Furnace', cost: 1, type: 'power', rarity: 'uncommon', icon: '♨️', hue: 20, str: 2, up: { str: 3 }, text: c => `Gain <b>${c.str}</b> Stoke (attacks deal +${c.str}).` },
  barnacle:   { name: 'Barnacle Hull', cost: 1, type: 'power', rarity: 'uncommon', icon: '🐚', hue: 160, thorns: 3, up: { thorns: 5 }, text: c => `Whenever attacked, deal <b>${c.thorns}</b> back.` },
  secondwind: { name: 'Second Wind', cost: 1, type: 'skill', rarity: 'uncommon', icon: '🌬️', hue: 185, energy: 1, draw: 1, exhaust: 1, up: { draw: 2 }, text: c => `Gain <b>1</b> Energy. Draw <b>${c.draw}</b>. Exhaust.` },
  dredge:     { name: 'Dredge the Deep', cost: 1, type: 'skill', rarity: 'uncommon', icon: '🪝', hue: 250, discardDraw: 3, up: { discardDraw: 4 }, text: c => `Discard your hand. Draw <b>${c.discardDraw}</b> cards.` },
  flaregun:   { name: 'Flare Barrage', cost: 2, type: 'attack', rarity: 'uncommon', icon: '🎆', hue: 330, dmg: 3, hits: 4, up: { dmg: 4 }, text: c => `Deal <b>${c.dmg}</b> damage <b>4 times</b>.` },
  lighthouse: { name: 'Pocket Lighthouse', cost: 2, type: 'skill', rarity: 'uncommon', icon: '🗼', hue: 52, block: 14, draw: 1, up: { block: 18 }, text: c => `Gain <b>${c.block}</b> Block. Draw <b>1</b>.` },
  salvage:    { name: 'Salvage Rights', cost: 0, type: 'skill', rarity: 'uncommon', icon: '🪙', hue: 44, gold: 18, exhaust: 1, up: { gold: 30 }, text: c => `Gain <b>${c.gold}</b> gold. Exhaust.` },
  // rare
  maelstrom:  { name: 'Maelstrom', cost: 3, type: 'attack', rarity: 'rare', icon: '🌀', hue: 195, dmg: 16, aoe: 1, weak: 1, up: { dmg: 20 }, text: c => `Deal <b>${c.dmg}</b> to ALL enemies. Apply <b>1</b> Doused to ALL.` },
  phoenix:    { name: 'Phoenix Figurehead', cost: 2, type: 'power', rarity: 'rare', icon: '🦅', hue: 28, str: 2, heal: 6, up: { str: 3, heal: 9 }, text: c => `Heal <b>${c.heal}</b>. Gain <b>${c.str}</b> Stoke.` },
  glasssea:   { name: 'Sea of Glass', cost: 2, type: 'skill', rarity: 'rare', icon: '💎', hue: 175, block: 12, retainBlock: 1, up: { block: 16 }, text: c => `Gain <b>${c.block}</b> Block. Block does not fade next turn.` },
  lastchart:  { name: 'The Last Chart', cost: 0, type: 'skill', rarity: 'rare', icon: '📜', hue: 36, draw: 3, energy: 1, exhaust: 1, up: { draw: 4 }, text: c => `Draw <b>${c.draw}</b>. Gain <b>1</b> Energy. Exhaust.` },
  kraken:     { name: 'Wake the Kraken', cost: 3, type: 'attack', rarity: 'rare', icon: '🐙', hue: 280, dmg: 24, vuln: 2, up: { dmg: 30 }, text: c => `Deal <b>${c.dmg}</b> damage. Apply <b>2</b> Exposed.` },
  // curse (from events)
  soggy:      { name: 'Soggy Chart', cost: 1, type: 'curse', rarity: 'curse', icon: '💧', hue: 230, exhaust: 1, text: () => `Unplayable weight. Exhausts if drawn… it just sits there. (Exhaust when played for 1.)` },
};
const POOL = Object.keys(CARDS).filter(k => ['common', 'uncommon', 'rare'].includes(CARDS[k].rarity));
function cardDef(inst) {
  const base = CARDS[inst.id];
  return inst.up ? { ...base, ...base.up } : base;
}
function rollRewardCards(n = 3, rareBoost = 0) {
  const out = [];
  while (out.length < n) {
    const r = rng();
    const rar = r < 0.06 + rareBoost ? 'rare' : r < 0.38 + rareBoost ? 'uncommon' : 'common';
    const id = pick(POOL.filter(k => CARDS[k].rarity === rar));
    if (!out.includes(id)) out.push(id);
  }
  return out;
}

/* ---------------- relics ---------------- */
const RELICS = {
  compass: { name: 'Brass Compass', icon: '🧭', text: 'Start each combat with 6 Block.' },
  kettle:  { name: 'Ember Kettle', icon: '🫖', text: 'Heal 3 HP after each combat.' },
  lens:    { name: 'Storm Lens', icon: '🔍', text: 'Draw 1 extra card on turn 1.' },
  purse:   { name: 'Smuggler’s Purse', icon: '👛', text: '+40% gold from combat.' },
  bell:    { name: 'Harbour Bell', icon: '🔔', text: 'Gain 1 Energy on turn 1.' },
  figure:  { name: 'Cedar Figurehead', icon: '🪵', text: '+8 Max HP (heal 8 now).' },
  sextant: { name: 'Star Sextant', icon: '✴️', text: 'Cards cost 1 less on turn 1 (min 0).' },
  anchor2: { name: 'Lucky Anchor', icon: '⚓', text: 'Start each combat with 1 Stoke.' },
};

/* ---------------- enemies ----------------
   moves: {kind:'atk'|'def'|'buff'|'debuff'|'atkdef', dmg, hits, block, str, weak, vuln, label}
   Each enemy cycles a weighted pattern; intent is always shown honestly.      */
const ENEMIES = {
  ashimp:   { name: 'Ash Imp', hp: [26, 32], hue: 18, shape: 'imp', moves: [
    { kind: 'atk', dmg: 6, label: 'Poke' }, { kind: 'atk', dmg: 4, hits: 2, label: 'Double Poke' }, { kind: 'def', block: 7, label: 'Hide in Ash' }] },
  gull:     { name: 'Cinder Gull', hp: [22, 28], hue: 210, shape: 'gull', moves: [
    { kind: 'atk', dmg: 5, label: 'Swoop' }, { kind: 'debuff', weak: 1, label: 'Screech' }, { kind: 'atk', dmg: 8, label: 'Dive' }] },
  crab:     { name: 'Kiln Crab', hp: [38, 46], hue: 6, shape: 'crab', moves: [
    { kind: 'def', block: 10, label: 'Shell Up' }, { kind: 'atk', dmg: 9, label: 'Snap' }, { kind: 'atk', dmg: 7, label: 'Pinch' }] },
  wraith:   { name: 'Fog Wraith', hp: [30, 38], hue: 265, shape: 'wraith', moves: [
    { kind: 'debuff', vuln: 1, label: 'Chill' }, { kind: 'atk', dmg: 10, label: 'Cold Grasp' }, { kind: 'atk', dmg: 6, hits: 2, label: 'Twin Wisps' }] },
  smuggler: { name: 'Ash Smuggler', hp: [40, 48], hue: 130, shape: 'rogue', moves: [
    { kind: 'atk', dmg: 8, label: 'Shiv' }, { kind: 'buff', str: 2, label: 'Stoke Up' }, { kind: 'atk', dmg: 6, hits: 2, label: 'Flurry' }] },
  golem:    { name: 'Basalt Golem', hp: [58, 68], hue: 30, shape: 'golem', elite: 1, moves: [
    { kind: 'atk', dmg: 13, label: 'Slam' }, { kind: 'def', block: 14, label: 'Petrify' }, { kind: 'atk', dmg: 8, hits: 2, label: 'Double Slam' }] },
  siren:    { name: 'Ember Siren', hp: [48, 56], hue: 330, shape: 'siren', elite: 1, moves: [
    { kind: 'debuff', weak: 2, label: 'Lullaby' }, { kind: 'atk', dmg: 11, label: 'Searing Note' }, { kind: 'buff', str: 2, label: 'Crescendo' }, { kind: 'atk', dmg: 7, hits: 2, label: 'Harmony' }] },
  admiral:  { name: 'The Drowned Admiral', hp: [118, 118], hue: 190, shape: 'admiral', boss: 1, moves: [
    { kind: 'atk', dmg: 12, label: 'Broadside Order' }, { kind: 'debuff', vuln: 1, weak: 1, label: 'Black Flag' },
    { kind: 'atk', dmg: 7, hits: 3, label: 'Chain Shot' }, { kind: 'def', block: 16, label: 'Raise the Wreck' },
    { kind: 'buff', str: 2, label: 'Full Sail' }, { kind: 'atk', dmg: 17, label: 'Keelhaul' }] },
};
const NORMAL_POOL = ['ashimp', 'gull', 'crab', 'wraith', 'smuggler'];
const ELITE_POOL = ['golem', 'siren'];

/* ---------------- events ---------------- */
const EVENTS = [
  { id: 'shrine', icon: '⛩️', title: 'Shrine of the First Lantern',
    body: 'A stone lantern burns with no oil and no keeper. A bowl waits for an offering — or a thief.',
    choices: [
      { label: 'Offer 40 gold', sub: 'Heal 14 HP', need: g => g.gold >= 40, run: g => { g.gold -= 40; heal(g, 14); return 'The flame bows to you. Warmth knits your wounds.'; } },
      { label: 'Steal the flame', sub: 'Gain a random rare card, take 8 damage', run: g => { hurt(g, 8); const c = pick(POOL.filter(k => CARDS[k].rarity === 'rare')); g.deck.push({ id: c }); return `You pocket the flame. It bites. Gained ${CARDS[c].name}.`; } },
      { label: 'Leave it be', sub: 'Nothing happens', run: () => 'Some lights are not yours to carry.' },
    ] },
  { id: 'wreck', icon: '🚢', title: 'A Wreck on the Shoals',
    body: 'A chart-ship, split like a book. Its hold glitters; its charts are waterlogged and heavy.',
    choices: [
      { label: 'Plunder the hold', sub: 'Gain 70 gold and a Soggy Chart (curse)', run: g => { g.gold += 70; g.deck.push({ id: 'soggy' }); return 'Gold! And a chart that will not dry, ever.'; } },
      { label: 'Salvage carefully', sub: 'Gain 35 gold', run: g => { g.gold += 35; return 'Slow work, clean hands, decent pay.'; } },
      { label: 'Search the cabin', sub: 'Add a random uncommon card', run: g => { const c = pick(POOL.filter(k => CARDS[k].rarity === 'uncommon')); g.deck.push({ id: c }); return `A dry page survives: ${CARDS[c].name}.`; } },
    ] },
  { id: 'cartographer', icon: '🧓', title: 'The Retired Cartographer',
    body: '“Your atlas is too fat, child. Let me tear out the page that slows you — or sharpen one, for a price.”',
    choices: [
      { label: 'Tear out a page', sub: 'Remove a card from your deck (you choose)', run: g => { g.pendingRemove = 1; return 'She waits, fingers on the binding…'; } },
      { label: 'Sharpen a page — 50 gold', sub: 'Upgrade a random card', need: g => g.gold >= 50, run: g => { g.gold -= 50; const c = pick(g.deck.filter(x => !x.up && CARDS[x.id].up)); if (c) { c.up = 1; return `Upgraded ${CARDS[c.id].name}.`; } return 'Nothing left to sharpen.'; } },
      { label: 'Share a meal', sub: 'Heal 8 HP', run: g => { heal(g, 8); return 'Salt fish and older stories.'; } },
    ] },
  { id: 'tidepool', icon: '🌊', title: 'A Tidepool of Stars',
    body: 'The pool reflects a sky that is not above you. Drinking deep might show you the way — or drown the map.',
    choices: [
      { label: 'Drink deep', sub: 'Gain a relic, lose 6 Max HP', run: g => { g.maxHp -= 6; g.hp = Math.min(g.hp, g.maxHp); const r = gainRelic(g); return r ? `The stars rearrange. Gained ${RELICS[r].name}.` : 'The stars are silent.'; } },
      { label: 'Wash your wounds', sub: 'Heal 10 HP', run: g => { heal(g, 10); return 'The water is cold and kind.'; } },
      { label: 'Bottle some starlight', sub: 'Gain 45 gold', run: g => { g.gold += 45; return 'Collectors pay absurdly for this.'; } },
    ] },
];

/* ---------------- run state ---------------- */
let G = null;          // run state
let screen = 'title';  // title | map | combat | reward | rest | shop | event | end
let combat = null;
let selectedCard = -1; // hand index awaiting a target
let busy = false;      // animation lock
let logLines = [];

function heal(g, n) { g.hp = Math.min(g.maxHp, g.hp + n); }
function hurt(g, n) { g.hp -= n; }
function gainRelic(g) {
  const left = Object.keys(RELICS).filter(r => !g.relics.includes(r));
  if (!left.length) return null;
  const r = pick(left); g.relics.push(r);
  if (r === 'figure') { g.maxHp += 8; heal(g, 8); }
  return r;
}

function newRun(seedStr) {
  rng = mulberry32(hashSeed(seedStr));
  G = {
    seed: seedStr, hp: 72, maxHp: 72, gold: 60, floor: 0,
    deck: [
      ...Array.from({ length: 5 }, () => ({ id: 'spark' })),
      ...Array.from({ length: 4 }, () => ({ id: 'brace' })),
      { id: 'chart' },
    ],
    relics: [], map: genMap(), at: -1, visited: new Set(),
    stats: { combats: 0, elites: 0, cardsPlayed: 0, dmgDealt: 0, goldEarned: 0, turns: 0 },
    pendingRemove: 0, won: false,
  };
  screen = 'map'; combat = null; selectedCard = -1;
  render();
}

/* Map: 8 floors. Floor 0 = entry cove, floors 1..6 branch (2-3 nodes each,
   each linked to 1-2 nodes on the next floor), floor 7 = the Admiral.      */
function genMap() {
  const floors = [];
  const kindsFor = f => {
    if (f === 0) return ['combat'];
    if (f === 6) return ['rest', 'rest'];
    const bag = ['combat', 'combat', 'combat', 'event', 'shop', 'rest'];
    if (f >= 2) bag.push('elite');
    if (f >= 3) bag.push('elite', 'treasure');
    return Array.from({ length: ri(2, 3) }, () => pick(bag));
  };
  let id = 0;
  for (let f = 0; f <= 7; f++) {
    const kinds = f === 7 ? ['boss'] : kindsFor(f);
    // guarantee at least one plain combat on early floors so runs can start
    if ((f === 1 || f === 2) && !kinds.includes('combat')) kinds[0] = 'combat';
    floors.push(kinds.map((kind, i) => ({
      id: id++, floor: f, kind, next: [],
      x: kinds.length === 1 ? 50 : 16 + (68 * i) / (kinds.length - 1) + ri(-4, 4),
      y: 90 - f * 11.4,
    })));
  }
  for (let f = 0; f < 7; f++) {
    const cur = floors[f], nxt = floors[f + 1];
    for (const n of cur) {
      const sorted = [...nxt].sort((a, b) => Math.abs(a.x - n.x) - Math.abs(b.x - n.x));
      n.next.push(sorted[0].id);
      if (nxt.length > 1 && rng() < 0.55) n.next.push(sorted[1].id);
    }
    // every next-floor node must be reachable from somewhere
    for (const m of nxt) {
      if (!cur.some(n => n.next.includes(m.id))) {
        const near = [...cur].sort((a, b) => Math.abs(a.x - m.x) - Math.abs(b.x - m.x))[0];
        near.next.push(m.id);
      }
    }
    for (const n of cur) n.next = [...new Set(n.next)];
  }
  return floors.flat();
}
const nodeById = id => G.map.find(n => n.id === id);
function openNodes() {
  if (G.at === -1) return G.map.filter(n => n.floor === 0).map(n => n.id);
  return nodeById(G.at).next;
}

/* ---------------- creature art (inline SVG, original shapes) ---------------- */
function creatureSVG(shape, hue, boss) {
  const c = `hsl(${hue} 62% 52%)`, d = `hsl(${hue} 58% 34%)`, l = `hsl(${hue} 85% 72%)`, eye = '#fff6e0';
  const bodies = {
    imp: `<path d="M100 30 L78 8 L86 38 Z" fill="${d}"/><path d="M100 30 L122 8 L114 38 Z" fill="${d}"/>
      <ellipse cx="100" cy="105" rx="52" ry="66" fill="${c}"/><ellipse cx="100" cy="128" rx="32" ry="40" fill="${l}" opacity=".55"/>
      <circle cx="80" cy="84" r="9" fill="${eye}"/><circle cx="120" cy="84" r="9" fill="${eye}"/>
      <circle cx="80" cy="86" r="4" fill="#221106"/><circle cx="120" cy="86" r="4" fill="#221106"/>
      <path d="M78 122 Q100 140 122 122 L114 132 L100 124 L86 132 Z" fill="#fff"/>
      <path d="M48 110 Q18 128 30 158" stroke="${d}" stroke-width="15" fill="none" stroke-linecap="round"/>
      <path d="M152 110 Q182 128 170 158" stroke="${d}" stroke-width="15" fill="none" stroke-linecap="round"/>
      <path d="M100 38 Q92 14 108 4 Q104 24 116 32 Q102 30 100 38" fill="#ffb35c"/>`,
    gull: `<ellipse cx="100" cy="118" rx="46" ry="50" fill="${c}"/><ellipse cx="100" cy="136" rx="28" ry="34" fill="${l}"/>
      <path d="M58 96 Q6 60 14 24 Q52 44 70 78 Z" fill="${d}"/><path d="M142 96 Q194 60 186 24 Q148 44 130 78 Z" fill="${d}"/>
      <circle cx="100" cy="66" r="30" fill="${c}"/><path d="M100 72 L136 82 L100 92 Z" fill="#f0b64a"/>
      <circle cx="88" cy="60" r="6" fill="${eye}"/><circle cx="90" cy="61" r="3" fill="#221106"/>
      <path d="M84 168 L80 190 M116 168 L120 190" stroke="#f0b64a" stroke-width="6" stroke-linecap="round"/>
      <path d="M72 40 Q100 22 128 40" stroke="#ff7a33" stroke-width="7" fill="none" stroke-linecap="round"/>`,
    crab: `<ellipse cx="100" cy="124" rx="62" ry="44" fill="${c}"/><path d="M44 108 Q100 66 156 108 Q100 92 44 108" fill="${d}"/>
      <circle cx="78" cy="76" r="10" fill="${eye}"/><circle cx="122" cy="76" r="10" fill="${eye}"/>
      <circle cx="78" cy="78" r="4.5" fill="#221106"/><circle cx="122" cy="78" r="4.5" fill="#221106"/>
      <path d="M78 88 L74 104 M122 88 L126 104" stroke="${d}" stroke-width="7"/>
      <circle cx="30" cy="96" r="26" fill="${d}"/><circle cx="170" cy="96" r="26" fill="${d}"/>
      <path d="M14 82 L38 96 L14 110 Z" fill="${l}"/><path d="M186 82 L162 96 L186 110 Z" fill="${l}"/>
      <path d="M48 158 L26 186 M76 166 L64 192 M124 166 L136 192 M152 158 L174 186" stroke="${d}" stroke-width="10" stroke-linecap="round"/>
      <circle cx="100" cy="122" r="13" fill="#ffb35c" opacity=".85"/>`,
    wraith: `<path d="M100 16 Q152 30 150 96 Q149 150 132 184 L116 158 L100 188 L84 158 L68 184 Q51 150 50 96 Q48 30 100 16" fill="${c}" opacity=".92"/>
      <ellipse cx="100" cy="80" rx="34" ry="40" fill="${d}" opacity=".7"/>
      <circle cx="84" cy="74" r="8" fill="#bff3ff"/><circle cx="116" cy="74" r="8" fill="#bff3ff"/>
      <ellipse cx="100" cy="106" rx="10" ry="16" fill="#160d2a"/>
      <path d="M52 110 Q16 124 22 152 M148 110 Q184 124 178 152" stroke="${c}" stroke-width="14" fill="none" stroke-linecap="round" opacity=".8"/>`,
    rogue: `<path d="M62 190 L72 96 Q100 78 128 96 L138 190 Z" fill="${d}"/>
      <circle cx="100" cy="62" r="30" fill="#e8c39a"/><path d="M66 58 Q100 14 134 58 L128 34 Q100 22 72 34 Z" fill="${c}"/>
      <rect x="70" y="66" width="60" height="15" rx="7" fill="#221106"/>
      <circle cx="86" cy="73" r="4" fill="${eye}"/><circle cx="114" cy="73" r="4" fill="${eye}"/>
      <path d="M128 116 L172 88 L178 98 L136 132 Z" fill="#cfd8dc"/><rect x="120" y="118" width="16" height="9" rx="3" fill="#7a4d18" transform="rotate(-38 128 122)"/>
      <circle cx="100" cy="132" r="11" fill="#f0b64a"/><path d="M78 190 L84 150 M122 190 L116 150" stroke="#221106" stroke-width="9"/>`,
    golem: `<rect x="52" y="66" width="96" height="104" rx="18" fill="${c}"/>
      <path d="M52 96 L96 82 L118 108 L148 92 L148 170 L52 170 Z" fill="${d}" opacity=".65"/>
      <rect x="72" y="26" width="56" height="48" rx="12" fill="${d}"/>
      <circle cx="88" cy="50" r="6" fill="#ffb35c"/><circle cx="112" cy="50" r="6" fill="#ffb35c"/>
      <rect x="86" y="64" width="28" height="6" rx="3" fill="#221106"/>
      <rect x="12" y="78" width="34" height="88" rx="15" fill="${d}"/><rect x="154" y="78" width="34" height="88" rx="15" fill="${d}"/>
      <circle cx="100" cy="124" r="17" fill="#ff7a33"/><circle cx="100" cy="124" r="9" fill="#ffd76a"/>
      <path d="M66 170 L62 194 M134 170 L138 194" stroke="${d}" stroke-width="17" stroke-linecap="round"/>`,
    siren: `<path d="M100 96 Q72 140 84 172 Q100 196 128 184 Q104 150 118 110 Z" fill="${c}"/>
      <path d="M84 172 Q52 186 40 160 Q70 156 88 158 Z" fill="${d}"/><path d="M128 184 Q158 190 166 162 Q136 162 120 168 Z" fill="${d}"/>
      <path d="M76 100 Q100 84 124 100 L120 132 Q100 142 80 132 Z" fill="#e8c39a"/>
      <circle cx="100" cy="62" r="27" fill="#e8c39a"/>
      <path d="M72 62 Q66 10 100 8 Q134 10 128 62 Q138 108 124 128 Q126 76 112 44 Q100 60 88 44 Q74 76 76 128 Q62 108 72 62" fill="${d}"/>
      <circle cx="90" cy="60" r="4" fill="#221106"/><circle cx="110" cy="60" r="4" fill="#221106"/>
      <ellipse cx="100" cy="76" rx="6" ry="8" fill="#7a1f3d"/>
      <path d="M78 108 Q44 118 36 92 M122 108 Q156 118 164 92" stroke="#e8c39a" stroke-width="12" fill="none" stroke-linecap="round"/>
      <circle cx="36" cy="88" r="9" fill="#ffb35c"/><circle cx="164" cy="88" r="9" fill="#ffb35c"/>`,
    admiral: `<path d="M56 196 L66 104 Q100 86 134 104 L144 196 Z" fill="${d}"/>
      <path d="M66 104 L100 150 L134 104 L126 196 L74 196 Z" fill="${c}" opacity=".8"/>
      <circle cx="100" cy="66" r="29" fill="#cfe3d8"/>
      <path d="M58 52 Q100 18 142 52 L148 38 Q100 2 52 38 Z" fill="#16303a"/>
      <circle cx="100" cy="30" r="9" fill="#f0b64a"/>
      <circle cx="88" cy="64" r="5.5" fill="#7ff3ff"/><circle cx="112" cy="64" r="5.5" fill="#7ff3ff"/>
      <path d="M82 88 Q100 98 118 88 L112 108 Q100 100 88 108 Z" fill="#9fb8ac"/>
      <path d="M134 118 L184 74 L192 84 L146 134 Z" fill="#cfd8dc"/><rect x="128" y="120" width="17" height="9" rx="3" fill="#f0b64a" transform="rotate(-42 136 124)"/>
      <circle cx="100" cy="140" r="12" fill="#f0b64a"/><path d="M100 132 L104 140 L100 148 L96 140 Z" fill="#7a2e00"/>
      <path d="M40 150 Q20 176 34 196 M160 150 Q180 176 166 196" stroke="#4fd8c4" stroke-width="6" fill="none" opacity=".6" stroke-linecap="round"/>`,
    hero: `<path d="M64 196 L74 108 Q100 92 126 108 L136 196 Z" fill="#7a3d12"/>
      <path d="M74 108 L100 146 L126 108 L120 196 L80 196 Z" fill="#a85a1e"/>
      <circle cx="100" cy="70" r="28" fill="#e8c39a"/>
      <path d="M70 66 Q72 30 100 28 Q128 30 130 66 Q118 44 100 46 Q82 44 70 66" fill="#3a2410"/>
      <path d="M64 44 Q100 22 136 44 L130 30 Q100 14 70 30 Z" fill="#5a3410"/>
      <circle cx="89" cy="70" r="4" fill="#221106"/><circle cx="111" cy="70" r="4" fill="#221106"/>
      <path d="M90 86 Q100 92 110 86" stroke="#7a4d18" stroke-width="3.5" fill="none" stroke-linecap="round"/>
      <path d="M126 118 Q156 104 160 76" stroke="#7a3d12" stroke-width="15" fill="none" stroke-linecap="round"/>
      <g><rect x="146" y="34" width="30" height="42" rx="7" fill="#2a1a08" stroke="#f0b64a" stroke-width="3"/>
      <circle cx="161" cy="55" r="11" fill="#ffd76a"/><circle cx="161" cy="55" r="5" fill="#fff6e0"/>
      <path d="M152 34 Q161 20 170 34" stroke="#f0b64a" stroke-width="4" fill="none"/></g>
      <path d="M74 122 Q48 138 52 164" stroke="#7a3d12" stroke-width="15" fill="none" stroke-linecap="round"/>
      <rect x="34" y="150" width="34" height="26" rx="4" fill="#f6ead0" stroke="#8a6a34" stroke-width="2.5" transform="rotate(-12 51 163)"/>
      <path d="M40 160 Q51 152 62 162" stroke="#b35c17" stroke-width="2.5" fill="none" transform="rotate(-12 51 163)"/>`,
  };
  return `<svg viewBox="0 0 200 200" ${boss ? 'style="transform:scale(1.1)"' : ''}>${bodies[shape] || bodies.imp}</svg>`;
}

/* ---------------- shared chrome ---------------- */
function topbarHTML() {
  if (!G) return '';
  const hpPct = Math.max(0, Math.round((G.hp / G.maxHp) * 100));
  return `<div id="topbar">
    <div class="brand">🏮 EMBER<b>BOUND</b> ATLAS</div>
    <div class="stat hpwrap"><span class="ic">❤️</span><div class="hpbar" style="flex:1"><i style="width:${hpPct}%"></i><span>${G.hp} / ${G.maxHp}</span></div></div>
    <div class="stat"><span class="ic">🪙</span> ${G.gold}</div>
    <div class="stat"><span class="ic">🗺️</span> Floor ${Math.min(G.floor + 1, 8)} / 8</div>
    <div class="relics">${G.relics.map(r => `<div class="relic" title="${esc(RELICS[r].name)} — ${esc(RELICS[r].text)}">${RELICS[r].icon}</div>`).join('')}</div>
    <div class="sp"></div>
    <div class="stat" style="color:var(--faint);font-size:13px">seed ${esc(G.seed)}</div>
    <button class="topbtn" id="deckbtn">🂠 Deck (${G.deck.length})</button>
    <button class="topbtn" id="quitbtn">Abandon run</button>
  </div>`;
}
function bindTopbar() {
  const d = $('#deckbtn'); if (d) d.onclick = () => showDeck();
  const q = $('#quitbtn'); if (q) q.onclick = () => { G = null; screen = 'title'; render(); };
}
function cardHTML(inst, opts = {}) {
  const c = cardDef(inst);
  const cost = opts.costOverride !== undefined ? opts.costOverride : c.cost;
  return `<div class="card r-${c.rarity} ${opts.cls || ''}" ${opts.attrs || ''}>
    <div class="cost">${cost}</div>
    <div class="cname">${esc(c.name)}${inst.up ? ' <span class="upg">+</span>' : ''}</div>
    <div class="cart" style="background:radial-gradient(circle at 50% 38%,hsl(${c.hue} 78% 66%),hsl(${c.hue} 62% 34%))">${c.icon}</div>
    <div class="ctype">${c.type} · ${c.rarity}</div>
    <div class="ctext">${c.text(c)}</div>
    ${opts.key ? `<div class="key">${opts.key}</div>` : ''}
  </div>`;
}
function showDeck(pickMode, onPick) {
  const ov = document.createElement('div'); ov.id = 'overlay';
  ov.innerHTML = `<h2>${pickMode ? 'Choose a card to remove' : `Your deck — ${G.deck.length} cards`}</h2>
    <div class="cardgrid">${G.deck.map((inst, i) => cardHTML(inst, { cls: pickMode ? '' : 'static', attrs: `data-i="${i}"` })).join('')}</div>
    <div style="margin-top:24px"><button class="ghostbtn" id="ovclose">${pickMode ? 'Cancel' : 'Close (Esc)'}</button></div>`;
  document.body.appendChild(ov);
  $('#ovclose').onclick = () => ov.remove();
  ov.onclick = e => { if (e.target === ov && !pickMode) ov.remove(); };
  if (pickMode) ov.querySelectorAll('.card').forEach(el => el.onclick = () => { ov.remove(); onPick(+el.dataset.i); });
}

/* ---------------- title ---------------- */
function renderTitle() {
  const seed = params.get('seed') || ('ember-' + Math.floor(Math.random() * 90000 + 10000));
  app.innerHTML = `<div class="screen"><div class="center">
    <div class="lantern">🏮</div>
    <h1 class="title">EMBERBOUND<br><span class="em">Atlas</span></h1>
    <p class="subtitle">Chart a sea of ash with a deck of lantern-light. Climb eight islands,
      build your deck card by card, and face the Drowned Admiral who keeps the last page of the map.</p>
    <button class="bigbtn" id="start">⛵ &nbsp;Set Sail</button>
    <div class="seedrow"><label for="seed">voyage seed</label><input id="seed" value="${esc(seed)}" maxlength="24">
      <span>same seed = same map, enemies &amp; rewards</span></div>
    <button class="ghostbtn" id="how">How to play</button>
    <div class="howto" id="howto" hidden>
      <b>🗺️ The map:</b> click a glowing island to sail there — fights ⚔️, elites 💀, rests 🏕️,
      shops ⚖️, strange events ❓ and treasure 🎁. The Admiral waits at the top.<br>
      <b>🂠 Combat:</b> you have <b>3 Energy</b> ⚡ each turn and draw 5 cards. Click a card to play it
      (attack cards then ask you to click a target — or press number keys 1–9). Enemies show their
      <b>intent</b> above their heads: ⚔️ damage incoming, 🛡️ they will block, ⬆️ they grow stronger.
      Block fades at the start of your turn. <b>Exposed</b> = takes +50% damage, <b>Doused</b> = deals 25% less,
      <b>Stoke</b> = your attacks hit harder.<br>
      <b>🎴 Deckbuilding:</b> win fights to draft 1 of 3 new cards, rest to heal or upgrade a card (+),
      spend gold in shops, and collect relics from elites. Die, and the atlas burns — start a new voyage.
    </div>
  </div></div>`;
  $('#start').onclick = () => { sfx.gold(); newRun($('#seed').value.trim() || seed); };
  $('#how').onclick = () => { const h = $('#howto'); h.hidden = !h.hidden; };
  $('#seed').onkeydown = e => { if (e.key === 'Enter') $('#start').click(); };
}

/* ---------------- map ---------------- */
const NODE_META = {
  combat: ['⚔️', 'Fight'], elite: ['💀', 'Elite'], rest: ['🏕️', 'Rest'], shop: ['⚖️', 'Shop'],
  event: ['❓', 'Event'], treasure: ['🎁', 'Treasure'], boss: ['👑', 'THE ADMIRAL'],
};
function renderMap() {
  const open = openNodes();
  const lines = G.map.flatMap(n => n.next.map(m => {
    const t = nodeById(m);
    const live = open.includes(m) && (G.at === n.id);
    return `<line x1="${n.x}%" y1="${n.y}%" x2="${t.x}%" y2="${t.y}%" stroke="${live ? '#f0b64a' : '#6b4a22'}"
      stroke-width="${live ? 3.5 : 2}" stroke-dasharray="7 6" opacity="${live ? 1 : 0.65}"/>`;
  })).join('');
  app.innerHTML = `${topbarHTML()}<div class="screen">
    <div class="maphead"><h2>The Ashen Archipelago</h2>
      <p>${G.at === -1 ? 'Your lantern is lit. Choose your first island.' : 'The tide turns. Where to next, Cartographer?'}</p></div>
    <div id="mapwrap"><svg>${lines}</svg>
      ${G.map.map(n => {
        const [icon, label] = NODE_META[n.kind];
        const cls = n.id === G.at ? 'here' : G.visited.has(n.id) ? 'done' : open.includes(n.id) ? 'open' : 'locked';
        return `<div class="node ${n.kind} ${cls}" data-id="${n.id}" style="left:${n.x}%;top:${n.y}%"
          title="${label} — floor ${n.floor + 1}">${icon}<small>${label}</small></div>`;
      }).join('')}
      <div class="legend">⚔️ fight &nbsp;💀 elite (relic!) &nbsp;🏕️ rest / upgrade<br>⚖️ shop &nbsp;❓ event &nbsp;🎁 treasure &nbsp;👑 boss</div>
    </div></div>`;
  bindTopbar();
  app.querySelectorAll('.node.open').forEach(el => el.onclick = () => enterNode(+el.dataset.id));
}

function enterNode(id) {
  const n = nodeById(id);
  G.at = id; G.floor = n.floor; G.visited.add(id);
  sfx.turn();
  if (n.kind === 'combat' || n.kind === 'elite' || n.kind === 'boss') startCombat(n.kind);
  else if (n.kind === 'rest') renderRest();
  else if (n.kind === 'shop') renderShop();
  else if (n.kind === 'treasure') renderTreasure();
  else renderEvent();
}
function backToMap() {
  if (G.hp <= 0) return renderEnd(false);
  screen = 'map'; render();
}

/* ---------------- rest / treasure / event / shop ---------------- */
function renderRest() {
  screen = 'rest';
  const upgradable = G.deck.filter(c => !c.up && CARDS[c.id].up);
  app.innerHTML = `${topbarHTML()}<div class="screen"><div class="center">
    <div class="bigemoji">🏕️</div>
    <div class="panel"><h2>A Quiet Cove</h2>
    <p>Ember-moths circle the lantern. The sea, for once, is only warm — not burning.</p>
    <div class="choices">
      <button class="choice" id="heal">😴 Rest <small>Heal ${Math.round(G.maxHp * 0.3)} HP (30% of max)</small></button>
      <button class="choice" id="smith" ${upgradable.length ? '' : 'disabled'}>🔨 Stoke a card <small>Upgrade a random card permanently (+)</small></button>
    </div></div></div></div>`;
  bindTopbar();
  $('#heal').onclick = () => { heal(G, Math.round(G.maxHp * 0.3)); sfx.heal(); backToMap(); };
  const sm = $('#smith');
  if (sm) sm.onclick = () => {
    const c = pick(upgradable); c.up = 1; sfx.gold();
    app.querySelector('.panel').innerHTML = `<h2>Stoked!</h2><p>Your <b style="color:var(--gold)">${esc(CARDS[c.id].name)}+</b> burns brighter now.</p>
      <div class="cardgrid" style="margin:20px 0">${cardHTML(c, { cls: 'static' })}</div>
      <button class="bigbtn" id="go">Sail on →</button>`;
    $('#go').onclick = backToMap;
  };
}
function renderTreasure() {
  screen = 'treasure';
  const gold = ri(45, 80); const relic = gainRelic(G);
  G.gold += gold; G.stats.goldEarned += gold; sfx.gold();
  app.innerHTML = `${topbarHTML()}<div class="screen"><div class="center">
    <div class="bigemoji">🎁</div>
    <div class="panel"><h2>Sunken Treasure</h2>
    <p>A brass chest, barnacled and humming faintly.</p>
    <div class="rewardrow"><span class="chip">🪙 +${gold} gold</span>
    ${relic ? `<span class="chip">${RELICS[relic].icon} ${esc(RELICS[relic].name)} — ${esc(RELICS[relic].text)}</span>` : ''}</div>
    <div style="margin-top:22px"><button class="bigbtn" id="go">Sail on →</button></div></div></div></div>`;
  bindTopbar(); $('#go').onclick = backToMap;
}
function renderEvent() {
  screen = 'event';
  const ev = pick(EVENTS);
  app.innerHTML = `${topbarHTML()}<div class="screen"><div class="center">
    <div class="bigemoji">${ev.icon}</div>
    <div class="panel"><h2>${esc(ev.title)}</h2><p>${esc(ev.body)}</p>
    <div class="choices">${ev.choices.map((c, i) =>
      `<button class="choice" data-i="${i}" ${c.need && !c.need(G) ? 'disabled' : ''}>${esc(c.label)}<small>${esc(c.sub)}</small></button>`).join('')}
    </div></div></div></div>`;
  bindTopbar();
  app.querySelectorAll('.choice').forEach(el => el.onclick = () => {
    const msg = ev.choices[+el.dataset.i].run(G);
    if (G.pendingRemove) {
      G.pendingRemove = 0;
      showDeck(true, idx => {
        const [gone] = G.deck.splice(idx, 1);
        eventResult(`Torn out: ${CARDS[gone.id].name}. The atlas feels lighter.`);
      });
      return;
    }
    eventResult(msg);
  });
  function eventResult(msg) {
    app.querySelector('.panel').innerHTML = `<h2>${esc(ev.title)}</h2><p>${esc(msg)}</p>
      <div style="margin-top:22px"><button class="bigbtn" id="go">Sail on →</button></div>`;
    bindTopbar(); $('#go').onclick = backToMap;
  }
}
function renderShop() {
  screen = 'shop';
  const cards = rollRewardCards(3).map(id => ({ id, price: CARDS[id].rarity === 'rare' ? ri(140, 175) : CARDS[id].rarity === 'uncommon' ? ri(75, 100) : ri(45, 65), sold: false }));
  const relicLeft = Object.keys(RELICS).filter(r => !G.relics.includes(r));
  const relic = relicLeft.length ? { id: pick(relicLeft), price: ri(130, 160), sold: false } : null;
  let removePrice = 60;
  const draw = () => {
    app.innerHTML = `${topbarHTML()}<div class="screen"><div class="center">
      <div class="panel" style="max-width:1020px"><h2>⚖️ The Smuggler’s Raft</h2>
      <p>“Cards, curios, and I’ll even tear a page out of that fat atlas of yours. Gold only. No questions.”</p>
      <div class="shopgrid">
        ${cards.map((c, i) => `<div class="shopitem ${c.sold ? 'sold' : ''}">${cardHTML({ id: c.id }, { attrs: `data-buy="${i}"` })}
          <div class="price">🪙 ${c.price}</div></div>`).join('')}
        ${relic ? `<div class="shopitem ${relic.sold ? 'sold' : ''}"><div class="card static" data-relic="1" style="display:grid;place-items:center;background:linear-gradient(168deg,#3a270f,#241708);color:var(--ink)">
          <div style="text-align:center;padding:14px"><div style="font-size:56px">${RELICS[relic.id].icon}</div>
          <div style="font-weight:bold;margin:8px 0">${esc(RELICS[relic.id].name)}</div>
          <div style="color:var(--dim);font-size:14px;line-height:1.45">${esc(RELICS[relic.id].text)}</div></div></div>
          <div class="price">🪙 ${relic.price}</div></div>` : ''}
      </div>
      <div class="choices">
        <button class="choice" id="remove" ${G.gold >= removePrice && G.deck.length > 5 ? '' : 'disabled'}>✂️ Tear out a page — 🪙 ${removePrice}<small>Remove a card from your deck forever</small></button>
        <button class="choice" id="leave">⛵ Leave the raft<small>Sail on</small></button>
      </div></div></div></div>`;
    bindTopbar();
    app.querySelectorAll('[data-buy]').forEach(el => el.onclick = () => {
      const c = cards[+el.dataset.buy];
      if (c.sold || G.gold < c.price) return;
      G.gold -= c.price; c.sold = true; G.deck.push({ id: c.id }); sfx.gold(); draw();
    });
    const rel = app.querySelector('[data-relic]');
    if (rel) rel.onclick = () => {
      if (relic.sold || G.gold < relic.price) return;
      G.gold -= relic.price; relic.sold = true;
      G.relics.push(relic.id); if (relic.id === 'figure') { G.maxHp += 8; heal(G, 8); }
      sfx.gold(); draw();
    };
    const rm = $('#remove');
    if (rm) rm.onclick = () => showDeck(true, idx => { G.gold -= removePrice; removePrice += 25; G.deck.splice(idx, 1); draw(); });
    $('#leave').onclick = backToMap;
  };
  draw();
}

/* ---------------- combat reward ---------------- */
function renderReward(kind) {
  screen = 'reward';
  let gold = kind === 'boss' ? 150 : kind === 'elite' ? ri(55, 85) : ri(22, 42);
  if (G.relics.includes('purse')) gold = Math.round(gold * 1.4);
  G.gold += gold; G.stats.goldEarned += gold;
  const relic = kind === 'elite' || kind === 'boss' ? gainRelic(G) : null;
  if (G.relics.includes('kettle')) heal(G, 3);
  const offers = rollRewardCards(3, kind === 'elite' ? 0.12 : kind === 'boss' ? 0.3 : 0);
  sfx.gold();
  app.innerHTML = `${topbarHTML()}<div class="screen"><div class="center">
    <div class="panel" style="max-width:1020px"><h2>${kind === 'boss' ? '👑 The Admiral Falls!' : kind === 'elite' ? '💀 Elite Defeated!' : '⚔️ Victory!'}</h2>
    <div class="rewardrow"><span class="chip">🪙 +${gold} gold</span>
      ${relic ? `<span class="chip">${RELICS[relic].icon} ${esc(RELICS[relic].name)} — ${esc(RELICS[relic].text)}</span>` : ''}
      ${G.relics.includes('kettle') ? '<span class="chip">🫖 +3 HP</span>' : ''}</div>
    <p style="margin-top:10px">Choose a card to add to your deck — or sail on without one.</p>
    <div class="cardgrid" style="margin-top:20px">${offers.map(id => cardHTML({ id }, { attrs: `data-pick="${id}"` })).join('')}</div>
    <div style="margin-top:24px"><button class="ghostbtn" id="skip">Skip — keep the deck lean</button></div>
    </div></div></div>`;
  bindTopbar();
  const done = () => { if (kind === 'boss') { G.won = true; renderEnd(true); } else backToMap(); };
  app.querySelectorAll('[data-pick]').forEach(el => el.onclick = () => { G.deck.push({ id: el.dataset.pick }); sfx.card(); done(); });
  $('#skip').onclick = done;
}

/* ---------------- end screens ---------------- */
function renderEnd(won) {
  screen = 'end'; sfx[won ? 'win' : 'lose']();
  const s = G.stats;
  app.innerHTML = `<div class="screen"><div class="center">
    <div class="bigemoji">${won ? '🏆' : '🌊'}</div>
    <h1 class="title" style="font-size:56px">${won ? 'The Atlas Is <span class="em">Complete</span>' : 'The Lantern <span class="em">Goes Out</span>'}</h1>
    <p class="subtitle">${won
      ? 'The Drowned Admiral salutes you with a hand of kelp and surrenders the last page. Every island is charted. The ash sea, for the first time, has a map.'
      : `Your charts scatter on floor ${Math.min(G.floor + 1, 8)}. But every cartographer knows: a burned atlas is just a reason to sail again.`}</p>
    <div class="statsgrid">
      <span>Voyage seed</span><b>${esc(G.seed)}</b>
      <span>Islands reached</span><b>${G.visited.size} / ${G.map.length}</b>
      <span>Fights won</span><b>${s.combats} (${s.elites} elites)</b>
      <span>Cards played</span><b>${s.cardsPlayed}</b>
      <span>Damage dealt</span><b>${s.dmgDealt}</b>
      <span>Gold earned</span><b>${s.goldEarned}</b>
      <span>Final deck</span><b>${G.deck.length} cards</b>
      <span>Relics</span><b>${G.relics.length ? G.relics.map(r => RELICS[r].icon).join(' ') : '—'}</b>
    </div>
    <button class="bigbtn" id="again">🏮 New Voyage</button>
    <button class="ghostbtn" id="same">Retry seed “${esc(G.seed)}”</button>
  </div></div>`;
  const seed = G.seed;
  $('#again').onclick = () => { G = null; screen = 'title'; render(); };
  $('#same').onclick = () => newRun(seed);
}

/* ---------------- combat ---------------- */
function makeEnemy(id, floor) {
  const base = ENEMIES[id];
  const scale = 1 + floor * 0.06;
  const hp = Math.round(ri(base.hp[0], base.hp[1]) * (base.boss ? 1 : scale));
  return {
    id, name: base.name, shape: base.shape, hue: base.hue, boss: !!base.boss,
    hp, maxHp: hp, block: 0, str: 0, vuln: 0, weak: 0,
    moves: base.moves, moveIdx: ri(0, base.moves.length - 1), intent: null,
  };
}
function rollIntent(e) { e.intent = e.moves[e.moveIdx % e.moves.length]; e.moveIdx++; }
function intentHTML(e) {
  const m = e.intent;
  if (m.kind === 'atk') {
    let d = m.dmg + e.str; if (e.weak > 0) d = Math.floor(d * 0.75);
    return `<div class="intent atk">⚔️ ${d}${m.hits ? '×' + m.hits : ''} <small>${esc(m.label)}</small></div>`;
  }
  if (m.kind === 'def') return `<div class="intent def">🛡️ ${m.block} <small>${esc(m.label)}</small></div>`;
  if (m.kind === 'buff') return `<div class="intent buff">⬆️ +${m.str} Stoke <small>${esc(m.label)}</small></div>`;
  return `<div class="intent buff">🌀 ${m.vuln ? 'Exposed ' : ''}${m.weak ? 'Doused' : ''} <small>${esc(m.label)}</small></div>`;
}
function startCombat(kind) {
  screen = 'combat';
  const floor = G.floor;
  let ids;
  if (kind === 'boss') ids = ['admiral'];
  else if (kind === 'elite') ids = [pick(ELITE_POOL)];
  else if (floor === 0) ids = [pick(['ashimp', 'gull'])];
  else if (floor >= 4 && rng() < 0.55) ids = shuffle([...NORMAL_POOL]).slice(0, 2);
  else ids = [pick(NORMAL_POOL)];
  combat = {
    kind, turn: 0, energy: 3, maxEnergy: 3,
    drawPile: shuffle(G.deck.map(c => ({ ...c }))), hand: [], discard: [], exhaustPile: [],
    enemies: ids.map(id => makeEnemy(id, floor)),
    pBlock: G.relics.includes('compass') ? 6 : 0, pStr: G.relics.includes('anchor2') ? 1 : 0,
    pVuln: 0, pWeak: 0, thorns: 0, retainBlock: false, over: false,
  };
  combat.enemies.forEach(rollIntent);
  logLines = [`<b>${kind === 'boss' ? '👑 The Drowned Admiral' : combat.enemies.map(e => e.name).join(' & ')}</b> ${combat.enemies.length > 1 ? 'block' : 'blocks'} the channel!`];
  selectedCard = -1; busy = false;
  startPlayerTurn(true);
}
function drawCards(n) {
  for (let i = 0; i < n; i++) {
    if (!combat.drawPile.length) {
      if (!combat.discard.length) return;
      combat.drawPile = shuffle(combat.discard); combat.discard = [];
      log('Discard pile reshuffled into the deck.');
    }
    if (combat.hand.length < 10) combat.hand.push(combat.drawPile.pop());
  }
}
function log(msg) { logLines.unshift(msg); logLines = logLines.slice(0, 5); }
function startPlayerTurn(first = false) {
  combat.turn++; G.stats.turns++;
  if (!first && !combat.retainBlock) combat.pBlock = 0;
  combat.retainBlock = false;
  combat.energy = combat.maxEnergy + (first && G.relics.includes('bell') ? 1 : 0);
  drawCards(5 + (first && G.relics.includes('lens') ? 1 : 0));
  selectedCard = -1;
  renderCombat(first ? (combat.kind === 'boss' ? 'THE ADMIRAL' : 'FIGHT!') : `Turn ${combat.turn}`);
}
function effCost(inst) {
  let c = cardDef(inst).cost;
  if (combat.turn === 1 && G.relics.includes('sextant')) c = Math.max(0, c - 1);
  return c;
}
function needsTarget(c) { return c.type === 'attack' && !c.aoe; }

function damageEnemy(e, raw, source) {
  let dmg = raw;
  if (e.vuln > 0) dmg = Math.floor(dmg * 1.5);
  const blocked = Math.min(e.block, dmg);
  e.block -= blocked; dmg -= blocked; e.hp -= dmg;
  G.stats.dmgDealt += dmg;
  floater(e, dmg > 0 ? `-${dmg}` : '🛡️', dmg > 0 ? '' : 'block');
  if (blocked && dmg) floater(e, `🛡️${blocked}`, 'block small');
  log(`${source} hits <b>${e.name}</b> for ${dmg}${blocked ? ` (${blocked} blocked)` : ''}.`);
  const el = $(`[data-enemy="${combat.enemies.indexOf(e)}"]`);
  if (el) { el.classList.remove('hit'); void el.offsetWidth; el.classList.add('hit'); }
  sfx.hit();
}
function damagePlayer(raw, source) {
  let dmg = raw;
  if (combat.pVuln > 0) dmg = Math.floor(dmg * 1.5);
  const blocked = Math.min(combat.pBlock, dmg);
  combat.pBlock -= blocked; dmg -= blocked; G.hp -= dmg;
  floater('hero', dmg > 0 ? `-${dmg}` : '🛡️', dmg > 0 ? 'hurt' : 'block');
  log(`${source} hits <b>you</b> for ${dmg}${blocked ? ` (${blocked} blocked)` : ''}.`);
  const el = $('#hero'); if (el) { el.classList.remove('hit'); void el.offsetWidth; el.classList.add('hit'); }
  sfx[dmg > 0 ? 'hurt' : 'block']();
  return dmg;
}
function floater(target, text, cls = '') {
  const arena = $('#arena'); if (!arena) return;
  const anchor = target === 'hero' ? $('#hero') : $(`[data-enemy="${combat.enemies.indexOf(target)}"]`);
  if (!anchor) return;
  const b = anchor.getBoundingClientRect();
  const f = document.createElement('div');
  f.className = 'floater ' + cls; f.textContent = text;
  // fixed to the viewport (not the arena) so re-renders never wipe a floater mid-flight
  f.style.position = 'fixed'; f.style.zIndex = '40';
  f.style.left = (b.left + b.width / 2 - 20 + ri(-26, 26)) + 'px';
  f.style.top = (b.top + 30) + 'px';
  document.body.appendChild(f); setTimeout(() => f.remove(), 1100);
}

async function playCard(handIdx, targetIdx) {
  if (busy || combat.over) return;
  const inst = combat.hand[handIdx]; if (!inst) return;
  const c = cardDef(inst), cost = effCost(inst);
  if (cost > combat.energy) { log('Not enough Energy ⚡.'); return; }
  if (needsTarget(c) && targetIdx === undefined) {
    if (combat.enemies.filter(e => e.hp > 0).length === 1) targetIdx = combat.enemies.findIndex(e => e.hp > 0);
    else { selectedCard = handIdx; renderCombat(); return; }
  }
  busy = true; selectedCard = -1;
  combat.energy -= cost; G.stats.cardsPlayed++;
  combat.hand.splice(handIdx, 1);
  (c.exhaust || c.type === 'power' ? combat.exhaustPile : combat.discard).push(inst);
  sfx.card();
  const hero = $('#hero'); if (hero && c.type === 'attack') { hero.classList.add('lunge'); setTimeout(() => hero.classList.remove('lunge'), 360); }
  const targets = c.aoe ? combat.enemies.filter(e => e.hp > 0)
    : targetIdx !== undefined ? [combat.enemies[targetIdx]] : [];
  if (c.dmg) {
    const hits = c.hits || 1;
    for (let h = 0; h < hits; h++) {
      for (const e of targets) if (e.hp > 0) {
        let d = c.dmg + combat.pStr;
        if (combat.pWeak > 0) d = Math.floor(d * 0.75);
        damageEnemy(e, d, c.name);
      }
      renderCombat(); await wait(240);
    }
  }
  for (const e of targets) {
    if (c.vuln) { e.vuln += c.vuln; floater(e, '🎯 Exposed', 'small'); }
    if (c.weak) { e.weak += c.weak; floater(e, '💧 Doused', 'small'); }
  }
  if (c.block) { combat.pBlock += c.block; floater('hero', `🛡️ +${c.block}`, 'block'); sfx.block(); }
  if (c.str) { combat.pStr += c.str; floater('hero', `🔥 Stoke +${c.str}`, 'small'); }
  if (c.thorns) { combat.thorns += c.thorns; floater('hero', `🐚 Thorns ${combat.thorns}`, 'small'); }
  if (c.retainBlock) combat.retainBlock = true;
  if (c.heal) { heal(G, c.heal); floater('hero', `💚 +${c.heal}`, 'heal'); sfx.heal(); }
  if (c.gold) { G.gold += c.gold; G.stats.goldEarned += c.gold; floater('hero', `🪙 +${c.gold}`, 'small'); sfx.gold(); }
  if (c.energy) combat.energy += c.energy;
  if (c.discardDraw) { combat.discard.push(...combat.hand); combat.hand = []; drawCards(c.discardDraw); }
  if (c.draw) drawCards(c.draw);
  log(`You play <b>${c.name}</b>.`);
  busy = false;
  checkCombatEnd() || renderCombat();
}
const wait = ms => new Promise(r => setTimeout(r, ms));

function checkCombatEnd() {
  if (combat.enemies.every(e => e.hp <= 0)) {
    combat.over = true; G.stats.combats++;
    if (combat.kind === 'elite') G.stats.elites++;
    renderCombat('VICTORY!');
    setTimeout(() => renderReward(combat.kind), 950);
    return true;
  }
  if (G.hp <= 0) {
    combat.over = true; renderCombat('DEFEAT');
    setTimeout(() => renderEnd(false), 1100);
    return true;
  }
  return false;
}

async function endTurn() {
  if (busy || combat.over) return;
  busy = true; selectedCard = -1;
  combat.discard.push(...combat.hand); combat.hand = [];
  renderCombat('Enemy turn');
  await wait(480);
  for (const e of combat.enemies) {
    if (e.hp <= 0) continue;
    e.block = 0;
    const m = e.intent;
    if (m.kind === 'atk') {
      const hits = m.hits || 1;
      for (let h = 0; h < hits; h++) {
        let d = m.dmg + e.str;
        if (e.weak > 0) d = Math.floor(d * 0.75);
        damagePlayer(d, `${e.name} (${m.label})`);
        if (combat.thorns && e.hp > 0) { e.hp -= combat.thorns; floater(e, `🐚 -${combat.thorns}`, 'small'); }
        renderCombat(); await wait(300);
        if (G.hp <= 0) { busy = false; checkCombatEnd(); return; }
      }
    } else if (m.kind === 'def') { e.block += m.block; floater(e, `🛡️ +${m.block}`, 'block'); log(`<b>${e.name}</b> gains ${m.block} Block.`); }
    else if (m.kind === 'buff') { e.str += m.str; floater(e, `⬆️ Stoke +${m.str}`, 'small'); log(`<b>${e.name}</b> stokes up (+${m.str}).`); }
    else {
      if (m.vuln) { combat.pVuln += m.vuln; floater('hero', '🎯 Exposed', 'hurt small'); }
      if (m.weak) { combat.pWeak += m.weak; floater('hero', '💧 Doused', 'hurt small'); }
      log(`<b>${e.name}</b> uses ${m.label}.`);
    }
    if (e.vuln > 0) e.vuln--;
    if (e.weak > 0) e.weak--;
    rollIntent(e);
    renderCombat(); await wait(340);
  }
  if (combat.pVuln > 0) combat.pVuln--;
  if (combat.pWeak > 0) combat.pWeak--;
  busy = false;
  if (!checkCombatEnd()) startPlayerTurn();
}

function pipsHTML(list) {
  return `<div class="pips">${list.filter(Boolean).map(([t, cls]) => `<span class="pip ${cls}">${t}</span>`).join('')}</div>`;
}
function renderCombat(banner) {
  screen = 'combat';
  const alive = combat.enemies;
  const ex = i => alive.length === 1 ? 66 : 56 + i * 24;
  app.innerHTML = `${topbarHTML()}<div class="screen">
    <div id="arena"><div class="sea"></div>
      <div id="combatlog">${logLines.map(l => `<div>${l}</div>`).join('')}</div>
      <div id="hint">click card → click target<br>keys 1–9 play · E end turn<br>turn ${combat.turn}</div>
      ${banner ? `<div id="banner">${esc(banner)}</div>` : ''}
      <div class="fighter" id="hero" style="left:9%;bottom:6px">
        <div class="art">${creatureSVG('hero', 28)}</div>
        <div class="name">🏮 The Cartographer</div>
        <div class="ehp hpbar"><i style="width:${Math.max(0, G.hp / G.maxHp * 100)}%"></i><span>${Math.max(G.hp, 0)} / ${G.maxHp}</span></div>
        ${combat.pBlock ? `<div><span class="blockchip">🛡️ ${combat.pBlock} Block</span></div>` : ''}
        ${pipsHTML([
          combat.pStr && [`🔥 Stoke ${combat.pStr}`, 'good'],
          combat.thorns && [`🐚 Thorns ${combat.thorns}`, 'good'],
          combat.pVuln && [`🎯 Exposed ${combat.pVuln}`, 'bad'],
          combat.pWeak && [`💧 Doused ${combat.pWeak}`, 'bad'],
        ])}
      </div>
      ${alive.map((e, i) => `
      <div class="fighter ${e.hp <= 0 ? 'dead' : ''} ${selectedCard >= 0 && e.hp > 0 ? 'targetable' : ''}"
           data-enemy="${i}" style="left:${ex(i)}%;bottom:6px">
        ${e.hp > 0 ? intentHTML(e) : ''}
        <div class="art">${creatureSVG(e.shape, e.hue, e.boss)}</div>
        <div class="name">${e.boss ? '👑 ' : ''}${esc(e.name)}</div>
        <div class="ehp hpbar"><i style="width:${Math.max(0, e.hp / e.maxHp * 100)}%"></i><span>${Math.max(e.hp, 0)} / ${e.maxHp}</span></div>
        ${e.block ? `<div><span class="blockchip">🛡️ ${e.block} Block</span></div>` : ''}
        ${pipsHTML([
          e.str && [`🔥 Stoke ${e.str}`, 'bad'],
          e.vuln && [`🎯 Exposed ${e.vuln}`, 'good'],
          e.weak && [`💧 Doused ${e.weak}`, 'good'],
        ])}
      </div>`).join('')}
    </div>
    <div id="hud">
      <div id="energy"><div><b>${combat.energy}</b><small>ENERGY ⚡</small></div></div>
      <div class="pile" id="drawpile"><div class="stack">🂠</div><small>Draw · ${combat.drawPile.length}</small></div>
      <div class="pile" id="discardpile"><div class="stack">🗑️</div><small>Discard · ${combat.discard.length}</small></div>
      <button id="endturn" ${busy || combat.over ? 'disabled' : ''}>End Turn ⏭️</button>
      <div id="hand">${combat.hand.map((inst, i) => {
        const c = cardDef(inst), cost = effCost(inst);
        const rot = (i - (combat.hand.length - 1) / 2) * 3.2;
        return `<div style="transform:rotate(${rot}deg)">${cardHTML(inst, {
          costOverride: cost, key: i + 1, attrs: `data-hand="${i}"`,
          cls: (cost > combat.energy ? 'unplayable ' : '') + (selectedCard === i ? 'selected' : ''),
        })}</div>`;
      }).join('')}</div>
    </div>
  </div>`;
  bindTopbar();
  $('#endturn').onclick = endTurn;
  app.querySelectorAll('[data-hand]').forEach(el => el.onclick = () => playCard(+el.dataset.hand));
  app.querySelectorAll('[data-enemy]').forEach(el => el.onclick = () => {
    if (selectedCard >= 0) playCard(selectedCard, +el.dataset.enemy);
  });
  $('#status').textContent = `Combat turn ${combat.turn}. HP ${G.hp}. Energy ${combat.energy}. Hand: ${combat.hand.map(c => CARDS[c.id].name).join(', ')}`;
}

/* ---------------- keyboard ---------------- */
document.addEventListener('keydown', e => {
  const ov = $('#overlay');
  if (e.key === 'Escape') { if (ov) ov.remove(); else if (selectedCard >= 0) { selectedCard = -1; renderCombat(); } return; }
  if (screen !== 'combat' || !combat || busy) return;
  if (/^[1-9]$/.test(e.key)) playCard(+e.key - 1);
  else if (e.key === 'e' || e.key === 'E' || e.key === ' ') { e.preventDefault(); endTurn(); }
});

/* ---------------- drifting embers backdrop ---------------- */
(function embers() {
  const cv = $('#embers'), ctx = cv.getContext('2d');
  let W, H; const ps = [];
  const resize = () => { W = cv.width = innerWidth; H = cv.height = innerHeight; };
  resize(); addEventListener('resize', resize);
  for (let i = 0; i < 70; i++) ps.push({ x: Math.random(), y: Math.random(), s: 0.6 + Math.random() * 2.2, v: 0.0004 + Math.random() * 0.0012, w: Math.random() * 6.28 });
  (function tick(t) {
    ctx.clearRect(0, 0, W, H);
    for (const p of ps) {
      p.y -= p.v; p.w += 0.01; if (p.y < -0.02) { p.y = 1.02; p.x = Math.random(); }
      const x = (p.x + Math.sin(p.w) * 0.008) * W, y = p.y * H;
      const tw = 0.45 + 0.55 * Math.abs(Math.sin(t / 700 + p.w));
      ctx.beginPath(); ctx.arc(x, y, p.s, 0, 6.29);
      ctx.fillStyle = `rgba(255,${150 + Math.floor(60 * tw)},70,${0.5 * tw})`; ctx.fill();
    }
    requestAnimationFrame(tick);
  })(0);
})();

/* ---------------- boot / screenshot staging ----------------
   ?shot=title|map|combat|reward|boss&seed=ember-7 stages a real game state
   (same code paths as play) so screenshots are honest renders.             */
function render() {
  if (screen === 'title' || !G) renderTitle();
  else if (screen === 'map') renderMap();
  else if (screen === 'combat') renderCombat();
}
(function boot() {
  const shot = params.get('shot');
  const seed = params.get('seed') || 'ember-7';
  if (!shot) { renderTitle(); return; }
  if (shot === 'title') { renderTitle(); return; }
  newRun(seed);
  if (shot === 'map') {
    // walk two floors so the chart shows a travelled path
    const first = nodeById(openNodes()[0]);
    G.at = first.id; G.floor = first.floor; G.visited.add(first.id);
    const second = nodeById(openNodes()[0]);
    G.at = second.id; G.floor = second.floor; G.visited.add(second.id);
    G.deck.push({ id: 'harpoon' }, { id: 'stoke' }, { id: 'broadside', up: 1 });
    G.relics.push('compass'); G.gold = 132; G.hp = 61;
    renderMap(); return;
  }
  if (shot === 'combat' || shot === 'boss') {
    G.floor = shot === 'boss' ? 7 : 3;
    G.deck.push({ id: 'harpoon' }, { id: 'twin' }, { id: 'stoke' }, { id: 'broadside' }, { id: 'chart' }, { id: 'lighthouse' });
    G.relics.push('compass', 'lens'); G.gold = 148; G.hp = shot === 'boss' ? 54 : 63;
    startCombat(shot === 'boss' ? 'boss' : 'combat');
    if (shot === 'combat' && combat.enemies.length === 1) {
      // stage a second foe so intents/targeting read clearly
      combat.enemies.push(makeEnemy('gull', 3)); rollIntent(combat.enemies[1]);
    }
    combat.pBlock = 8; combat.pStr = 2;
    combat.enemies[0].vuln = 1;
    renderCombat(shot === 'boss' ? 'THE ADMIRAL' : undefined);
    return;
  }
  if (shot === 'reward') {
    G.floor = 2; G.gold = 96; G.hp = 58;
    G.deck.push({ id: 'harpoon' });
    renderReward('elite'); return;
  }
  renderTitle();
})();
// exposed for automated play-testing only; the game never reads it back
window.__atlas = { get G() { return G; }, get combat() { return combat; }, get screen() { return screen; }, newRun, enterNode, playCard, endTurn };
