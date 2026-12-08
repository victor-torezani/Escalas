// Escala de Trabalho — modelo de otimização (HiGHS) e rotação entre turnos
"use strict";
// ---------- otimizador (HiGHS) ----------
let HIGHS_WASM=null, HIGHS_SRC=null;
async function highsAssets(){ // vendor/highs: highs.js + highs.wasm (highs-js 1.16, MIT)
  if(!HIGHS_WASM){ const [a,b]=await Promise.all([fetch("vendor/highs/highs.js"),fetch("vendor/highs/highs.wasm")]);
    if(!a.ok||!b.ok) throw new Error("não consegui carregar o otimizador (vendor/highs)"); HIGHS_SRC=await a.text(); HIGHS_WASM=new Uint8Array(await b.arrayBuffer()); }
  return {wasm:HIGHS_WASM,src:HIGHS_SRC}; }
const WORKER_TAIL=`;let HS=null;self.onmessage=async ev=>{try{ if(!HS) HS=await Module({instantiateWasm:(imp,cb)=>{WebAssembly.instantiate(ev.data.wasm,imp).then(r=>cb(r.instance));return {};}}); const t0=Date.now(); const r=HS.solve(ev.data.lp,ev.data.opt); const cols={}; for(const k in r.Columns) cols[k]=r.Columns[k].Primal; self.postMessage({ok:true,status:r.Status,obj:r.ObjectiveValue,cols,ms:Date.now()-t0}); }catch(e){ self.postMessage({ok:false,err:String(e&&e.message||e)}); } };`;
async function runHighs(lp,timeLimit){
  const {wasm,src}=await highsAssets(); const opt={time_limit:timeLimit,mip_rel_gap:0.0005,output_flag:false};
  return new Promise((resolve,reject)=>{
    let w; try{ w=new Worker(URL.createObjectURL(new Blob([src+WORKER_TAIL],{type:"text/javascript"}))); }catch(e){ w=null; }
    if(w){ w.onmessage=ev=>{ w.terminate(); ev.data.ok?resolve(ev.data):reject(new Error(ev.data.err)); }; w.onerror=ev=>{ w.terminate(); reject(new Error(ev.message||"erro no worker")); }; w.postMessage({lp,opt,wasm:wasm.slice()}); return; }
    // sem worker: roda na própria página (a tela congela enquanto resolve)
    (async()=>{ const M=new Function(src+";return Module;")(); const HS=await M({instantiateWasm:(imp,cb)=>{WebAssembly.instantiate(wasm.slice(),imp).then(r=>cb(r.instance));return {};}}); const r=HS.solve(lp,opt); const cols={}; for(const k in r.Columns) cols[k]=r.Columns[k].Primal; return {ok:true,status:r.Status,obj:r.ObjectiveValue,cols}; })().then(resolve,reject);
  });
}
const normName=s=>String(s||"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().trim();
function companyTeams(tid){ const c=compOf(state.teams.find(x=>x.id===tid)); return teamsOrdered().filter(x=>compOf(x)===c&&teamPositions(x.id).length); }
function teamShiftKind(t){ const n=normName(t?.name); return /noite|noturno/.test(n)?"N":/dia|manha|tarde|diurno/.test(n)?"D":""; }
const ROT_SAME_UNIT=30, ROT_OTHER_UNIT=40, ROT_PERSON=15; // + custo por pessoa emprestada a cada turno: concentra os empréstimos em menos gente // custo por dia emprestado (vaga descoberta = 100): só compensa se cobrir vaga
function buildModel(tid,ws0,W,overwrite,consec,rot){
  const cfg=C(), H=range(ws0,7*W), Hend=H[H.length-1], start=cfg.ruleStart;
  const T=rot?companyTeams(tid).map(x=>x.id):[tid]; if(!T.includes(tid)) T.unshift(tid); const inT=new Set(T);
  const emps=T.flatMap(x=>teamEmployees(x,false)).filter(isRotated), poss=T.flatMap(x=>teamPositions(x)), pids=new Set(poss.map(p=>p.id));
  const posTeam={}; for(const x of T) for(const p of teamPositions(x)) posTeam[p.id]=x;
  const teamOf=id=>state.teams.find(x=>x.id===id);
  let nv=0; const cols=[], bins=[], gens=[], obj=[], rows=[]; const xmeta={};
  const nvar=(kind,ub,cost)=>{ const n="v"+(nv++); if(kind==="b") bins.push(n); else gens.push([n,ub]); if(cost) obj.push([cost,n]); return n; };
  const row=(terms,op,rhs)=>{ if(!terms.length){ return; } rows.push([terms,op,rhs]); };
  const cell={}; // e|d -> {free:bool, works:0/1 const, x:[[name,pid]], nonRest:0/1, block:bool}
  const isFreeCell=(e,d)=>{ const s=stat(e,d), en=entry(e,d);
    if(d<start||s==="NA"||s==="X"||s==="FE"||s==="AF"||s==="FC") return false;
    if(en&&en.l) return false; if(en&&en.at) return false;
    if(en&&!overwrite&&(s==="T"||s==="F")) return false; return true; };
  const covConst={}; const addConst=(d,pid)=>{ if(pid) covConst[d+"|"+pid]=(covConst[d+"|"+pid]||0)+1; };
  for(const e of emps) for(const d of H){
    const s=stat(e,d), en=entry(e,d); const c={free:false,works:0,x:[],nonRest:0,block:s==="FE"||s==="AF",na:s==="NA"};
    if(isFreeCell(e,d)){ c.free=true; const own=(e.positions||[]).filter(p=>pids.has(p));
      own.forEach((p,k)=>{ const n=nvar("b",1,k===0||p===primaryPos(e)?0:1); c.x.push([n,p,e.teamId]); xmeta[n]=[e.id,d,p,e.teamId]; });
      if(rot===2){ const names=new Set((e.positions||[]).map(p=>normName(posById(p)?.name)).filter(Boolean)); const u0=teamOf(e.teamId)?.unitId;
        for(const t2 of T){ if(t2===e.teamId||closureFor(t2,d)?.closed) continue; const cost=teamOf(t2)?.unitId===u0?ROT_SAME_UNIT:ROT_OTHER_UNIT;
          for(const p of teamPositions(t2)){ if(!names.has(normName(p.name))) continue; const n=nvar("b",1,cost+(normName(p.name)===normName(posById(primaryPos(e))?.name)?0:1)); c.x.push([n,p.id,t2]); xmeta[n]=[e.id,d,p.id,t2]; } } }
      if(!c.x.length) c.free=false; }
    if(!c.free){ c.works=s==="T"?1:0; if(s==="FC"||(s==="X"&&!cfg.closedCountsAsRest)) c.nonRest=1;
      const ww=whereWorks(e,d); if(s==="T"&&inT.has(ww)){ addConst(d,en?.p||(ww===e.teamId?primaryPos(e):null)); if(en?.p2) addConst(d,en.p2); } }
    cell[e.id+"|"+d]=c;
  }
  // contribuições fixas de quem não entra no modelo (extras, intermitentes, puxados)
  for(const d of H) for(const t0 of T){ for(const x of state.employees){ if(emps.includes(x)) continue; if(!worksAt(x,d,t0)) continue; const en=entry(x,d); addConst(d,en?.p||(x.teamId===t0?primaryPos(x):null)); if(en?.p2) addConst(d,en.p2); } }
  const workTerms=(e,d)=>{ const c=cell[e.id+"|"+d]; if(c) return {terms:c.x.map(([n])=>[1,n]),k:c.free?0:c.works}; return {terms:[],k:(stat(e,d)==="T")?1:0}; };
  const SL=10000;
  for(const e of emps){
    for(const d of H){ const c=cell[e.id+"|"+d]; if(c.free&&c.x.length>1) row(c.x.map(([n])=>[1,n]),"<=",1); }
    if(rot===2){ const yv={}; for(const d of H){ const c=cell[e.id+"|"+d]; if(!c.free) continue; for(const [n,,t2] of c.x){ if(t2===e.teamId) continue; const y=yv[t2] ||= nvar("b",1,ROT_PERSON); row([[1,n],[-1,y]],"<=",0); } } }
    if(rot===2){ // 11h entre jornadas: não sai da Noite num dia e entra no Dia no seguinte
      const kindAt=(d,k)=>{ const c=cell[e.id+"|"+d]; if(c&&c.free) return {terms:c.x.filter(([,,t2])=>teamShiftKind(teamOf(t2))===k).map(([n])=>[1,n]),k:0};
        return {terms:[],k:stat(e,d)==="T"&&teamShiftKind(teamOf(whereWorks(e,d)))===k?1:0}; };
      for(const d of [addDays(H[0],-1),...H]){ const d2=addDays(d,1); if(d2>Hend) continue; const a=kindAt(d,"N"), b=kindAt(d2,"D");
        if(!a.terms.length&&!b.terms.length) continue; row(a.terms.concat(b.terms),"<=",1-a.k-b.k); } }
    for(let k=0;k<W;k++){ const wd=H.slice(7*k,7*k+7); const cs=wd.map(d=>cell[e.id+"|"+d]);
      if(cs.some(c=>c.block||c.na)||!cs.some(c=>c.free)) continue;
      const req=weekKind(wd[0])==="post"?cfg.restsPerWeek:cfg.preRestsPerWeek;
      let K=0; const terms=[]; for(const d of wd){ const w=workTerms(e,d); terms.push(...w.terms); K+=w.k+cell[e.id+"|"+d].nonRest; }
      const sr=nvar("g",7,SL); row(terms.concat([[-1,sr]]),"<=",7-req-K);
      const ex=nvar("g",7,2); row(terms.map(([c,n])=>[-1,n]).concat([[-1,ex]]),"<=",req-7+K);
      if(consec!=="any"){ const z=nvar("b",1,consec==="require"?500:6); const aT=[[1,z]];
        for(let i=0;i<6;i++){ const a=nvar("b",1,0); for(const d of [wd[i],wd[i+1]]){ const w=workTerms(e,d); if(w.k+cell[e.id+"|"+d].nonRest>0&&!w.terms.length){ row([[1,a]],"<=",0); } else row(w.terms.concat([[1,a]]),"<=",1-w.k); } aT.push([1,a]); }
        row(aT,">=",1); }
    }
    // dias seguidos (com histórico)
    const Cm=cfg.maxConsecutive;
    const Lg=Math.max(6,Cm);
    for(let s0=-Lg; s0<H.length; s0++){ const win=range(addDays(H[0],s0),Lg+1); if(win[win.length-1]<start||win[0]>=start) continue; // cruza a transição: limite legal
      let K=0; const terms=[]; let anyFree=false;
      for(const d of win){ if(d>Hend) continue; if(d<H[0]){ K+=stat(e,d)==="T"?1:0; continue; } const w=workTerms(e,d); terms.push(...w.terms); K+=w.k; if(w.terms.length) anyFree=true; }
      if(anyFree){ const sl=nvar("g",7,SL); row(terms.concat([[-1,sl]]),"<=",Lg-K); } }
    for(let s0=-Cm; s0<H.length; s0++){ const win=range(addDays(H[0],s0),Cm+1); if(win[0]<start) continue; // inteiramente no 5x2
      let K=0; const terms=[]; let anyFree=false;
      for(const d of win){ if(d>Hend) continue; if(d<H[0]){ K+=stat(e,d)==="T"?1:0; continue; } const w=workTerms(e,d); terms.push(...w.terms); K+=w.k; if(w.terms.length) anyFree=true; }
      if(anyFree){ const sl=nvar("g",7,SL); row(terms.concat([[-1,sl]]),"<=",Cm-K); } }
    // domingos
    const N=sunWeeks(e);
    for(const s of H.filter(d=>dow(d)===0)){ if(s<start) continue; let K=0; const terms=[]; let anyFree=false;
      for(let j=0;j<N;j++){ const d=addDays(s,-7*j); if(d<H[0]){ K+=stat(e,d)==="T"?1:0; continue; } const w=workTerms(e,d); terms.push(...w.terms); K+=w.k; if(w.terms.length) anyFree=true; }
      if(anyFree){ const sl=nvar("g",7,SL); row(terms.concat([[-1,sl]]),"<=",N-1-K); } }
  }
  // cobertura
  const byDP={}; for(const n in xmeta){ const [,dd,pp]=xmeta[n]; (byDP[dd+"|"+pp] ||= []).push([1,n]); }
  for(const d of H) for(const p of poss){ const need=demandFor(posTeam[p.id],p.id,d)-(covConst[d+"|"+p.id]||0); if(need<=0) continue;
    const terms=(byDP[d+"|"+p.id]||[]).slice();
    const s=nvar("g",need,100); terms.push([1,s]); row(terms,">=",need); }
  // texto LP
  const fmt=terms=>{ let out="", i=0; for(const [c,n] of terms){ out+=(i&&i%8===0?"\n   ":"")+(c<0?" - ":(i?" + ":" "))+(Math.abs(c)===1?"":Math.abs(c)+" ")+n; i++; } return out; };
  let lp="Minimize\n obj:"+(obj.length?fmt(obj.map(([c,n])=>[c,n])):" 0 v0")+"\nSubject To\n";
  rows.forEach((r,i)=>{ lp+=" c"+i+":"+fmt(r[0])+" "+r[1]+" "+r[2]+"\n"; });
  lp+="Bounds\n"; for(const [n,ub] of gens) lp+=" 0 <= "+n+" <= "+ub+"\n";
  if(gens.length) lp+="General\n"+gens.map(([n])=>" "+n).join("\n")+"\n";
  if(bins.length) lp+="Binary\n"+bins.map(n=>" "+n).join("\n")+"\n";
  lp+="End\n";
  return {lp,xmeta,cell,emps,H,nv,T};
}
async function generateOptimal(tid,ws0,W,overwrite,consec,timeLimit,onTick,rot){
  const m=buildModel(tid,ws0,W,overwrite,consec,rot);
  const t0=performance.now(); const tick=setInterval(()=>onTick&&onTick(Math.round((performance.now()-t0)/1000)),500);
  let r; try{ r=await runHighs(m.lp,timeLimit); } finally{ clearInterval(tick); }
  if(!r.cols||!Object.keys(r.cols).length) throw new Error("O otimizador não retornou solução ("+r.status+").");
  const loans=[];
  for(const e of m.emps) for(const d of m.H){ const c=m.cell[e.id+"|"+d]; if(!c.free) continue;
    const chosen=c.x.find(([n])=>(r.cols[n]||0)>0.5);
    const ne=chosen?{s:"T",p:chosen[1],g:1}:{s:"F",g:1}; if(chosen&&chosen[2]!==e.teamId){ ne.at=chosen[2]; loans.push({eid:e.id,d,to:chosen[2],p:chosen[1]}); }
    (state.schedule[d] ||= {})[e.id]=ne; }
  invalidate();
  return {status:r.status,ms:Math.round(performance.now()-t0),vars:m.nv,teams:m.T,loans};
}
