// Writes the static mockups:  node design/mockups/build.mjs
import { readFileSync, writeFileSync } from 'node:fs';
const sprite = readFileSync(new URL('../../src/assets/tiles/sprite.svg', import.meta.url), 'utf8').trim();
const EXP = { r: 'dragon-red', g: 'dragon-green', w: 'dragon-white', N: 'wind-n', E: 'wind-e', W: 'wind-w', S: 'wind-s', J: 'joker', X: 'back' };
const LABEL = { r: 'Red Dragon', g: 'Green Dragon', w: 'Soap', N: 'North', E: 'East', W: 'West', S: 'South', J: 'Joker', X: 'Face-down tile' };
const suit = { b: 'bam', c: 'crak', d: 'dot' }, SUIT = { b: 'Bam', c: 'Crak', d: 'Dot' };
const name = (c) => EXP[c] ?? (c[0] === 'f' ? `flower-${c[1]}` : `${suit[c[1]]}-${c[0]}`);
const label = (c) => LABEL[c] ?? (c[0] === 'f' ? 'Flower' : `${c[0]} ${SUIT[c[1]]}`);
const tile = (code, cls = '', tag = 'span') => `<${tag} class="tile${code === 'X' ? ' is-back' : ''}${cls && ' ' + cls}" ${tag === 'span' ? 'role="img" ' : ''}aria-label="${label(code)}"><svg aria-hidden="true"><use href="#tile-${name(code)}"/></svg></${tag}>`;
const tiles = (s, cls = '') => s.split(' ').map((c) => tile(c, cls)).join('');
const flat = (s) => tiles(s, 'is-flat');
const meld = (s, cls = '') => `<div class="meld ${cls}" data-n="${s.split(' ').length}${s.includes('J') ? ' J' : ''}">${flat(s)}</div>`;
const backs = (k) => `<div class="backs" aria-label="${k} concealed tiles">${'<span class="tile is-back"></span>'.repeat(k)}</div>`;
const I = {
  menu: '<path d="M4 7h16M4 12h16M4 17h10"/>', bulb: '<path d="M9 18h6M10 21h4M8.5 14.5A6 6 0 1 1 15.5 14.5c-.6.6-1 1.200-1 2v.5h-5v-.5c0-.8-.4-1.400-1-2z"/>',
  sort: '<path d="M4 18V11M9 18V6M14 18V13M19 18V8"/>', card: '<path d="M4 4h7v16H4zM13 4h7v16h-7zM6.500 8h2M6.500 11.500h2M15.500 8h2M15.500 11.500h2M15.500 15h2"/>',
  swap: '<path d="M4 8h14l-3.500-3.500M20 16H6l3.500 3.500"/>', up: '<path d="M12 19V5M6 11l6-6 6 6"/>', right: '<path d="M5 12h14M13 6l6 6-6 6"/>', left: '<path d="M19 12H5M11 6l-6 6 6 6"/>',
  close: '<path d="M6 6l12 12M18 6L6 18"/>', gear: '<path d="M4 7h9M19 7h1M4 17h2M12 17h8"/><circle cx="16" cy="7" r="2.600"/><circle cx="9" cy="17" r="2.600"/>',
  phone: '<rect x="8" y="5" width="8" height="14" rx="2"/><path d="M4 9.500 2 12l2 2.500M20 9.500 22 12l-2 2.500"/>', book: '<path d="M12 6.500C10 5 7 4.500 3.500 4.500v13.500c3.500 0 6.500.5 8.500 2 2-1.500 5-2 8.500-2V4.500C17 4.500 14 5 12 6.500zM12 6.500V20"/>',
  globe: '<circle cx="12" cy="12" r="8.500"/><path d="M3.500 12h17M12 3.500c5 5 5 12 0 17M12 3.500c-5 5-5 12 0 17"/>', play: '<path d="M8 5.500v13l10.500-6.500z" fill="currentColor"/>', check: '<path d="M5 12.500l4.500 4.500L19 7.500"/>',
};
const icon = (k) => `<svg class="icon" viewBox="0 0 24 24" aria-hidden="true">${I[k]}</svg>`;
const avatar = (n, w) => `<span class="avatar">${n[0]}<i>${w}</i></span>`;
const status = '<div class="statusbar" aria-hidden="true"><span>9:41</span><svg viewBox="0 0 66 12"><path d="M0 8h3v4H0zM5 5.500h3V12H5zM10 3h3v9h-3zM15 0h3v12h-3z"/><path d="M31 2.200c2.800 0 5.300 1.100 7.200 2.900l1.300-1.400A12.300 12.300 0 0 0 31 .3c-3.300 0-6.300 1.300-8.500 3.400l1.300 1.400A10.300 10.300 0 0 1 31 2.200zm0 4c1.700 0 3.200.6 4.300 1.700L31 12l-4.300-4.100A6.300 6.300 0 0 1 31 6.200z"/><rect x="44" y=".5" width="19" height="11" rx="3" fill="none" stroke="#fff"/><rect x="45.700" y="2.200" width="13" height="7.600" rx="1.500"/></svg></div>';
const page = (file, title, css, body, attrs = '') => writeFileSync(new URL(`./${file}.html`, import.meta.url), `<!doctype html>
<html lang="en" data-theme="light" ${attrs}>
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><title>${title}</title>
${['../../src/ui/theme/tokens.css', '../../src/ui/theme/tile.css', 'css/base.css', ...css.map((c) => `css/${c}.css`), 'css/device.css'].map((h) => `<link rel="stylesheet" href="${h}">`).join('\n')}
<script>if(/dark/.test(location.search))document.documentElement.dataset.theme='dark';if(/legible/.test(location.search))document.documentElement.dataset.legible='on'</script></head>
<body>${sprite}${status}
${body}
</body></html>
`);

