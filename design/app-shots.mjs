// Screenshots and layout checks of the app's own screens (everything that is not the table), from the built app.
//   npx vite build && node design/app-shots.mjs <out-dir> [--size 360x640,390x844] [--theme light,dark] [--full] [--sheet] [--jpg] [name...]
// --full: the whole page rather than one screenful. --sheet: also one picture per size and theme with every shot side by side.
// --jpg: small files, for the pictures that are committed (design/shots/app).
// Needs playwright-core: set PLAYWRIGHT_CORE to its folder if it is not installed. Uses installed Edge.
// Serves dist itself and answers the matchmaking service, so the online rooms work with no network.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import path from 'node:path';

const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT_CORE ?? 'playwright-core');
const args = process.argv.slice(2);
const option = (name, fallback) => {
  const at = args.indexOf(`--${name}`);
  return at < 0 ? fallback : args.splice(at, 2)[1];
};
const flag = (name) => {
  const at = args.indexOf(`--${name}`);
  return at >= 0 && Boolean(args.splice(at, 1));
};
const sizes = option('size', '360x640,390x844').split(',');
const themes = option('theme', 'light,dark').split(',');
const full = flag('full');
const sheet = flag('sheet');
const jpg = flag('jpg');
const [out = 'design/shots/app', ...only] = args;
mkdirSync(out, { recursive: true });

const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.png': 'image/png' };
const server = createServer((request, response) => {
  const name = new URL(request.url, 'http://x').pathname;
  try {
    const file = path.join('dist', name === '/' ? 'index.html' : name);
    const body = readFileSync(file);
    response.writeHead(200, { 'content-type': TYPES[path.extname(file)] ?? 'application/octet-stream' }).end(body);
  } catch {
    response.writeHead(404).end();
  }
});
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const base = `http://localhost:${server.address().port}/`;

// ── Things to show ──
const LONG = 'Wilhelmina-Rosal'; // 16 characters, the limit
const person = (games, wins, points) => ({ games, wins, points });
const sitting = (id, daysAgo, games, names, human, totals, cardName = 'Practice Card') => ({
  id, at: Date.UTC(2026, 11, 20) - daysAgo * 864e5, cardName, games, lastGame: games, names, human, totals,
});
const STATS = {
  version: 1, gamesPlayed: 48, wallGames: 9, gamesWon: 17,
  people: { Kyle: person(41, 13, 385), [LONG]: person(12, 3, -140), Ann: person(7, 1, -95), Bea: person(3, 0, 0) },
  hands: {
    a: { label: 'FF 2222 4444 6666', cardName: 'Practice Card', value: 25, count: 4 },
    b: { label: '11 222 3333 444 55', cardName: 'Practice Card', value: 30, count: 2 },
    c: { label: 'NNNN EEE WWW SSSS', cardName: 'Tuesday night card with a long name', value: 25, count: 1 },
    d: { label: 'FF 1111 DDDD 1111', cardName: 'Practice Card', value: 50, count: 1 },
  },
  sessions: [
    sitting('s1', 0, 6, ['Kyle', 'Rose', 'Walt', 'June'], [true, false, false, false], [175, -50, -25, -100]),
    sitting('s2', 2, 3, [LONG, 'Ann', 'Bea', 'Rose'], [true, true, true, false], [-75, 50, 0, 25], 'Tuesday night card with a long name'),
    sitting('s3', 6, 1, ['Kyle', 'Ann', 'Rose', 'Walt'], [true, true, false, false], [0, 0, 0, 0]),
  ],
};
const store = (key, value) => [`amj.${key}.v1`, JSON.stringify(value)];
const PARTY = { partyNames: ['Ann', LONG, 'Bea'] };

/** Matchmaking stand-in: passes PeerJS messages between the pages of one browser context. */
async function fakeMatchmaking(context) {
  const peers = new Map();
  await context.routeWebSocket(/peerjs/, (socket) => {
    const id = new URL(socket.url()).searchParams.get('id');
    peers.set(id, socket);
    socket.onMessage((text) => {
      const message = JSON.parse(text);
      if (message.type === 'HEARTBEAT') return;
      const to = peers.get(message.dst);
      if (to) to.send(JSON.stringify({ ...message, src: id }));
      else socket.send(JSON.stringify({ type: 'EXPIRE', src: message.dst, dst: id }));
    });
    socket.send(JSON.stringify({ type: 'OPEN' }));
  });
  await context.route(/peerjs.*\/id/, (route) => route.fulfill({ body: `guest-${Math.random().toString(36).slice(2)}` }));
}
async function room(page, context, shoot, guestToo) {
  await fakeMatchmaking(context);
  await page.goto(`${base}#/online`);
  await page.getByLabel('Your name').fill('Hana');
  await page.getByRole('button', { name: 'Create a room' }).click();
  await page.locator('.net-code').waitFor();
  if (!guestToo) return;
  const code = (await page.locator('.net-code').innerText()).trim();
  const guest = await context.newPage();
  await guest.goto(`${base}#/online/${code}`);
  await guest.getByLabel('Your name').fill(LONG);
  await guest.getByRole('button', { name: 'Join room' }).click();
  await guest.getByText('Waiting for the host to start.').waitFor();
  await shoot('online-guest', guest);
  return guest;
}

