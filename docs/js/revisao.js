// Escala de Trabalho — revisão de propostas e diagnóstico
"use strict";
// ---------- travar e revisar proposta ----------
function toggleLock(eid,d){ const day=(state.schedule[d] ||= {}); const en=day[eid];
  if(en){ if(en.l) delete en.l; else en.l=1; if(!en.s&&!en.l) delete day[eid]; } else day[eid]={s:"",l:1};
  if(!Object.keys(day).length) delete state.schedule[d]; changed(); }
function cellLabel(en,e){ if(!en||!en.s) return "vazio"; if(en.s==="T"){ const p=posById(en.p||primaryPos(e)); const tt=en.at&&en.at!==e.teamId?state.teams.find(x=>x.id===en.at):null; return (p?.short||"T")+(en.p2?"+"+(posById(en.p2)?.short||""):"")+(tt?" em "+(unitOf(tt)?.name||"")+" "+tt.name:""); } return {F:"F",FC:"FC",FE:"FÉR",AF:"AF"}[en.s]||en.s; }
function staffCount(tid,d){ let n=0; for(const e of teamEmployees(tid,true).concat(state.employees.filter(x=>x.teamId!==tid&&entry(x,d)?.at===tid))) if(worksAt(e,d,tid)) n++; return n; }
function needCount(tid,d){ return teamPositions(tid).reduce((s,p)=>s+demandFor(tid,p.id,d),0); }
function hoursPerDay(d){ return d<C().ruleStart?44/6:(C().use8h24?8.4:8); } // jornada contratual média por dia trabalhado
function fmtH(x){ return Math.round(x).toLocaleString("pt-BR"); }
function weekTotals(tid,w){ let pd=0,need=0,hh=0,hn=0; for(const d of range(w,7)){ const s=staffCount(tid,d), n=needCount(tid,d), k=hoursPerDay(d); pd+=s; need+=n; hh+=s*k; hn+=n*k; } return {pd,need,hh,hn}; }
function periodMetrics(tid,ws,end){ invalidate(); const ds=range(ws,diff(ws,end)+1); let sh=0; for(const d of ds) for(const c of coverage(tid,d)) sh+=Math.max(0,c.need-c.have);
  const L=issues().list.filter(i=>i.dates.some(d=>d>=ws&&d<=end)); let pd=0,hh=0; for(const d of ds){ const s=staffCount(tid,d); pd+=s; hh+=s*hoursPerDay(d); }
  return {sh,err:L.filter(i=>i.sev==="erro").length,sep:L.filter(i=>i.type==="separadas").length,pd,hh}; }
