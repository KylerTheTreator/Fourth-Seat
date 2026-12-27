import { it } from 'vitest';
import { analyse } from './analyse';
import type { Review } from './types';
import { botGame } from './testing/botGames';
const OPP = ['expert','intermediate','beginner'] as const;
it('dist', { timeout: 3e6 }, () => {
  for (const level of ['random','beginner','intermediate','expert'] as const) {
    const N = 30; const acc: number[] = []; const t: Record<string, Record<string, number>> = {}; const top=[];
    for (let g=0; g<N; g++) {
      const c = g%4 as 0;
      const r = botGame(`cal${g}`, [0,1,2,3].map((s)=> s===c ? level : OPP[(s+g)%3]));
      const gen = analyse(r, c); let x = gen.next(); while (!x.done) x = gen.next(); const v = x.value as Review;
      acc.push(v.accuracy);
      for (const m of v.moves) { (t[m.kind] ??= {})[m.rating] = (t[m.kind][m.rating] ?? 0)+1; if (level==='random'&&g<6) top.push(`${m.kind} ${m.rating} ${m.loss.toFixed(3)} away ${m.away?.mine}/${m.away?.best} ${m.why.slice(0,150)}`); }
    }
    const all: Record<string,number> = {}; let n=0;
    for (const k of Object.keys(t)) for (const [r,c] of Object.entries(t[k])) { all[r]=(all[r]??0)+c; n+=c; }
    console.log('SUM', level, (acc.reduce((a,b)=>a+b,0)/N).toFixed(1), 'sd range', Math.min(...acc), Math.max(...acc), 'moves/game', (n/N).toFixed(1), Object.entries(all).map(([k,c])=>`${k} ${(100*c/n).toFixed(0)}%`).join(' '));
    for (const k of Object.keys(t)) console.log('  K', k, JSON.stringify(t[k]));
    if (top.length) console.log(top.map(x=>'T '+x).join('\n'));
  }
});