async function openCopy(page) {
  await page.locator('.cards-slab').first().click();
  await page.getByRole('button', { name: 'Make a copy to edit' }).click();
  await page.locator('.cards-section .cv-hand').first().waitFor();
}

/** A lesson opened at one of its steps, as if the learner had left off there. */
const lesson = (id, step, steps) => ({ hash: `#/learn/${id}`, storage: [store('tutorial', { version: 1, done: ['tiles'], resume: { lesson: id, step } })], steps });
async function quickCheck(page) {
  await page.getByRole('button', { name: 'Next', exact: true }).click();
  await page.locator('.tut-option').first().waitFor();
}
async function answer(page) {
  for (const option of await page.locator('.tut-option').all()) if (await option.isEnabled()) await option.click();
}

/** name: { hash, storage, before, steps } */
const SCREENS = {
  home: { hash: '#/' },
  'new-bots': { hash: '#/new' },
  'new-bots-each': { hash: '#/new', storage: [store('newGame', { perBot: true })], steps: (page) => page.locator('summary').click() },
  'new-party': { hash: '#/new/party', storage: [store('newGame', PARTY)] },
  settings: { hash: '#/settings', storage: [store('settings', { playerName: LONG })] },
  'settings-large': { hash: '#/settings', storage: [store('settings', { largeTiles: true })] },
  'settings-confirm': {
    hash: '#/settings', optional: true,
    steps: async (page) => {
      await page.getByRole('button', { name: /Erase everything/ }).click();
      await page.waitForSelector('dialog[open]', { timeout: 1500 });
    },
  },
  'stats-empty': { hash: '#/stats' },
  stats: { hash: '#/stats', storage: [store('stats', STATS)] },
  rules: { hash: '#/rules' },
  'rules-open': { hash: '#/rules', steps: (page) => page.evaluate(() => document.querySelectorAll('details').forEach((d) => { d.open = true; })) },
  online: { hash: '#/online' },
  'online-invited': { hash: '#/online/KTRMN', storage: [store('net', { name: 'Hana', rooms: [{ code: 'BCDFG', token: 'abcdefghijklmnop', at: 1 }] })] },
  'online-error': {
    hash: '#/online/KTRMN', storage: [store('net', { name: 'Hana', rooms: [] })],
    steps: async (page, context) => {
      await fakeMatchmaking(context);
      await page.reload();
      await page.getByRole('button', { name: 'Join room' }).click();
      await page.getByRole('alert').waitFor();
    },
  },
  'online-host': { steps: (page, context, shoot) => room(page, context, shoot, false) },
  'online-room': {
    steps: async (page, context, shoot) => {
      const guest = await room(page, context, shoot, true);
      await page.bringToFront();
      await page.waitForTimeout(400);
      await shoot('online-room', page);
      await page.getByRole('button', { name: 'Start game' }).click();
      await guest.locator('[data-anchor=rack]').waitFor();
      await page.close({ runBeforeUnload: false });
      await guest.bringToFront();
      await guest.getByRole('alertdialog').waitFor({ timeout: 40_000 });
      await shoot('online-ended', guest);
    },
    silent: true,
  },
  lessons: { hash: '#/learn' },
  'lessons-some': { hash: '#/learn', storage: [store('tutorial', { version: 1, done: ['tiles', 'card', 'goal'], resume: { lesson: 'charleston', step: 4 } })] },
  'lesson-tile': lesson('tiles', 2),
  'lesson-card': lesson('card', 1),
  'lesson-notes': lesson('card', 3),
  'lesson-legend': lesson('card', 6),
  'lesson-groups': lesson('goal', 2),
  'lesson-examples': lesson('jokers', 0),
  'lesson-pay': lesson('scoring', 1),
  'lesson-coach': lesson('strategy', 9),
  'lesson-table': lesson('charleston', 4, (page) => page.waitForTimeout(700)),
  'lesson-hand': lesson('scoring', 5, (page) => page.waitForTimeout(700)),
  'lesson-call': lesson('calling', 1, (page) => page.waitForTimeout(900)),
  'lesson-check': lesson('goal', 5, quickCheck),
  'lesson-answer': lesson('goal', 5, async (page) => {
    await quickCheck(page);
    await answer(page);
  }),
  'lesson-done': lesson('goal', 5, async (page) => {
    await quickCheck(page);
    while (await page.locator('.tut-option').count()) {
      await answer(page);
      await page.locator('.app-dock .is-primary').click();
    }
  }),
  coach: {
    hash: '#/new', storage: [store('settings', { coach: true }), store('newGame', { coach: true })],
    steps: async (page) => {
      await page.getByRole('button', { name: 'Deal the tiles' }).click();
      await page.locator('[data-anchor=rack] [data-tile-id]').first().waitFor();
      await page.waitForTimeout(1500);
      await page.locator('.tut-coach-line').click();
    },
  },
  cards: { hash: '#/cards' },
  'card-menu': { hash: '#/cards', steps: (page) => page.locator('.cards-slab').first().click() },
  'card-import': { hash: '#/cards', steps: (page) => page.getByRole('button', { name: 'Import' }).click() },
  'card-editor': { hash: '#/cards', steps: openCopy },
  'card-hand': {
    hash: '#/cards',
    steps: async (page) => {
      await openCopy(page);
      await page.locator('.cards-section .cv-hand').first().click();
      await page.locator('.cards-keys').first().waitFor();
    },
  },
  'card-hand-group': {
    hash: '#/cards',
    steps: async (page) => {
      await openCopy(page);
      await page.locator('.cards-section .cv-hand').first().click();
      await page.locator('.cards-group').last().click();
    },
  },
  'card-hand-menu': {
    hash: '#/cards',
    steps: async (page) => {
      await openCopy(page);
      await page.locator('.cards-section .cv-hand').first().click();
      await page.getByRole('button', { name: 'More for this hand' }).click();
    },
  },
  'card-editor-menu': {
    hash: '#/cards',
    steps: async (page) => {
      await openCopy(page);
      await page.getByRole('button', { name: 'Card menu' }).click();
    },
  },
  'card-view': {
    hash: '#/cards',
    steps: async (page) => {
      await page.locator('.cards-slab').first().click();
      await page.getByRole('button', { name: 'Look at the card' }).click();
    },
  },
  'card-share': {
    hash: '#/cards',
    steps: async (page) => {
      await page.locator('.cards-slab').first().click();
      await page.getByRole('button', { name: 'Share' }).click();
    },
  },
  'card-hand-new': {
    hash: '#/cards',
    steps: async (page) => {
      await page.getByRole('button', { name: 'Type in a card' }).click();
      await page.locator('.cards-add').first().click();
      await page.locator('.cards-keys').first().waitFor();
    },
  },
  'card-in-game': {
    hash: '#/new',
    steps: async (page) => {
      await page.getByRole('button', { name: 'Deal the tiles' }).click();
      await page.locator('[data-anchor=rack] [data-tile-id]').first().waitFor();
      await page.waitForTimeout(1200);
      await page.getByRole('button', { name: 'Card', exact: true }).click();
      await page.waitForSelector('dialog[open]');
    },
  },
  'new-confirm': {
    hash: '#/new',
    steps: async (page) => {
      const deal = () => page.getByRole('button', { name: 'Deal the tiles' }).click();
      const rack = () => page.locator('[data-anchor=rack] [data-tile-id]').first().waitFor();
      await deal();
      await rack();
      await page.waitForTimeout(1200);
      await page.goto(`${base}#/new`);
      await deal();
      await page.getByRole('button', { name: 'Keep it' }).click();
      await deal();
      await page.getByRole('button', { name: 'New game' }).click();
      await rack();
      await page.waitForTimeout(1200);
      await page.goto(`${base}#/settings`);
      await page.getByRole('button', { name: 'Delete game in progress' }).click();
      await page.getByRole('button', { name: 'Delete', exact: true }).click();
      await page.getByText('Game deleted.').waitFor();
      await page.goto(`${base}#/new`);
      await deal(); // no question this time
      await rack();
      await page.waitForTimeout(1200);
      await page.goto(`${base}#/new`);
      await deal();
      await page.waitForSelector('dialog[open]');
    },
  },
  update: {
    hash: '#/',
    init: () => {
      const worker = { postMessage() {} };
      Object.defineProperty(navigator, 'serviceWorker', {
        value: { controller: {}, addEventListener() {}, register: async () => ({ waiting: worker, addEventListener() {}, update: async () => {} }) },
      });
    },
  },
  error: { hash: '#/stats', storage: [store('stats', STATS)], noisy: true, init: () => { Date.prototype.toLocaleDateString = () => { throw new Error('Example of a crash'); }; } },
};

