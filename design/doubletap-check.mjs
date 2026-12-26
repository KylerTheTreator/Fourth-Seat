// double taps must not press the button that has just appeared
// Dev server on :5199; see shots.mjs for PLAYWRIGHT_CORE.
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT_CORE ?? 'playwright-core');
const b = await chromium.launch({ channel:'msedge', headless:true });
try { const p = await b.newPage({viewport:{width:390,height:844},hasTouch:true}); p.setDefaultTimeout(5000); p.on('pageerror',e=>console.log('ERR',e.message));
 const st=()=>p.evaluate(()=>{const s=window.client.getSnapshot();return `${(s.view??s.table).phase.type} viewer=${s.viewer} handoff=${s.handoff?.player} prompt=${!!s.claimPrompt}`});
 const dbl=async(sel)=>{const box=await p.locator(sel).first().boundingBox(); const x=box.x+box.width/2,y=box.y+box.height/2; await p.touchscreen.tap(x,y); await p.waitForTimeout(110); await p.touchscreen.tap(x,y); await p.waitForTimeout(60);};
 await p.goto('http://localhost:5199/design/gallery.html?state=live&speed=normal&seed=party1&people=2'); await p.waitForSelector('.tbl');
 const ready=async()=>{await p.waitForTimeout(500); await p.locator('.tbl-handoff .ui-btn').click(); await p.waitForTimeout(500);};
 for (let turn=0; turn<60; turn++) {
  const s=await st(); if (s.startsWith('gameOver')) break;
  if (/handoff=\d/.test(s)) { await ready(); continue; }
  if (await p.locator('[data-anchor=pass]').count()) { for (const i of [0,2,4]) await p.locator('.tbl-slot button:not(.is-dim)').nth(i).click(); await dbl('[data-anchor=pass]'); console.log('double pass ->', await st()); }
  else if (await p.locator('[data-anchor=vote-continue]').count()) { await dbl('[data-anchor=vote-stop]'); console.log('double vote ->', await st()); }
  else if (await p.locator('[data-anchor=courtesy]').count()) { await dbl('[data-anchor=courtesy]'); console.log('double courtesy ->', await st()); }
  else if (await p.locator('[data-anchor=discard]').count()) { await p.locator('.tbl-slot button').first().click(); await dbl('[data-anchor=discard]'); console.log('double discard ->', await st()); break; }
  else await p.waitForTimeout(700);
 }
 // the Draw button never flashes with autoDraw
 await p.goto('http://localhost:5199/design/gallery.html?state=live&speed=normal&seed=a'); await p.waitForSelector('.tbl');
 await p.evaluate(()=>{window.__draw=0; new MutationObserver(()=>{ if(document.querySelector('[data-anchor=draw]')||/Tap Draw/.test(document.body.innerText)) window.__draw++; }).observe(document.body,{subtree:true,childList:true,characterData:true}); window.client.setSpeed('instant');});
 let turns=0;
 for (let i=0;i<150&&turns<6;i++) { await p.waitForTimeout(450);
  if (await p.locator('[data-anchor=pass]:enabled, [data-anchor=pass]').count()) { for (const j of [0,2,4]) await p.locator('.tbl-slot button:not(.is-dim)').nth(j).click().catch(()=>{}); await p.locator('[data-anchor=pass]').click().catch(()=>{}); }
  else if (await p.locator('[data-anchor=vote-stop]').count()) await p.locator('[data-anchor=vote-stop]').click();
  else if (await p.locator('[data-anchor=courtesy]').count()) await p.locator('[data-anchor=courtesy]').click();
  else if (await p.locator('.ui-sheet .ui-sheet-foot button').count()) await p.locator('.ui-sheet .ui-sheet-foot button').last().click();
  else if (await p.locator('[data-anchor=claim-pass]').count()) await p.locator('[data-anchor=claim-pass]').click().catch(()=>{});
  else if ((await st()).startsWith('turn')&&await p.locator('[data-anchor=discard]').count()) { await p.locator('.tbl-slot button').nth(3).click().catch(()=>{}); if (await p.locator('[data-anchor=discard]').isEnabled().catch(()=>false)) { await p.locator('[data-anchor=discard]').click(); turns++; } } }
 console.log('own turns',turns,'draw flashes',await p.evaluate(()=>window.__draw));
} finally { await b.close(); }
