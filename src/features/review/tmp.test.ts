import { it } from 'vitest';
import { kindOf } from '../../core';
import { analyse } from './analyse';
import type { Review } from './types';
import { botGame } from './testing/botGames';
it('dist', { timeout: 3e6 }, () => {
  const L = ['expert','intermediate','beginner'] as const;
  for (const level of L) {
    const acc: number[] = []; const counts: Record<string, number> = {}; const parts: Record<string, number[]> = {};
    const N = 12; let ms = 0;
    for (let g=0; g<N; g++) {
      const r = botGame(`cal${g}`, [0,1,2,3].map((s)=> s===g%4 ? level : L[(s+g)%3]));
      const t = performance.now();
      const gen = analyse(r, (g%4) as 0); let x = gen.next(); while (!x.done) x = gen.next(); const v = x.value as Review; ms += performance.now()-t;
      acc.push(v.accuracy); for (const [k,n] of Object.entries(v.counts)) counts[k]=(counts[k]??0)+n;
      for (const [k,n] of Object.entries(v.parts)) if (n!==null) (parts[k]??=[]).push(n);
      for (const [i,m] of v.moves.entries()) if (['call','swap','mahjong','blank'].includes(m.kind) || !['best','good'].includes(m.rating)) console.log(`ZZ ${level}${g}.${i} [${m.rating} ${m.loss.toFixed(2)}] ${m.moment}: ${m.did}. ${m.better? '=> '+m.better+'. ':''}${m.why} ${m.outcome??''} {${m.away?.mine}/${m.away?.best}} wall ${m.view.wallCount}`);
 console.log('TT '+v.tips.join('\nTT '));
      if (g<0) {
        console.log(`#### ${level} ${g} ${v.accuracy} ${v.headline} closest ${v.closest?.name} ${v.closest?.away}\n key ${v.key.map(k=>k.move+(k.bad?'-':'+'))}\n${v.tips.map(t=>' * '+t).join('\n')}\n` + (g<3 ? v.moves.map((m,i)=> `${i} [${m.rating} ${m.loss.toFixed(2)}] ${m.moment}: ${m.did}. ${m.better? '=> '+m.better+'. ':''}${m.why} ${m.outcome??''} {${m.away?.mine}/${m.away?.best}} rack ${m.view.rack.map(kindOf).join(' ')}`).join('\n') : ''));
      }
    }
    const avg=(a:number[])=>(a.reduce((x,y)=>x+y,0)/a.length).toFixed(1);
    console.log('SUM', level, avg(acc), acc.join(' '), JSON.stringify(Object.fromEntries(Object.entries(counts).map(([k,n])=>[k,+(n/N).toFixed(1)]))), Object.entries(parts).map(([k,v])=>k+' '+avg(v)).join(' '), (ms/N).toFixed(0)+'ms/game');
  }
});
