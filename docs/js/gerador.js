// Escala de Trabalho — gerador rápido (heurístico)
"use strict";
// ---------- gerador ----------
function matchDay(tid,d,workers){
  // slots por posição; emparelhamento máximo preferindo posição principal
  const slots=[]; for(const p of teamPositions(tid)){const n=demandFor(tid,p.id,d);for(let i=0;i<n;i++)slots.push(p.id);}
  const matchSlot=new Array(slots.length).fill(-1), matchW=new Array(workers.length).fill(-1);
  const tryAug=(w,seen,primaryOnly)=>{
    const e=workers[w]; const allowed=primaryOnly?[primaryPos(e)]:(e.positions||[]);
    for(let s=0;s<slots.length;s++){ if(seen[s]||!allowed.includes(slots[s])) continue; seen[s]=1;
      if(matchSlot[s]<0||tryAug(matchSlot[s],seen,primaryOnly)){matchSlot[s]=w;matchW[w]=s;return true;} }
    return false;
  };
  for(let w=0;w<workers.length;w++) tryAug(w,new Array(slots.length).fill(0),true);
  for(let w=0;w<workers.length;w++) if(matchW[w]<0) tryAug(w,new Array(slots.length).fill(0),false);
  const assign=workers.map((e,w)=>matchW[w]>=0?slots[matchW[w]]:primaryPos(e));
  const deficit=matchSlot.filter(x=>x<0).length;
  return {assign,deficit,slots:slots.length};
}
function generate(tid,ws0,nWeeks,overwrite,consec){
  const cfg=C(); const log=[];
  const emps=teamEmployees(tid,false).filter(isRotated);
  const extras=teamEmployees(tid,false).filter(isManual);
  for(let w=0;w<nWeeks;w++){
    const ws=addDays(ws0,w*7), wd=range(ws,7);
    // células fixas
    const fixed={}, free={};
    for(const e of emps){
      fixed[e.id]={}; free[e.id]=[];
      wd.forEach((d,i)=>{
        const s=stat(e,d), en=entry(e,d);
        if(d<cfg.ruleStart||s==="NA"||s==="X"||s==="FE"||s==="AF"||s==="FC"||(en&&en.l)||(en&&en.at&&en.at!==tid)||(en&&!overwrite&&(s==="T"||s==="F"))) fixed[e.id][i]=s;
        else free[e.id].push(i);
      });
    }
    const req=weekKind(ws)==="post"?cfg.restsPerWeek:cfg.preRestsPerWeek;
    // candidatos
    const cands={}, extraNeed={};
    for(const e of emps){
      const fr=free[e.id]; const fixedRests=Object.values(fixed[e.id]).filter(isRest).length;
      const blocked=Object.values(fixed[e.id]).some(s=>s==="FE"||s==="AF");
      const need=blocked?0:Math.max(0,Math.min(req-fixedRests,fr.length));
      // combinações com o mínimo de folgas e, como reserva, com uma folga a mais
      const combos=(k)=>{const res=[];const rec=(st,acc)=>{if(acc.length===k){res.push(acc.slice());return;}for(let i=st;i<fr.length;i++){acc.push(fr[i]);rec(i+1,acc);acc.pop();}};rec(0,[]);return res;};
      let list=blocked?[[]]:combos(need);
      if(!blocked&&need+1<=fr.length&&need+1<=3) list=list.concat(combos(need+1));
      cands[e.id]=list.length?list:[[]];
      extraNeed[e.id]=need;
    }
    // contexto: dias anteriores trabalhados em sequência, domingos seguidos trabalhados
    const prevRun={}, sunStreak={};
    for(const e of emps){
      let r=0; for(let d=addDays(ws,-1); r<20; d=addDays(d,-1)){ if(stat(e,d)==="T") r++; else break; } prevRun[e.id]=r;
      let k=0; for(let d=addDays(ws,-((dow(ws)+7)%7||7)); k<10; d=addDays(d,-7)){ if(dow(d)!==0) break; if(stat(e,d)==="T") k++; else break; }
      sunStreak[e.id]=k;
    }
    const sunIdx=wd.findIndex(d=>dow(d)===0);
    const choice={};
    const restSet=e=>{const s=new Set(); for(const [i,v] of Object.entries(fixed[e.id])) if(isRest(v)) s.add(+i); for(const i of (choice[e.id]||[])) s.add(i); return s;};
    const worksOn=(e,i)=>{ const f=fixed[e.id][i]; if(f!==undefined) return f==="T"; return !(choice[e.id]||[]).includes(i); };
    const others=d=>extras.filter(x=>worksAt(x,d,tid)).concat(state.employees.filter(x=>x.teamId!==tid&&entry(x,d)?.at===tid&&worksAt(x,d,tid)));
    const away=(e,d)=>{const en=entry(e,d); return !!(en&&en.at&&en.at!==tid);};
    const weekDeficit=()=>{ let tot=0; wd.forEach((d,i)=>{ const ws_=emps.filter(e=>worksOn(e,i)&&!away(e,d)).concat(others(d)); tot+=matchDay(tid,d,ws_).deficit; }); return tot; };
    const penalty=(e,c)=>{
      let p=c.length>extraNeed[e.id]?60:0; const rs=new Set([...Object.entries(fixed[e.id]).filter(([i,v])=>isRest(v)).map(([i])=>+i),...c]);
      // sequência
      let run=prevRun[e.id], over=0; for(let i=0;i<7;i++){ const works=fixed[e.id][i]!==undefined?fixed[e.id][i]==="T":!rs.has(i); if(works){run++; const st=addDays(ws,i-run+1); const lim=st<cfg.ruleStart?Math.max(6,cfg.maxConsecutive):cfg.maxConsecutive; if(run>lim) over=Math.max(over,run-lim);} else run=0; }
      if(over) p+=1000*over;
      if(run>=cfg.maxConsecutive) p+=40; // termina a semana no limite
      // domingo
      if(sunIdx>=0){ const N=sunWeeks(e); const restSun=rs.has(sunIdx)||(fixed[e.id][sunIdx]!==undefined&&fixed[e.id][sunIdx]!=="T");
        if(!restSun&&sunStreak[e.id]>=N-1) p+=1000;
        if(restSun) p-=3*sunStreak[e.id];
      }
      // folgas seguidas
      if(c.length>=2){ const s=[...rs].sort((a,b)=>a-b); let adj=false; for(let i=1;i<s.length;i++) if(s[i]===s[i-1]+1) adj=true;
        if(!adj){ if(consec==="require") p+=500; else if(consec==="prefer") p+=6; } }
      return p;
    };
    const pick=e=>{
      let best=null,bestScore=Infinity;
      for(const c of cands[e.id]){ choice[e.id]=c; const sc=penalty(e,c)+10*weekDeficit(); if(sc<bestScore){bestScore=sc;best=c;} }
      choice[e.id]=best||[];
    };
    const order=[...emps].sort((a,b)=>(sunStreak[b.id]>=sunWeeks(b)-1)-(sunStreak[a.id]>=sunWeeks(a)-1)||prevRun[b.id]-prevRun[a.id]||(a.positions||[]).length-(b.positions||[]).length);
    // início: ninguém folga (para ver a demanda real), depois escolhe um a um, depois melhora
    for(const e of emps) choice[e.id]=[];
    for(const e of order) pick(e);
    for(let pass=0;pass<3;pass++) for(const e of order) pick(e);
    // grava
    wd.forEach((d,i)=>{
      const workers=[];
      for(const e of emps){ if(fixed[e.id][i]!==undefined) continue;
        state.schedule[d] ||= {};
        if((choice[e.id]||[]).includes(i)) state.schedule[d][e.id]={s:"F",g:1};
        else { state.schedule[d][e.id]={s:"T",g:1}; }
      }
      // posições do dia (todos que trabalham; mantém posições travadas/fixas)
      const all=emps.filter(e=>worksAt(e,d,tid)).concat(others(d));
      const mov=all.filter(e=>{const en=entry(e,d);return !(en&&(en.l||(!overwrite&&!en.g&&en.p)));});
      const pinned=all.filter(e=>!mov.includes(e));
      // considera fixos como já alocados: reduz demanda temporariamente
      const saved={};
      for(const e of pinned){ for(const pid of [entry(e,d)?.p||primaryPos(e),entry(e,d)?.p2].filter(Boolean)){ const k=d+"|"+pid; if(!(k in saved)) saved[k]=state.demandOverrides[k]; state.demandOverrides[k]=Math.max(0,demandFor(tid,pid,d)-1); } }
      const m=matchDay(tid,d,mov);
      for(const k in saved){ if(saved[k]===undefined) delete state.demandOverrides[k]; else state.demandOverrides[k]=saved[k]; }
      mov.forEach((e,j)=>{ const en=state.schedule[d][e.id]; if(en) en.p=m.assign[j]; });
    });
    invalidate();
    const def=wd.map(d=>({d,short:coverage(tid,d).filter(c=>c.need>c.have)}));
    log.push({ws,def});
  }
  return log;
}