/* ---------- Table ---------- */
const POOL = '1d 9c W S 7b r 1b 9d E 4c 2b 9b w 1c 7d 5b E 6c 2c 9b 1b S 3c 4b 7c w';
const seats = (o = {}) => `
  <section class="across marv ${o.turn === 'marv' ? 'is-turn' : ''}"><div class="plate">${avatar('Marv', o.fresh ? 'W' : 'N')}<div class="who">Marv<small class="num">+75</small></div>${backs(o.fresh ? 13 : 6)}</div>${o.fresh ? '' : `<div class="melds">${meld('g g g g')}${meld('5c 5c J')}</div>`}</section>
  <section class="side bea ${o.turn === 'bea' ? 'is-turn' : ''}">${avatar('Bea', o.fresh ? 'N' : 'E')}<div class="who">Bea<small class="num">&minus;50</small></div>${o.fresh ? '' : `<div class="melds">${meld('N N N')}</div>`}${backs(o.fresh ? 13 : 10)}</section>
  <section class="side right ruth ${o.turn === 'ruth' ? 'is-turn' : ''}">${avatar('Ruth', o.fresh ? 'S' : 'W')}<div class="who">Ruth<small class="num">+25</small></div>${o.fresh ? '' : `<div class="melds">${meld('3b 3b J', o.swap ? 'can-swap' : '')}</div>`}${backs(o.fresh ? 13 : 10)}</section>`;
const rack = (codes, state = {}) => {
  const slots = [...codes.split(' '), ...Array(14).fill('_')].slice(0, 14);
  const one = (c, i) => (c === '_' ? '<span class="slot-empty"></span>' : c === '.' ? '<span class="hole" style="border-radius:7px"></span>' : tile(c, [state.sel?.includes(i) && 'is-selected', state.new === i && 'is-new', state.match?.includes(i) && 'is-match', state.locked?.includes(i) && 'is-dim'].filter(Boolean).join(' '), 'button'));
  return `<div class="rack" aria-label="Your rack"><div class="tier">${slots.slice(0, 7).map(one).join('')}</div><div class="tier">${slots.slice(7).map((c, i) => one(c, i + 7)).join('')}</div>`;
};
const hud = (wall) => `<header class="hud"><button class="icon-btn" aria-label="Menu">${icon('menu')}</button><div class="wall num"><div class="stack"><span class="tile is-back"></span><span class="tile is-back"></span></div><b>${wall}</b><span>left in the wall</span></div><button class="icon-btn" aria-label="Coach">${icon('bulb')}</button></header>`;
const pool = (list, who, last, cls = '', extra = '') => `<main class="pool ${cls}"><div class="discards">${list ? flat(list) : ''}</div>${last ? `<div class="latest">${tile(last, 'is-latest')}<p>${who} discarded<b>${label(last)}</b></p></div>` : ''}${extra}</main>`;
const acts = (what, swap) => `<footer class="acts"><button class="tool">${icon('sort')}Sort</button><button class="tool">${icon('card')}Card</button><button class="tool">${icon('swap')}Joker${swap ? `<span class="badge">${swap}</span>` : ''}</button><button class="btn brass">${icon('up')}${what}</button></footer>`;
const table = (o) => `<div class="felt table ${o.cls ?? ''}">${hud(o.wall)}${seats(o)}${o.pool}
  <section class="mine you ${o.mineCls ?? ''}"><div class="say"><b>${o.say[0]}</b><span>${o.say[1]}</span></div>${o.mine ? `<div class="melds">${o.mine.split('|').map((m) => meld(m)).join('')}</div>` : ''}</section>
  ${o.rack}${o.prompt ?? ''}</div>${o.acts ?? acts(o.act, o.swap)}</div>`;