function startReview(tid,ws,end,before,tids){
  tids=tids&&tids.length?tids:[tid]; const inT=new Set(tids);
  const after=state.schedule; const changes={};
  for(const d of range(ws,diff(ws,end)+1)) for(const e of state.employees){ const a=before[d]?.[e.id], b=after[d]?.[e.id];
    if(!inT.has(e.teamId)&&!inT.has(a?.at)&&!inT.has(b?.at)) continue;
    const la=cellLabel(a,e), lb=cellLabel(b,e); if(la!==lb) changes[e.id+"|"+d]={from:la,to:lb,eid:e.id,d}; }
  const sum=()=>{ const ms=tids.map(x=>periodMetrics(x,ws,end)); return ms.reduce((o,m)=>{ for(const k in m) o[k]=(o[k]||0)+m[k]; return o; },{}); };
  const mAfter=sum(); state.schedule=before; const mBefore=sum(); state.schedule=after; invalidate();
  ui.pending={tid,tids,ws,end,before,after,changes,mBefore,mAfter}; ui.showBefore=false; renderReview(); return Object.keys(changes).length;
}
function refreshDiag(why){
  const out=document.getElementById("diagOut"), btn=document.getElementById("diagBtn"); if(!out||!btn) return;
  btn.textContent=ui.diagOpen?"Fechar sugestões":"Como fechar a conta? (sugestões)";
  if(!ui.diagOpen){ out.innerHTML=""; return; }
  const ws=document.getElementById("gWeek").value,n=+document.getElementById("gWeeks").value;
  const when=new Date().toLocaleTimeString("pt-BR",{hour:"2-digit",minute:"2-digit",second:"2-digit"});
  const base=ui.pending?(ui.showBefore?"escala ANTES da proposta":"proposta em revisão"):"escala salva";
  out.innerHTML=`<div class="row small" style="justify-content:space-between;margin-bottom:-6px"><span class="badge b-info">Atualizado às ${when}${why?" — "+esc(why):""} · base: ${base}</span><a href="#" data-diagclose="1">fechar ✕</a></div>`+diagnose(team().id,ws,n);
}
function renderReview(){ const bar=document.getElementById("reviewBar"); const P=ui.pending;
  if(!P){ bar.classList.add("hidden"); bar.innerHTML=""; return; }
  const n=Object.keys(P.changes).length, m=(a,b,lbl,better)=>`<span class="met">${lbl}: <b>${a}</b> → <b style="color:${b===a?"inherit":(better(b,a)?"var(--success)":"var(--danger)")}">${b}</b></span>`;
  bar.classList.remove("hidden");
  bar.innerHTML=`<div style="display:flex;gap:16px;align-items:center;justify-content:space-between;flex-wrap:wrap">
    <div style="min-width:0;flex:1"><div><b>Proposta em revisão</b> <span class="small">${P.tids&&P.tids.length>1?esc(compOf(state.teams.find(x=>x.id===P.tid))?.name||"")+" · "+P.tids.length+" turnos (com rotação)":esc(teamLabel(state.teams.find(x=>x.id===P.tid)))} · ${brFull(P.ws)} a ${brFull(P.end)} · <b>${n}</b> célula(s) alterada(s), marcadas em roxo tracejado</span> ${ui.showBefore?'<span class="badge b-warn">mostrando ANTES</span>':''}</div>
    <div class="small" style="margin-top:4px">${m(P.mBefore.sh,P.mAfter.sh,"Vagas descobertas",(x,y)=>x<y)}${m(P.mBefore.err,P.mAfter.err,"Erros de regra",(x,y)=>x<y)}${m(P.mBefore.sep,P.mAfter.sep,"Semanas com folgas separadas",(x,y)=>x<y)}${P.mBefore.pd!=null?`<span class="met">Pessoas-dia: <b>${P.mBefore.pd}</b> → <b>${P.mAfter.pd}</b></span><span class="met">Horas-homem (≈): <b>${fmtH(P.mBefore.hh)}</b> → <b>${fmtH(P.mAfter.hh)}</b></span>`:""}</div>
    <div class="small muted" style="margin-top:2px">Nada é salvo até aplicar. Você pode ajustar células da proposta antes.</div></div>
    <div style="display:flex;gap:8px;flex-wrap:nowrap"><button class="secondary sm" data-rv="toggle">${ui.showBefore?"Ver depois":"Ver antes"}</button><button class="secondary sm" data-rv="list">Lista de mudanças</button>
    <button class="ghost sm" data-rv="discard">Descartar</button><button class="success sm" data-rv="apply">Aplicar proposta</button></div></div>`;
  const out=document.getElementById("reviewList"); if(out){ const by={}; for(const c of Object.values(P.changes)) (by[c.eid] ||= []).push(c);
    out.innerHTML=n?`<h3>Mudanças da proposta (${n})</h3><table class="list"><thead><tr><th style="width:200px">Funcionário</th><th>Dias alterados (antes → depois)</th></tr></thead><tbody>`+Object.entries(by).sort((a,b)=>empById(a[0]).name.localeCompare(empById(b[0]).name)).map(([eid,cs])=>`<tr><td>${esc(empById(eid).name)}</td><td class="small">${cs.sort((a,b)=>a.d.localeCompare(b.d)).map(c=>`<span class="chip" style="background:#f3e8ff;color:#5b21b6">${DOW[dow(c.d)]} ${br(c.d)}: ${esc(c.from)} → <b>${esc(c.to)}</b></span>`).join(" ")}</td></tr>`).join("")+'</tbody></table>':'<p class="muted small">A proposta não alterou nenhuma célula.</p>'; }
}
function toggleBefore(){ const P=ui.pending; if(!P) return; if(ui.showBefore){ state.schedule=P.after; ui.showBefore=false; } else { P.after=state.schedule; state.schedule=P.before; ui.showBefore=true; } invalidate(); renderReview(); render(); if(ui.diagOpen) refreshDiag(ui.showBefore?"vendo antes":"vendo a proposta"); }
function applyReview(){ const P=ui.pending; if(!P) return; if(ui.showBefore) state.schedule=P.after; ui.pending=null; ui.showBefore=false; const out=document.getElementById("reviewList"); if(out) out.innerHTML=""; save(); invalidate(); renderReview(); render(); if(ui.diagOpen) refreshDiag("proposta aplicada"); if(window.cloudAfterReview) cloudAfterReview(); }
async function discardReview(){ const P=ui.pending; if(!P) return; if(!(await uiConfirm("Descartar a proposta e voltar à escala anterior?"))) return; state.schedule=P.before; ui.pending=null; ui.showBefore=false; const out=document.getElementById("reviewList"); if(out) out.innerHTML=""; save(); invalidate(); renderReview(); render(); if(ui.diagOpen) refreshDiag("proposta descartada"); if(window.cloudAfterReview) cloudAfterReview(); }