/** Sideways scrolling, targets under 44 px and text under 12 px. */
const problems = (page) =>
  page.evaluate(() => {
    const found = new Set();
    const root = document.querySelector('dialog[open]') ?? document;
    const width = document.documentElement.clientWidth;
    // A dialog that something hidden has pushed out of place.
    if (root !== document && (root.scrollTop || root.scrollHeight > root.clientHeight + 1)) found.add('the dialog itself scrolls');
    if (document.documentElement.scrollWidth > width) found.add(`page is ${document.documentElement.scrollWidth}px wide`);
    for (const element of root.querySelectorAll('button, a[href], input, select, summary')) {
      const box = (element.closest('label') ?? element).getBoundingClientRect();
      if (!box.width || element.closest('p, li > a, .cards-jump, .cv-filters')) continue;
      const name = (element.getAttribute('aria-label') ?? element.textContent ?? '').trim().slice(0, 30) || element.className;
      if (box.width < 43.5 || box.height < 43.5) found.add(`small: ${name} ${Math.round(box.width)}x${Math.round(box.height)}`);
      if (box.right > width + 1 || box.left < -1) found.add(`off the side: ${name}`);
    }
    for (const element of (root.body ?? root).querySelectorAll('*')) {
      const text = [...element.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim());
      if (!text || !element.getBoundingClientRect().width) continue;
      const style = getComputedStyle(element);
      if (parseFloat(style.fontSize) < 12) found.add(`text ${style.fontSize}: ${element.textContent.slice(0, 30)}`);
      if (element.scrollWidth > element.clientWidth + 1 && element.clientWidth && style.textOverflow !== 'ellipsis' && style.display !== 'inline')
        if (!element.closest('.ui-sr')) found.add(`spills: ${element.textContent.slice(0, 30)}`);
    }
    return [...found];
  });