page('table', 'Table: your turn', ['table'], table({ wall: 58, swap: 1, pool: pool(POOL, 'Bea', '8b'), say: ['Your turn', 'Swap a joker or discard'], mine: '8c 8c 8c J', act: 'Discard', rack: rack('f1 f4 6d 6d J 8d 8d 8d 3b W', { sel: [9], new: 8 }) }));
page('table-full-rack', 'Table: 14 tiles, first discard', ['table'], table({ fresh: true, wall: 99, pool: pool('', '', ''), say: ['You are East', 'Tap a tile to choose your first discard'], act: 'Discard', rack: rack('f2 f3 2b 2b 5b 1c 4c 4c 7d 7d S r w J') }));
page('table-drag', 'Table: dragging a discard', ['table'], table({ wall: 58, swap: 1, pool: pool(POOL, '', '', 'is-drop', `<p class="drop-hint">Let go to discard West</p><div class="dragging" style="left:96px;bottom:52px">${tile('W')}</div>`), say: ['Your turn', 'Slide along the rack to rearrange'], mine: '8c 8c 8c J', act: 'Discard', rack: rack('f1 f4 6d 6d J 8d 8d 8d 3b .', { new: 8 }) }));

// Worst case: everyone has exposed almost everything and the wall is nearly gone.
const crowd = (pos, cls, n, w, score, melds, k) => { const inner = `<div class="melds">${melds.split('|').map((m) => meld(m)).join('')}</div>`; return pos === 'across' ? `<section class="across is-crowded ${cls}"><div class="plate">${avatar(n, w)}<div class="who">${n}<small class="num">${score}</small></div>${backs(k)}</div>${inner}</section>` : `<section class="side ${pos} is-crowded ${cls}">${avatar(n, w)}<div class="who">${n}<small class="num">${score}</small></div>${inner}${backs(k)}</section>`; };
const LONG = [...Array(3)].map(() => '1b 2b 3b 4b 5b 6b 7b 9b 1c 2c 3c 4c 6c 7c 9c 1d 2d 3d 5d W S E r').join(' ');
page('table-endgame', 'Table: worst case', ['table'], table({ wall: 3, pool: pool(LONG, 'Bea', 'w', 'is-full'), say: ['Your turn', 'Choose a tile to discard'], mineCls: 'is-stacked is-crowded', mine: '8c 8c 8c J|f1 f2 f3 f4|6d 6d 6d', act: 'Discard', rack: rack('8d 8d 4b').replace(/<div class="tier">(?:<span class="slot-empty"><\/span>)+<\/div>/, '') })
  .replace(/<section class="across[\s\S]*?(?=<main)/, crowd('across', 'marv', 'Marv', 'N', '+75', 'g g g g|5c 5c J|7d 7d 7d J|5b 5b 5b', 1) + crowd('', 'bea', 'Bea', 'E', '&minus;50', 'N N N|2c 2c 2c J|9d 9d 9d 9d|S S S', 1) + crowd('right', 'ruth', 'Ruth', 'W', '+25', '3b 3b J|w w w w|1c 1c 1c|8b 8b 8b J', 1)));

/* ---------- Call prompt ---------- */
const prompt = `<div class="prompt" role="dialog" aria-label="Call this tile?"><div class="prompt-head">${tile('6d')}<div><h2>6 Dot</h2><p>Discarded by Ruth</p></div><div class="timer num"><svg viewBox="0 0 52 52"><circle class="track" cx="26" cy="26" r="22"/><circle class="left" cx="26" cy="26" r="22" stroke-dasharray="86 139"/></svg>6</div></div>
 <div class="options"><button class="option is-on">${meld('6d 6d 6d')}Pung</button><button class="option">${meld('6d 6d 6d J')}Kong</button><button class="option">${meld('6d 6d 6d J J')}Quint</button></div></div>`;
const callActs = '<footer class="acts"><button class="btn">Pass</button><button class="btn brass">Call Pung</button><button class="btn mahj">Mahjong!</button></footer>';
page('call-prompt', 'Call prompt', ['table', 'prompt'], table({ cls: 'is-call', turn: 'ruth', wall: 57, pool: pool(POOL + ' 8b W', '', ''), say: ['', ''], acts: callActs, mine: '8c 8c 8c J', prompt, rack: rack('f1 f4 6d 6d J J 8d 8d 8d', { match: [2, 3, 4, 5] }) }).replace('<main', '<div class="scrim"></div><main'));

/* ---------- Charleston ---------- */
const steps = (now) => { const seq = ['right', 'up', 'left', '', 'left', 'up', 'right', '', 'swap']; let k = -1; return `<ol class="steps" aria-label="Charleston progress">${seq.map((s, i) => { if (!s) return '<li class="gap"></li>'; k++; return `<li class="${k < now ? 'done' : k === now ? 'now' : i > 3 ? 'opt' : ''}">${icon(s)}</li>`; }).join('')}</ol>`; };
const chHead = (t) => `<header class="ch-head"><button class="icon-btn" aria-label="Menu">${icon('menu')}</button><h1>${t}</h1><button class="icon-btn r" aria-label="Coach">${icon('bulb')}</button></header>`;
const seat = (pos, n, w, cls = '') => `<div class="seat ${pos} ${n.toLowerCase()} ${cls}">${avatar(n, w)}${n}</div>`;
const chActs = (t) => `<footer class="ch-acts"><button class="tool">${icon('sort')}Sort</button><button class="tool">${icon('card')}Card</button><button class="btn brass">${t}</button></footer>`;
page('charleston', 'Charleston: pass right', ['table', 'charleston'], `<div class="felt charleston">${chHead('Pass right')}${steps(0)}
 <main class="plan"><svg class="arc" viewBox="0 0 366 330" preserveAspectRatio="none"><path d="M300 262Q340 246 340 190"/><path class="tip" d="M331 200 340 189 349 200"/></svg>${seat('n', 'Marv', 'N')}${seat('l', 'Bea', 'E')}${seat('r', 'Ruth', 'W', 'to')}
 <div class="tray"><p><b>Two chosen</b>, one more for Ruth</p><div class="row">${tile('W')}${tile('9b')}<span class="hole"></span></div></div></main>
 <aside class="coach">${icon('bulb')}<span><b>1 Crak</b> helps none of your five closest hands.</span><button>Add it</button></aside>
 ${rack('f1 2d 2d 4d . 6d 8d 8c 8c 1c r J .', { locked: [11] })}</div>${chActs('Pass 3 tiles').replace('class="btn brass"', 'class="btn" style="opacity:.55"')}</div>`);
page('charleston-blind', 'Charleston: blind pass left', ['table', 'charleston'], `<div class="felt charleston">${chHead('Pass left')}${steps(2)}
 <main class="plan"><svg class="arc" viewBox="0 0 366 330" preserveAspectRatio="none"><path d="M66 262Q26 246 26 190"/><path class="tip" d="M17 200 26 189 35 200"/></svg>${seat('n', 'Marv', 'N')}${seat('l', 'Bea', 'E', 'to')}${seat('r', 'Ruth', 'W')}
 <div class="tray"><p><b>Blind pass:</b> send on tiles from Ruth without looking</p><div class="row">${tile('1c')}${tile('X')}${tile('X')}</div><div class="seg" role="radiogroup" aria-label="Blind tiles"><button>0</button><button>1</button><button class="is-on">2</button><button>3</button></div></div></main>
 <aside class="coach">${icon('bulb')}<span>You are <b>3 away</b> from two hands. Going blind keeps every useful tile.</span></aside>
 ${rack('f1 f4 2d 2d 4d 6d 6d 8d 8d 8c 8c . J', { locked: [12] })}</div>${chActs('Pass 1 + 2 blind')}</div>`);

/* ---------- Card ---------- */
const pat = (s) => `<div class="pattern">${s.split(' ').map((x) => { const [c, t] = x.split(':'); return `<span class="p${c}">${t}</span>`; }).join('')}</div>`;
const hand = (p, note, val, xc, have, extra = '', cls = '') => `<li class="hand ${cls}">${pat(p)}<div class="value num">${val}<i class="${xc === 'C' ? 'c' : ''}">${xc}</i></div><small>${note}</small>${have === null ? '' : have < 0 ? '<span class="away dead">Not possible now</span>' : `<span class="away ${14 - have < 4 ? 'near' : ''}">${14 - have} away</span><div class="meter" aria-hidden="true">${Array.from({ length: 14 }, (_, i) => `<i class="${i < have ? 'on' : ''}"></i>`).join('')}</div>`}${extra}</li>`;
const need = (s) => s.split(' ').map((c) => (c.endsWith('?') ? tile(c.slice(0, -1), 'is-flat need') : tile(c, 'is-flat'))).join('');
const laid = `<div class="laid">${['f1 f4', '8c 8c 8c J', '6d 6d J 6d?', '8d 8d 8d 8d?'].map((m) => `<div class="meld">${need(m)}</div>`).join('')}</div><p class="why">You need a <b>6 Dot</b> and an <b>8 Dot</b>. Jokers can fill either.</p>`;
page('card', 'The Card', ['table', 'card'], `${table({ wall: 58, pool: pool(POOL, 'Bea', '8b'), say: ['', ''], act: 'Discard', rack: rack('f1') })}<div class="scrim" style="position:absolute;inset:0;z-index:60;background:var(--scrim)"></div>
<section class="sheet" role="dialog" aria-label="The Card"><div class="grab"></div><header class="sheet-head"><div><h1>House Card</h1><p>50 hands, 38 still possible</p></div><button class="icon-btn" aria-label="Close">${icon('close')}</button></header>
<nav class="chips"><button class="chip is-on">All</button><button class="chip">Closest</button><button class="chip">2468</button><button class="chip">Like Numbers</button><button class="chip">Quints</button><button class="chip">Runs</button></nav>
<div class="paper"><h2 class="cat">2468</h2><ol>${hand('k:FF g:8888 r:6666 r:8888', 'Any 2 suits, both 8s kongs', 25, 'X', 12, laid, 'is-open')}${hand('b:22 b:444 b:66 b:888 b:DDDD', 'Any 1 suit, matching dragons', 25, 'X', 7)}${hand('k:FFFF g:2468 r:DDD b:DDD', 'Any 3 suits', 30, 'C', -1, '', 'is-dead')}</ol>
<h2 class="cat">Any Like Numbers</h2><ol>${hand('k:FFF g:8888 r:DDD b:8888', 'Any 3 suits, any like number', 25, 'X', 9)}</ol>
<h2 class="cat">Consecutive Run</h2><ol>${hand('k:FF g:1 g:22 g:333 r:4444 r:55', 'Any 2 suits, these numbers only', 30, 'X', 5)}${hand('k:FFFF g:6666 r:77 b:8888', 'Any 3 suits, any run', 25, 'X', 9)}</ol></div></section>`, 'style="--homebar:rgb(0 0 0/.6)"');

/* ---------- Home ---------- */
const slab = (ic, t, s, cls = '') => `<button class="slab ${cls}">${icon(ic)}<span><b>${t}</b><small>${s}</small></span></button>`;
page('home', 'Fourth Seat', ['home'], `<div class="felt home"><header class="home-top"><span class="stat num"><b>12</b> games, <b>4</b> mahjongs</span><button class="icon-btn" aria-label="Settings">${icon('gear')}</button></header>
<main class="hero"><div class="deal">${tile('r')}${tile('J')}${tile('f4')}${tile('1b')}</div><h1>Fourth Seat</h1><p>American Mahjong</p></main>
<nav class="menu"><button class="slab big"><span><b>Play vs Bots</b><small>Intermediate, normal speed</small></span><i class="go">${icon('play')}</i></button>
<button class="resume">Resume your last game${icon('right')}</button>
${slab('phone', 'Pass &amp; Play', '2 to 4 players')}${slab('book', 'Tutorial', 'Lesson 3 of 8')}${slab('card', 'My Cards', '3 cards')}${slab('globe', 'Online', 'Coming soon', 'is-soon')}</nav></div>`);

/* ---------- Game over ---------- */
page('game-over', 'Mahjong!', ['card', 'results'], `<div class="felt results"><header class="win"><h1>Mahjong!</h1><p>You called Ruth’s 6 Dot</p></header>
<div class="won">${['f1 f4', '8c 8c 8c J', '6d 6d 6d J', '8d 8d 8d J'].map((m) => `<div class="meld">${tiles(m)}</div>`).join('')}</div>
<section class="score"><ol>${hand('k:FF g:8888 r:6666 r:8888', '2468, any 2 suits', 25, 'X', null)}</ol><table class="num"><thead><tr><th>Player</th><td>This game</td><td>Session</td></tr></thead><tbody>
<tr class="me"><th>You</th><td class="plus">+100</td><td>+50</td></tr><tr><th>Ruth<small>Threw the tile, pays double</small></th><td>&minus;50</td><td>&minus;25</td></tr><tr><th>Marv</th><td>&minus;25</td><td>+50</td></tr><tr><th>Bea</th><td>&minus;25</td><td>&minus;75</td></tr></tbody></table></section>
<div></div><footer class="res-acts"><button class="btn quiet">See the table</button><button class="btn brass">Next game</button></footer></div>`);