// ---------- diagnóstico e sugestões ----------
function maxFlowWeekly(emps,poss,cap){ // pessoas-dia por semana: funcionários (cap) -> posições (demanda)
  const P=poss.map(p=>({id:p.id,need:p.demand.reduce((a,b)=>a+(+b||0),0)})); const left=emps.map(()=>cap), got=P.map(()=>0);
  const alloc=emps.map(()=>({})); // e -> pid -> dias
  // aumento simples com caminhos: repete até não haver melhora (instância pequena)
  const idx=Object.fromEntries(P.map((p,i)=>[p.id,i]));
  for(let guard=0;guard<5000;guard++){
    // procura posição com falta
    let moved=false;
    for(let pi=0;pi<P.length;pi++){ if(got[pi]>=P[pi].need) continue;
      // BFS: posição faltante <- funcionário apto (com saldo) ou funcionário apto que pode trocar de posição
      const prevE={}, prevP={[pi]:-1}; const q=[pi]; let found=null;
      while(q.length&&!found){ const cp=q.shift();
        for(let ei=0;ei<emps.length&&!found;ei++){ if(!(emps[ei].positions||[]).includes(P[cp].id)||(ei in prevE)) continue; prevE[ei]=cp;
          if(left[ei]>0){ found=ei; break; }
          for(const [pid,n] of Object.entries(alloc[ei])){ const j=idx[pid]; if(n>0&&!(j in prevP)){ prevP[j]=ei; q.push(j); } } } }
      if(found==null) continue;
      // aplica caminho
      let ei=found, cp=prevE[ei]; left[ei]--; alloc[ei][P[cp].id]=(alloc[ei][P[cp].id]||0)+1; got[cp]++;
      while(prevP[cp]!==-1&&prevP[cp]!==undefined){ const e2=prevP[cp]; alloc[e2][P[cp].id]--; got[cp]--; const np=prevE[e2]; alloc[e2][P[np].id]=(alloc[e2][P[np].id]||0)+1; got[np]++; cp=np; }
      moved=true; break;
    }
    if(!moved) break;
  }
  return {P:P.map((p,i)=>({id:p.id,need:p.need,got:got[i],short:p.need-got[i]})),left,alloc};
}
function diagnose(tid,ws,W){
  const cfg=C(), days=range(ws,7*W), poss=teamPositions(tid), work=7-cfg.restsPerWeek;
  const emps=teamEmployees(tid).filter(isRotated);
  const out=[];
  // 1) estrutura: quadro x demanda por posição (pessoas-dia/semana)
  const f=maxFlowWeekly(emps,poss,work);
  const totNeed=f.P.reduce((a,p)=>a+p.need,0), totGot=f.P.reduce((a,p)=>a+p.got,0), totShort=totNeed-totGot;
  const spare=f.left.reduce((a,b)=>a+b,0);
  // 2) faltas reais da escala no período, por dia da semana e posição
  const miss={}; let realShort=0; let planned=0;
  for(const d of days){ if(!Object.values(state.schedule[d]||{}).length&&!closureFor(tid,d)?.closed) continue; planned++;
    for(const c of coverage(tid,d)){ const m=c.need-c.have; if(m>0){ const k=dow(d)+"|"+c.pos.id; miss[k]=(miss[k]||0)+m; realShort+=m; } } }
  const pname=id=>posById(id)?.name||id;
  let h=`<div class="card" style="box-shadow:none"><h3 style="margin-top:0">Diagnóstico — ${esc(teamLabel(team()))}</h3>`;
  h+=`<p class="small">Demanda semanal: <b>${totNeed}</b> pessoas-dia. Com ${emps.length} funcionário(s) × ${work} dias, as posições cadastradas permitem cobrir <b>${totGot}</b>${totShort>0?` — faltam <b>${totShort}</b> por semana`:" — cobre tudo"}${spare?`; sobram ${spare} dia(s) de quem não tem posição com demanda`:""}.</p>`;
  if(planned) h+=`<p class="small">Na escala atual de ${brFull(ws)} a ${brFull(addDays(ws,7*W-1))} (${planned} dia(s) planejados) há <b>${realShort}</b> vaga(s)-dia descoberta(s)${W?` (${(realShort/W).toFixed(1)} por semana)`:""}. A diferença para o número acima vem de domingos, dias seguidos e folgas, que concentram faltas em alguns dias.</p>`;
  // (1) contratação
  const shortPos=f.P.filter(p=>p.short>0).sort((a,b)=>b.short-a.short);
  const hireTot=Math.ceil(Math.max(totShort,planned?realShort/W:0)/work);
  h+=`<h3>1. Contratação</h3>`;
  if(hireTot>0){ h+=`<p class="small">Para zerar as faltas seriam necessárias cerca de <b>${hireTot}</b> contratação(ões) (cada pessoa cobre ${work} dias por semana).</p><ul class="small">`+
    (shortPos.length?shortPos.map(p=>`<li>${esc(pname(p.id))}: faltam ${p.short} pessoas-dia/semana → ${Math.ceil(p.short/work)} pessoa(s)</li>`).join(""):"<li>As faltas vêm da distribuição dos dias (veja o item 3), não do total por posição.</li>")+`</ul>`; }
  else h+=`<p class="small muted">Não há falta estrutural de pessoas neste turno.</p>`;
  // (2) posições primárias/secundárias
  h+=`<h3>2. Ajuste de posição primária ou secundária</h3>`;
  const surplusPos=poss.map(p=>{ const apt=emps.filter(e=>primaryPos(e)===p.id).length*work; const need=f.P.find(x=>x.id===p.id).need; return {p,ratio:need/(apt||1),apt,need}; }).filter(x=>x.apt>x.need).sort((a,b)=>a.ratio-b.ratio);
  if(shortPos.length){
    if(totShort>spare) h+=`<p class="small"><b>Atenção:</b> todos os dias de trabalho do quadro já estão em uso, então remanejar posições <b>não reduz o total de faltas</b> — só escolhe qual posição fica descoberta. Use para proteger as posições mais críticas; para reduzir o total, veja os itens 1, 3 e 4.</p>`;
    h+='<ul class="small">';
    for(const sp of shortPos){ const P=posById(sp.id);
      const cands=emps.filter(e=>!(e.positions||[]).includes(sp.id)).map(e=>({e,sur:surplusPos.find(x=>x.p.id===primaryPos(e))})).filter(x=>x.sur).sort((a,b)=>a.sur.ratio-b.sur.ratio).slice(0,5);
      h+=`<li><b>${esc(P.name)}</b> (faltam ${sp.short}/semana): `+(cands.length?`candidatos a ter ${esc(P.name)} como secundária: ${cands.map(x=>esc(x.e.name)+" <span class='muted'>(titular de "+esc(posById(primaryPos(x.e))?.name||"")+")</span>").join(", ")}.`:`nenhuma posição com sobra para remanejar — ${totShort>0&&!spare?"o quadro inteiro já está ocupado; só contratação ou redução de demanda resolvem.":"revise as posições primárias."}`)+`</li>`; }
    h+='</ul>';
  } else h+=`<p class="small muted">As posições cadastradas já distribuem bem o quadro${planned&&realShort?"; as faltas da escala vêm de dias específicos (item 3)":""}.</p>`;
  if(surplusPos.length) h+=`<p class="small muted">Posições em que os titulares (posição primária) superam a demanda: ${surplusPos.map(x=>esc(x.p.name)+" ("+x.apt+" pessoas-dia de titulares × "+x.need+" de demanda)").join(", ")}.</p>`;
  // (3) redução de demanda por posição/dia
  h+=`<h3>3. Redução de posição por dia</h3>`;
  const red=Object.entries(miss).map(([k,v])=>{const [dw,pid]=k.split("|");const occ=days.filter(d=>dow(d)===+dw&&Object.values(state.schedule[d]||{}).length).length||1;return {dw:+dw,pid,avg:v/occ,dem:posById(pid)?.demand?.[+dw]};}).filter(x=>x.avg>=0.5).sort((a,b)=>b.avg-a.avg);
  h+=red.length?`<p class="small">Onde a escala atual falta com frequência (média por ocorrência no período). Reduzir a demanda nesses pontos ou cobri-los com extra:</p><ul class="small">`+red.slice(0,12).map(x=>`<li>${DOW[x.dw]} · ${esc(pname(x.pid))}: demanda ${x.dem}, faltam em média ${x.avg.toFixed(1)} → reduzir para ${Math.max(0,x.dem-Math.round(x.avg))}</li>`).join("")+`</ul>`:`<p class="small muted">${planned?"A escala do período não tem faltas recorrentes.":"Gere ou monte a escala do período para ver onde faltam pessoas."}</p>`;
  // (4) puxar de outro turno/unidade (sobras reais nas outras escalas, mesmo dia e posição)
  h+=`<h3>4. Puxar de outro turno ou unidade</h3>`;
  const sameComp=state.teams.filter(x=>x.id!==tid&&compOf(x)?.id===compOf(team())?.id);
  const sug=[];
  for(const d of days){ const short=coverage(tid,d).filter(c=>c.need>c.have); if(!short.length) continue;
    for(const c of short){ for(const ot of sameComp){ const oc=coverage(ot.id,d);
        for(const o of oc){ if(o.have<=o.need||o.pos.name!==c.pos.name) continue;
          const who=teamEmployees(ot.id).filter(e=>worksAt(e,d,ot.id)&&(entry(e,d)?.p||primaryPos(e))===o.pos.id&&!entry(e,d)?.l);
          const nxt=e=>{ if(ot.name===team().name) return false; const a=addDays(d,-1),b=addDays(d,1); return (stat(e,a)==="T"&&whereWorks(e,a)!==tid)||(stat(e,b)==="T"&&whereWorks(e,b)!==tid); };
          for(const e of who.slice(0,o.have-o.need)) sug.push({d,e,ot,pos:c.pos,warn:nxt(e)}); } } } }
  h+=sameComp.length?(sug.length?`<p class="small">Dias em que outro turno/unidade tem gente sobrando na mesma posição (a pessoa já está escalada para trabalhar; muda só o local):</p><ul class="small">`+sug.slice(0,15).map(s=>`<li>${DOW[dow(s.d)]} ${br(s.d)} · ${esc(s.pos.name)}: <b>${esc(s.e.name)}</b> de ${esc(teamLabel(s.ot))}${s.warn?' <span class="badge b-warn">turno diferente no dia anterior/seguinte: conferir 11h</span>':''} <a href="#" data-pull="${s.e.id}|${s.d}|${s.pos.id}">puxar</a></li>`).join("")+`</ul>`+(sug.length>15?`<p class="small muted">… e mais ${sug.length-15}.</p>`:""):`<p class="small muted">Nenhuma sobra nas outras escalas para os dias com falta. As sugestões aparecem quando as escalas dos outros turnos/unidades estiverem montadas.</p>`):`<p class="small muted">Não há outros turnos nesta empresa.</p>`;
  h+='</div>';
  return h;
}