const browser = await chromium.launch({ channel: 'msedge', headless: true });
const watchdog = setTimeout(() => void browser.close(), 220_000);
try {
  for (const size of sizes) {
    const [width, height] = size.split('x').map(Number);
    for (const theme of themes) {
      const taken = [];
      const context = async () => {
        const made = await browser.newContext({ viewport: { width, height }, hasTouch: true, isMobile: true, colorScheme: theme, reducedMotion: 'reduce' });
        made.setDefaultTimeout(10_000);
        return made;
      };
      const shoot = async (name, page) => {
        await page.evaluate(() => document.fonts.ready);
        await page.waitForTimeout(250);
        const file = path.join(out, `${name}-${size}-${theme}.${jpg ? 'jpg' : 'png'}`);
        await page.screenshot({ path: file, fullPage: full, ...(jpg && { type: 'jpeg', quality: 72 }) });
        taken.push([name, file]);
        for (const problem of await problems(page)) console.log(`${name} ${size} ${theme}: ${problem}`);
      };
      for (const [name, screen] of Object.entries(SCREENS)) {
        if (only.length && !only.includes(name)) continue;
        const own = await context();
        try {
          const page = await own.newPage();
          if (!screen.noisy) page.on('pageerror', (e) => console.log(`${name}: PAGE ERROR ${e.message}`));
          if (screen.init) await page.addInitScript(screen.init);
          // Only into an empty store, so that a reload keeps what the page wrote.
          await page.addInitScript((items) => { if (!localStorage.length) for (const [key, value] of items) localStorage.setItem(key, value); }, screen.storage ?? []);
          if (screen.hash) await page.goto(base + screen.hash);
          await page.waitForTimeout(250);
          await screen.steps?.(page, own, shoot);
          if (!screen.silent) await shoot(name, page);
        } catch (error) {
          if (!screen.optional) console.log(`${name} ${size} ${theme}: FAILED ${error.message.split('\n')[0]}`);
        }
        await own.close();
      }
      if (sheet && taken.length) {
        const page = await browser.newPage({ viewport: { width: taken.length * (width + 12), height } });
        const picture = ([name, file]) => `<img alt="${name}" src="data:image/${jpg ? 'jpeg' : 'png'};base64,${readFileSync(file).toString('base64')}" style="width:${width}px;margin-right:12px">`;
        await page.setContent(`<body style="margin:0;background:#888;display:flex;align-items:flex-start">${taken.map(picture).join('')}</body>`);
        writeFileSync(path.join(out, `sheet-${size}-${theme}.png`), await page.screenshot({ fullPage: true }));
        await page.close();
      }
    }
  }
} finally {
  clearTimeout(watchdog);
  await browser.close().catch(() => {});
  server.close();
}
