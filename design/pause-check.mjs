// Checks that the game never stays paused without a menu on screen: Back with the menu open, and locking the phone in
// pass-and-play. Needs the dev server on :5199 and playwright-core (see shots.mjs). node pause-check.mjs OUTDIR
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT_CORE ?? 'playwright-core');
const b = await chromium.launch({ channel:'msedge', headless:true });
const paused = p => p.evaluate(()=>[...document.querySelectorAll('.ui-toast')].map(e=>e.textContent).join('|'));
try {
  for (const mode of ['bots','party']) {
    const c = await b.newContext({ viewport:{width:390,height:844}, hasTouch:true });
    const p = await c.newPage(); p.setDefaultTimeout(6000); p.setDefaultNavigationTimeout(60000);
    p.on('pageerror', e=>console.log('ERROR', e.message));
    await p.goto('http://localhost:5199/'); await p.waitForSelector('.app-home-menu');
    await p.getByText(mode==='bots'?'Play vs Bots':/Pass/).first().click();
    await p.getByRole('button',{name:/deal|start|play/i}).last().click();
    if (mode==='party') await p.waitForTimeout(600), await p.locator('.tbl-handoff .ui-btn, .tbl-screen .ui-btn.is-primary').first().click();
    await p.waitForSelector('[data-anchor=rack]');
    await p.getByRole('button',{name:/menu/i}).first().click(); await p.waitForSelector('.ui-sheet');
    if (mode==='bots') { await p.goBack(); await p.getByText(/Resume your game|Resume/).first().click(); }
    else {
      await p.evaluate(()=>{ let h=true; Object.defineProperty(document,'hidden',{get:()=>h,configurable:true}); Object.defineProperty(document,'visibilityState',{get:()=>h?'hidden':'visible',configurable:true}); document.dispatchEvent(new Event('visibilitychange')); window.__un=()=>{h=false;document.dispatchEvent(new Event('visibilitychange'));}; });
      await p.waitForTimeout(400); await p.evaluate(()=>window.__un()); await p.waitForTimeout(400);
      await p.screenshot({path:`${process.argv[2]}/pause-cover.png`}); await p.waitForTimeout(500);
      await p.locator('.tbl-screen .ui-btn.is-primary').first().click();
    }
    await p.waitForSelector('[data-anchor=rack]', {state:'attached'}); await p.waitForTimeout(500);
    await p.screenshot({path:`${process.argv[2]}/pause-${mode}.png`});
    const menu = await p.locator('.ui-sheet').count();
    console.log(mode,'menu showing after return:',menu);
    if (menu) await p.locator('.ui-sheet .ui-sheet-foot button').first().click();
    for (const i of [0,3,6]) await p.locator('.tbl-slot button:not(.is-dim)').nth(i).click();
    await p.locator('[data-anchor=pass]').click(); await p.waitForTimeout(500);
    console.log(mode,'toast after pass:', JSON.stringify(await paused(p)), 'phase text:', (await p.locator('.tbl-screen').innerText()).slice(0,90).replace(/\n/g,' / '));
    await c.close();
  }
} finally { await b.close(); }
