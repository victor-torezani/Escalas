// Escala de Trabalho — desenho das telas e janelas
"use strict";
// ---------- render ----------
// folgas da semana: vermelho = menos que o necessário, verde = exato, amarelo = mais que o necessário (inclui feriado/fechado)
function restCls(n,req){ return n<req?"b-err":n>req?"b-warn":"b-ok"; }
function restTip(n,req){ return n<req?`Faltam ${req-n} folga(s): mínimo ${req}`:n>req?`${n-req} folga(s) a mais que o necessário (${req})`:`Folgas na medida (${req})`; }
function periodEnd(){ return addDays(ui.viewStart,ui.viewWeeks*7-1); }
function inPeriod(i){ const e=periodEnd(); return !i.dates||!i.dates.length||i.dates.some(d=>d>=ui.viewStart&&d<=e); } // sem data: alerta geral, sempre aparece
function render(){
  if(window.MOBILE){ if(window.cloudStatus) cloudStatus(); renderMobile(); return; }
  document.getElementById("subtitle").textContent=teamLabel(team());
  const iss=issues(); const nErr=iss.list.filter(i=>i.sev==="erro"&&inPeriod(i)).length;
  if(window.cloudStatus) cloudStatus();
  const pb=document.getElementById("periodBar"); pb.classList.toggle("hidden",!["grade","setor","resumo","alertas"].includes(ui.tab));
  document.getElementById("viewStart").value=ui.viewStart; document.getElementById("viewWeeks").value=String(ui.viewWeeks);
  document.getElementById("periodInfo").textContent=brFull(ui.viewStart)+" a "+brFull(periodEnd());
  const b=document.getElementById("alertBadge"); b.textContent=nErr; b.className="badge "+(nErr?"b-err":"b-ok");
  ({grade:renderGrade,setor:renderSector,resumo:renderResumo,alertas:renderAlerts,gerar:renderGen,funcionamento:renderFunc,cadastros:renderCad,regras:renderRules,config:renderPendencias})[ui.tab]();
}
function empLabel(e){
  const sx=e.sex==="F"?'<span class="sexF" title="Feminino">♀</span>':e.sex==="M"?'<span class="sexM" title="Masculino">♂</span>':'<span class="sexU" title="Sexo não informado">?</span>';
  const p=posById(primaryPos(e));
  return sx+" "+esc(e.name)+(e.type&&e.type!=="CLT"?' <span class="badge b-grey">'+(e.type==="Extra"?"extra":e.type==="Parcial"?"parcial":"intermit.")+'</span>':'')+(p?' <span class="muted small">'+esc(p.short)+'</span>':'');
}
function cellTip(e,d,vt,bad){
  vt=vt||e.teamId; const s=stat(e,d), en=entry(e,d)||{}; const L=[];
  L.push(e.name+" — "+DOW[dow(d)]+" "+brFull(d));
  const cl=closureFor(whereWorks(e,d),d);
  const where=whereWorks(e,d), wt=state.teams.find(x=>x.id===where);
  if(s==="T"){
    const p=posById(en.p||primaryPos(e)), p2=en.p2?posById(en.p2):null;
    if(where!==vt) L.push(e.teamId===vt?"Trabalha em outro turno: "+teamLabel(wt):"Neste dia trabalha no turno de origem ("+teamLabel(wt)+")");
    else L.push("Trabalho: "+(p?.name||"—")+(p2?" + acumula "+p2.name:"")+(en.p&&!(e.positions||[]).includes(en.p)?" (fora das posições cadastradas)":""));
    if(where!==e.teamId&&where===vt) L.push("Puxado de "+teamLabel(state.teams.find(x=>x.id===e.teamId)));
  } else L.push({F:"Folga (repouso semanal)",FC:"Folga compensatória (desconta 1 dia do banco)",FE:"Férias",AF:"Afastamento",X:"Loja fechada"+(cl?" — "+cl.name:""),NA:"Desligado",'':"Sem definição"}[s]||s);
  if(s==="T"){ const sh=dayShift(e,d); if(sh) L.push("Horário: "+sh.label+" (intervalo de "+hm(sh.brk)+")"); }
  if(cl&&!cl.closed) L.push("Feriado: "+cl.name+(s==="T"?" (compensar ou pagar em dobro)":""));
  if(d<C().ruleStart) L.push("Período anterior (6x1)");
  if(en.l) L.push("🔒 Travada (o gerador não altera)");
  if(en.g&&!en.l) L.push("Gerada automaticamente");
  if(bad&&bad.length){ L.push(""); L.push("Alertas:"); const seen=new Set();
    for(const i of bad){ const m=i.type==="vazio"?"Dia sem definição: marque trabalho ou folga.":i.msg; if(seen.has(m)) continue; seen.add(m); L.push("• "+(i.sev==="erro"?"Erro: ":"Aviso: ")+m); } }
  const ch=ui.pending?.changes[e.id+"|"+d]; if(ch){ L.push(""); L.push("Proposta: antes "+ch.from+" → agora "+ch.to); }
  return L.join("\n");
}
function cellHtml(e,d,vt){
  const s=stat(e,d), en=entry(e,d); vt=vt||e.teamId;
  if(s==="T"&&whereWorks(e,d)!==vt){
    if(e.teamId===vt){ const ot=state.teams.find(x=>x.id===whereWorks(e,d)); return `<div class="cell" style="background:#dbe7f3;color:#1f4e79;font-size:.62rem">↗${esc((unitOf(ot)?.name||"").slice(0,3).toUpperCase())}·${esc((ot?.name||"").slice(0,1))}</div>`; }
    return `<div class="cell" style="background:#eef1f4;color:#66788a;font-size:.62rem">origem</div>`;
  }
  if(e.teamId!==vt&&s!=="T"){ const inner=cellHtmlBase(e,d); return inner.replace('class="cell','style="opacity:.45" class="cell'); }
  return cellHtmlBase(e,d);
}
function cellHtmlBase(e,d){
  const s=stat(e,d), en=entry(e,d);
  if(s==="T"){ const p=posById(en?.p||primaryPos(e)); const sh=dayShift(e,d); const custom=en&&(en.in!=null||en.out!=null||en.b!=null); const p2=en?.p2?posById(en.p2):null;
    if(p2) return `<div class="cell pos" style="background:linear-gradient(135deg,${p?.color||"#556"} 50%,${p2.color} 50%);color:#fff;font-size:.6rem;line-height:1.05;flex-direction:column${custom?";text-decoration:underline dotted":""}"><span>${esc(p?.short||"T")}</span><span>+${esc(p2.short)}</span></div>`;
    return `<div class="cell pos" style="background:${p?.color||"#556"};color:#fff${custom?";text-decoration:underline dotted":""}">${esc(p?.short||"T")}</div>`; }
  if(s==="F") return '<div class="cell s-F">F</div>';
  if(s==="X") return '<div class="cell s-X">FECH</div>';
  if(s==="FE") return '<div class="cell s-FE">FÉR</div>';
  if(s==="AF") return '<div class="cell s-AF">AF</div>';
  if(s==="FC") return '<div class="cell s-FC">FC</div>';
  if(s==="NA") return '<div class="cell s-NA">·</div>';
  return '<div class="cell s-empty">·</div>';
}
function renderGrade(){
  const tid=team().id, start=ui.viewStart, n=ui.viewWeeks*7, days=range(start,n);
  document.getElementById("viewStart").value=start;
  document.getElementById("viewWeeks").value=String(ui.viewWeeks);
  const showIn=document.getElementById("showInactive").checked;
  const emps=teamEmployees(tid,true).filter(e=>showIn||days.some(d=>applicable(e,d)));
  const byCell=issues().byCell; const rs=C().ruleStart;
  const weeks=[...new Set(days.map(weekStartOf))];
  const preN=days.filter(d=>d<rs).length, postN=days.length-preN;
  let h='<thead><tr class="band"><th class="name" style="top:0"></th>'+(preN?`<th colspan="${preN}" class="band6" title="Escala anterior — 6x1 (até ${br(addDays(rs,-1))})">${preN>=5?`Escala anterior — 6x1 (até ${br(addDays(rs,-1))})`:preN>=3?"Anterior 6x1":"6x1"}</th>`:"")+(postN?`<th colspan="${postN}" class="band5" title="Escala 5x2 (a partir de ${br(rs)})">${postN>=5?`Escala 5x2 (a partir de ${br(rs)})`:"5x2"}</th>`:"")+`<th colspan="${weeks.length}" class="bandw"></th></tr><tr><th class="name">Funcionário</th>`;
  for(const d of days){ const cl=closureFor(tid,d); const wk=d===weekStartOf(d)?" wk":"";
    h+=`<th data-day="${d}" class="dayh ${dow(d)===0?"sun":""}${cl?" hol":""}${wk}${d<rs?" pre":""}${d===rs?" startcol":""}" title="${cl?esc(cl.name)+(cl.closed?" (fechado)":"")+" · ":""}Com &quot;Travar células&quot; ligado (ou Shift+clique): trava/destrava o dia inteiro">${DOW[dow(d)]}<br>${br(d)}${d<rs?'<div class="muted" style="font-size:9px">6x1</div>':""}</th>`; }
  for(const w of weeks) h+=`<th class="wsum" title="Folgas na semana ${br(w)}–${br(addDays(w,6))}">${ui.viewWeeks>=3?"Folg.":"Folgas"}<br>${br(w)}</th>`;
  h+='</tr></thead><tbody>';
  let lastPos=null;
  const sorted=[...emps].sort((a,b)=>{const ia=teamPositions(tid).findIndex(p=>p.id===primaryPos(a)),ib=teamPositions(tid).findIndex(p=>p.id===primaryPos(b));return isManual(a)-isManual(b)||ia-ib||a.name.localeCompare(b.name);});
  for(const e of sorted){
    const grp=isManual(e)?"__extra":primaryPos(e);
    if(grp!==lastPos){ lastPos=grp; h+=`<tr class="sep gsep"><td class="name glabel"><span>${grp==="__extra"?"Extras e intermitentes (escala manual)":esc(posById(grp)?.name||"Sem posição")}</span></td><td colspan="${days.length+weeks.length}"></td></tr>`; }
    const hr=horarioEm(e,start>rs?start:rs)||horarioEm(e,days[days.length-1]);
    h+=`<tr><td class="name" data-row="${e.id}" title="${esc((hr?"Horário: "+horarioTxt(hr)+" · ":"")+(e.notes?e.notes+" · ":""))}Com &quot;Travar células&quot; ligado (ou Shift+clique): trava/destrava a linha no período exibido">${empLabel(e)}${e.active===false?' <span class="badge b-grey">desligado</span>':''}${hr?`<div class="hprint">${esc(horarioTxt(hr))}</div>`:""}</td>`;
    for(const d of days){ const en=entry(e,d); const bad=byCell[e.id+"|"+d];
      h+=`<td class="c${d===weekStartOf(d)?" wk":""}${d<rs?" pre":" post"}${d===rs?" startcol":""}${bad?" issue":""}${en?.l?" lock":""}${ui.pending?.changes[e.id+"|"+d]?" chg":""}" data-e="${e.id}" data-d="${d}" title="${esc(cellTip(e,d,tid,bad))}">${cellHtml(e,d,tid)}</td>`; }
    for(const w of weeks){ const wd=range(w,7).filter(d=>applicable(e,d)); const r=wd.filter(d=>isRest(stat(e,d))).length;
      const req=restsReq(w);
      const vazia=wd.length&&wd.every(d=>stat(e,d)===""); // semana ainda não preenchida: sem cor
      const cls=isManual(e)||!wd.length||vazia?"b-grey":restCls(r,req);
      h+=`<td class="wk-sum" title="${vazia?"Semana ainda não preenchida":restTip(r,req)}"><span class="badge ${cls}">${isManual(e)||vazia?"–":r}</span></td>`; }
    h+='</tr>';
  }
  const guests=guestsIn(tid,days);
  if(guests.length){
    h+=`<tr class="sep gsep"><td class="name glabel"><span>Puxados de outros turnos/unidades (as regras contam no turno de origem · clique no nome para mudar o período)</span></td><td colspan="${days.length+weeks.length}"></td></tr>`;
    for(const e of guests){
      h+=`<tr><td class="name guestname" data-guest="${e.id}" style="cursor:pointer" title="Origem: ${esc(teamLabel(state.teams.find(x=>x.id===e.teamId)))} · clique para mudar o período ou remover">✎ ${empLabel(e)} <span class="badge b-info">${esc(unitOf(state.teams.find(x=>x.id===e.teamId))?.name||"")} · ${esc(state.teams.find(x=>x.id===e.teamId)?.name||"")}</span></td>`;
      for(const d of days){ const en=entry(e,d); const bad=byCell[e.id+"|"+d];
        h+=`<td class="c${d===weekStartOf(d)?" wk":""}${bad?" issue":""}${en?.l?" lock":""}" data-e="${e.id}" data-d="${d}" data-vt="${tid}" title="${esc(cellTip(e,d,tid,bad))}">${cellHtml(e,d,tid)}</td>`; }
      h+=`<td colspan="${weeks.length}"></td></tr>`;
    }
  }
  { const hpdTxt=`6x1: 7h20/dia · 5x2: ${C().use8h24?"8h24":"8h00"}/dia`;
    h+=`<tr class="sep gsep"><td class="name glabel"><span>Totais do período (pessoas-dia e horas-homem)</span></td><td colspan="${days.length+weeks.length}"></td></tr>`;
    h+=`<tr class="cov tot"><td class="name" title="Pessoas trabalhando no turno no dia / vagas necessárias (soma da demanda das posições)">Escalados / vagas</td>`;
    for(const d of days){ const s=staffCount(tid,d), n=needCount(tid,d); const cls=!s&&!n?"zero":s<n?"short":s>n?"over":"ok";
      h+=`<td class="${cls}${d===weekStartOf(d)?" wk":""}" title="${s} pessoa(s) escalada(s), ${n} vaga(s) necessária(s)">${!s&&!n?"–":s+"/"+n}</td>`; }
    h+=`<td colspan="${weeks.length}"></td></tr><tr class="cov tot"><td class="name" title="Escalados / necessários na semana inteira. Horas-homem estimadas pela jornada contratual média (${hpdTxt}); não considera horas extras.">Semana (escal. / nec.)</td>`;
    let i=0; while(i<days.length){ const w=weekStartOf(days[i]); let span=0; while(i+span<days.length&&weekStartOf(days[i+span])===w) span++;
      const T=weekTotals(tid,w); const cls=T.pd<T.need?"color:var(--danger)":"color:var(--success)";
      h+=`<td colspan="${span}" class="wtot wk" title="Semana ${br(w)}–${br(addDays(w,6))} completa · horas-homem estimadas (${hpdTxt})"><span style="white-space:nowrap"><b style="${cls}">${T.pd}</b> / ${T.need} pessoas-dia</span> · <span style="white-space:nowrap"><b>≈ ${fmtH(T.hh)} h-homem</b> <span class="muted">/ ${fmtH(T.hn)} h necessárias</span></span></td>`; i+=span; }
    h+=`<td colspan="${weeks.length}"></td></tr>`; }
  if(document.getElementById("showCoverage").checked){
    h+=`<tr class="sep gsep"><td class="name glabel"><span>Cobertura (escalados / necessários)</span></td><td colspan="${days.length+weeks.length}"></td></tr>`;
    const covs=days.map(d=>coverage(tid,d));
    teamPositions(tid).forEach((p,pi)=>{
      h+=`<tr class="cov"><td class="name">${esc(p.name)}</td>`;
      days.forEach((d,di)=>{ const c=covs[di][pi]; const cls=c.need===0&&c.have===0?"zero":c.have<c.need?"short":c.have>c.need?"over":"ok";
        h+=`<td class="${cls}${d===weekStartOf(d)?" wk":""}" title="${esc(c.who.join(", "))}">${c.need===0&&c.have===0?"–":c.have+"/"+c.need}</td>`; });
      h+=`<td colspan="${weeks.length}"></td></tr>`;
    });
  }
  h+='</tbody>';
  document.getElementById("grid").innerHTML=h;
  sizeGrid(days.length,weeks.length);
  // stats
  const post=issues().list.filter(inPeriod);
  const ne=post.filter(i=>i.sev==="erro").length, nw=post.filter(i=>i.sev==="aviso").length;
  const shortDays=days.filter(d=>d>=rs&&coverage(tid,d).some(c=>c.have<c.need)).length;
  document.getElementById("gradeStats").innerHTML=`<span class="badge ${ne?"b-err":"b-ok"}">${ne} erros</span><span class="badge ${nw?"b-warn":"b-ok"}">${nw} avisos</span><span class="badge ${shortDays?"b-warn":"b-ok"}">${shortDays} dia(s) com posição descoberta no período</span>`;
}
function sizeGrid(nDays,nWeeks){ // distribui a largura disponível entre os dias
  const g=document.getElementById("grid"), wrap=g.parentElement; const W=wrap.clientWidth-2;
  const nw=W<1500?160:190, sw=W<1500?40:50;
  const cw=Math.max(30,Math.min(70,Math.floor((W-nw-sw*nWeeks)/nDays)));
  g.style.setProperty("--cw",cw+"px"); g.style.setProperty("--nw",nw+"px"); g.style.setProperty("--sw",sw+"px");
  g.classList.toggle("compact",cw<40);
}
window.addEventListener("resize",()=>{ clearTimeout(window.__rz); window.__rz=setTimeout(()=>{ if(ui.tab==="grade"){ const n=ui.viewWeeks*7; sizeGrid(n,new Set(range(ui.viewStart,n).map(weekStartOf)).size); } },150); });
function renderSector(){
  const tid=team().id; let out="";
  for(let k=0;k<ui.viewWeeks;k++) out+=sectorWeek(tid,range(addDays(weekStartOf(ui.viewStart),7*k),7));
  document.getElementById("sectorOut").innerHTML=out;
}
function sectorWeek(tid,days){
  const emps=teamEmployees(tid,true);
  let h=`<h2 style="page-break-before:auto">${esc(teamLabel(team()))} — semana ${brFull(days[0])} a ${brFull(days[6])}</h2>`;
  const head='<tr><th style="width:110px">Setor</th>'+days.map(d=>{const cl=closureFor(tid,d);return `<th>${DOW[dow(d)]} ${br(d)}${cl?"<br><small>"+esc(cl.name)+"</small>":""}</th>`;}).join("")+"</tr>";
  h+='<table class="sector"><thead>'+head+'</thead><tbody>';
  for(const p of teamPositions(tid)){
    h+=`<tr><td class="pos" style="border-left:5px solid ${p.color}">${esc(p.name)}</td>`;
    for(const d of days){ const cl=closureFor(tid,d); if(cl&&cl.closed){h+='<td class="muted">FECHADO</td>';continue;}
      const who=emps.concat(state.employees.filter(x=>x.teamId!==tid&&entry(x,d)?.at===tid)).filter(e=>worksAt(e,d,tid)&&((entry(e,d)?.p||primaryPos(e))===p.id||entry(e,d)?.p2===p.id)).map(e=>esc(e.name)+(e.type==="Extra"?" (extra)":"")+(entry(e,d)?.p2===p.id?" (acumula)":""));
      const need=demandFor(tid,p.id,d); const miss=need-who.length;
      h+=`<td>${who.join(" / ")||'<span class="muted">—</span>'}${miss>0?` <span class="badge b-err">falta ${miss}</span>`:""}</td>`; }
    h+='</tr>';
  }
  h+='</tbody></table><h3>Folgas</h3><table class="sector"><thead>'+head+'</thead><tbody>';
  for(const p of teamPositions(tid)){
    h+=`<tr><td class="pos" style="border-left:5px solid ${p.color}">${esc(p.name)}</td>`;
    for(const d of days){ const cl=closureFor(tid,d); if(cl&&cl.closed){h+='<td class="muted">TODOS</td>';continue;}
      const who=emps.filter(e=>primaryPos(e)===p.id&&isRotated(e)&&["F","FC","FE","AF"].includes(stat(e,d))).map(e=>{const s=stat(e,d);return esc(e.name)+(s!=="F"?" ("+s+")":"");});
      h+=`<td>${who.join(" / ")||'<span class="muted">—</span>'}</td>`; }
    h+='</tr>';
  }
  h+='</tbody></table>';
  return h;
}
function renderResumo(){
  const tid=team().id;
  const weeks=Array.from({length:ui.viewWeeks},(_,i)=>addDays(weekStartOf(ui.viewStart),7*i)); const end=addDays(weeks[weeks.length-1],6);
  const iss=issues().list;
  let h='<thead><tr><th>Funcionário</th><th>Posições</th><th>Situação</th>'+weeks.map(w=>`<th title="Folgas definidas + dias de feriado/unidade fechada">Folgas<br>${br(w)}–${br(addDays(w,6))}</th>`).join("")+'<th>Domingos (últimos 6)</th><th>Último domingo de folga</th><th>Maior sequência</th><th title="Saldo de horas e dias (folgas FC lançadas na escala são descontadas)">Banco</th><th>Alertas</th></tr></thead><tbody>';
  const ncol=8+weeks.length;
  const list=[...teamEmployees(tid,true).filter(e=>e.active!==false),null,...teamEmployees(tid,true).filter(e=>e.active===false)];
  h+=`<tr class="sep"><td colspan="${ncol}">Ativos</td></tr>`;
  for(const e of list){
    if(e===null){ h+=`<tr class="sep"><td colspan="${ncol}">Desligados (registro)</td></tr>`; continue; }
    const sit=e.active===false?'<span class="badge b-grey">desligado</span>':'<span class="badge b-ok">ativo</span>';
    h+=`<tr><td>${empLabel(e)}</td><td class="small">${(e.positions||[]).map((p,i)=>{const P=posById(p);return P?`<span class="chip" style="background:${P.color}22;color:${P.color}">${esc(P.short)}${i===0?"★":""}</span>`:"";}).join("")}</td><td>${sit}</td>`;
    for(const w of weeks){ const wd=range(w,7).filter(d=>applicable(e,d)); const r=wd.filter(d=>isRest(stat(e,d)));
      const req=restsReq(w);
      const fech=r.filter(d=>stat(e,d)==="X"||closureFor(whereWorks(e,d),d)), def=r.filter(d=>!fech.includes(d));
      const lab=d=>{const cl=closureFor(whereWorks(e,d),d);return DOW[dow(d)]+" "+br(d)+(cl?" ("+esc(cl.name)+")":"");};
      h+=`<td title="Definidas: ${def.map(lab).join(", ")||"—"}&#10;Feriado/fechado: ${fech.map(lab).join(", ")||"—"}"><span class="badge ${isManual(e)||(wd.length&&wd.every(d=>stat(e,d)===""))?"b-grey":restCls(r.length,req)}" title="${wd.length&&wd.every(d=>stat(e,d)==="")?"Semana ainda não preenchida":restTip(r.length,req)}">${def.length}</span> <span class="small muted">${def.map(d=>DOW[dow(d)]).join("/")}</span>`+
        (fech.length?`<br><span class="badge b-grey" title="Feriado ou unidade fechada">+${fech.length} fech./feriado</span> <span class="small muted">${fech.map(d=>DOW[dow(d)]).join("/")}</span>`:"")+`</td>`; }
    // domingos
    const suns=[]; let d0=addDays(end,-dow(end)); for(let i=0;i<6;i++){suns.unshift(d0);d0=addDays(d0,-7);}
    h+='<td class="sun-dots">'+suns.map(d=>{const s=stat(e,d);const off=s!=="T"&&s!==""&&s!=="NA";return `<span title="${br(d)}: ${s||"sem registro"}" style="background:${s==="T"?"#f3c5c2":off?"#bfe5cb":"#eef1f4"};color:${s==="T"?"#b42318":"#18794e"}">${s==="T"?"T":off?"F":"·"}</span>`;}).join("")+'</td>';
    let last=null; for(let d=addDays(end,-dow(end)),k=0;k<20;k++,d=addDays(d,-7)){const s=stat(e,d);if(s&&s!=="T"&&s!=="NA"){last=d;break;}}
    h+=`<td>${last?brFull(last):'<span class="muted">—</span>'}</td>`;
    let run=0,mx=0; for(let d=addDays(weeks[0],-14); d<=end; d=addDays(d,1)){ if(stat(e,d)==="T"){run++;mx=Math.max(mx,run);} else run=0; }
    h+=`<td><span class="badge ${mx>C().maxConsecutive?"b-err":"b-ok"}">${mx}</span></td>`;
    h+=`<td class="small">${bankTxt(e)}</td>`;
    const mine=iss.filter(i=>i.emp===e.id&&inPeriod(i)&&i.sev!=="info"); const ne=mine.filter(i=>i.sev==="erro").length;
    h+=`<td><a href="#" data-alert-emp="${e.id}"><span class="badge ${ne?"b-err":mine.length?"b-warn":"b-ok"}">${ne} erro(s) · ${mine.length-ne} aviso(s)</span></a></td></tr>`;
  }
  document.getElementById("resumoTable").innerHTML=h+'</tbody>';
}
function renderAlerts(){
  const tid=team().id; const sel=document.getElementById("aEmp"); const cur=sel.value;
  sel.innerHTML='<option value="">Todos</option><option value="__cov">Cobertura (posições)</option>'+teamEmployees(tid,true).filter(isRuled).map(e=>`<option value="${e.id}">${esc(e.name)}</option>`).join("");
  sel.value=cur;
  const sev=document.getElementById("aSev").value;
  let list=issues().list.filter(inPeriod);
  const ne=list.filter(i=>i.sev==="erro").length,nw=list.filter(i=>i.sev==="aviso").length,ni=list.filter(i=>i.sev==="info").length;
  document.getElementById("alertStats").innerHTML=`<div class="stat"><b style="color:var(--danger)">${ne}</b>erros</div><div class="stat"><b style="color:var(--warning)">${nw}</b>avisos</div><div class="stat"><b style="color:var(--primary)">${ni}</b>informações</div>`;
  if(sel.value==="__cov") list=list.filter(i=>i.type==="cobertura"); else if(sel.value) list=list.filter(i=>i.emp===sel.value);
  if(sev) list=list.filter(i=>i.sev===sev);
  const order={erro:0,aviso:1,info:2};
  list.sort((a,b)=>order[a.sev]-order[b.sev]||a.empName.localeCompare(b.empName)||(a.dates[0]||"").localeCompare(b.dates[0]||""));
  document.getElementById("alertList").innerHTML=list.length?list.map(i=>`<div class="issue-item ${i.sev}"><span class="badge ${i.sev==="erro"?"b-err":i.sev==="aviso"?"b-warn":"b-info"}">${i.sev}</span> <b>${esc(i.empName||"Equipe")}</b> — ${esc(i.msg)} ${i.dates[0]?`<a href="#" data-goto="${i.dates[0]}" class="small">ver na escala</a>`:""}</div>`).join(""):'<p class="muted">Nenhum alerta com esses filtros.</p>';
}
function copyWeeks(tid,from,n,to,reps,overwrite){
  let cnt=0; const emps=teamEmployees(tid,true);
  for(let k=0;k<reps;k++) for(let i=0;i<n*7;i++){
    const src=addDays(from,i), dst=addDays(to,k*n*7+i);
    for(const e of emps){ const en=entry(e,src); if(!en||en.s==="FE"||en.s==="AF"||!en.s||en.at) continue; if(!applicable(e,dst)||e.active===false) continue;
      const cur=entry(e,dst); if(cur&&cur.l) continue; if(cur&&!overwrite) continue;
      const ne={s:en.s}; for(const f of ["p","p2","in","out","b"]) if(en[f]!=null) ne[f]=en[f];
      (state.schedule[dst] ||= {})[e.id]=ne; cnt++; }
  }
  return cnt;
}
function renderGen(){
  { const {min}=dataBounds(team().id); const a=weekStartOf(min||C().ruleStart); let o="";
    for(let w=a; w<=addDays(weekStartOf(C().ruleStart),7*26); w=addDays(w,7)) o+=`<option value="${w}">${brFull(w)} a ${brFull(addDays(w,6))}</option>`;
    for(const id of ["cpFrom","cpTo"]){ const s=document.getElementById(id), v=s.value; s.innerHTML=o; if(v) s.value=v; }
    if(!document.getElementById("cpFrom").dataset.init){ const ws=weekStartOf(todayIso()<C().ruleStart?C().ruleStart:todayIso()); document.getElementById("cpFrom").value=ws; document.getElementById("cpTo").value=addDays(ws,7); document.getElementById("cpFrom").dataset.init=1; } }
  { const tid=team().id; const dem=teamPositions(tid).reduce((a,p)=>a+(p.demand||[]).reduce((x,y)=>x+(+y||0),0),0);
    const rot=teamEmployees(tid).filter(e=>isRotated(e)&&!e.dismissal); const cap=rot.length*(7-C().restsPerWeek);
    document.getElementById("capOut").innerHTML=`<b>Capacidade do turno</b> <span class="muted small">(conta fixa: quadro de funcionários × demanda cadastrada — não muda com a proposta; muda se você alterar funcionários ou demanda)</span><br> a demanda soma <b>${dem}</b> pessoas-dia por semana; ${rot.length} funcionário(s) CLT trabalhando ${7-C().restsPerWeek} dias dão <b>${cap}</b>. `+(cap<dem?`<span class="badge b-err">faltam ${dem-cap} pessoas-dia por semana</span> — nenhuma escala cobre tudo sem extras, acúmulo de posição ou revisão da demanda.`:`<span class="badge b-ok">sobra ${cap-dem}</span>`); }
  const sel=document.getElementById("gWeek"); const cur=sel.value;
  const ws0=weekStartOf(C().ruleStart); let o="";
  for(let i=0;i<26;i++){const w=addDays(ws0,7*i);o+=`<option value="${w}">${brFull(w)} a ${brFull(addDays(w,6))}</option>`;}
  sel.innerHTML=o; if(cur) sel.value=cur;
  document.getElementById("gConsec").value=document.getElementById("gConsec").dataset.touched?document.getElementById("gConsec").value:C().consecutiveOffs;
  if(ui.diagOpen) refreshDiag();
}
function teamsOrdered(){ const out=[]; for(const c of state.companies) for(const u of state.units.filter(x=>x.companyId===c.id)) for(const tm of state.teams.filter(x=>x.unitId===u.id)) out.push(tm); return out; }
function renderFunc(){
  const tms=teamsOrdered();
  document.getElementById("openTable").innerHTML='<thead><tr><th>Turno</th>'+DOW.map(d=>`<th>${d}</th>`).join("")+'</tr></thead><tbody>'+tms.map(tm=>`<tr><td>${esc(teamLabel(tm))}</td>`+DOW.map((_,i)=>`<td><input type="checkbox" data-open="${tm.id}|${i}" ${tm.openDays?.[i]!==false?"checked":""}></td>`).join("")+'</tr>').join("")+'</tbody>';
  if(!ui.calMonth) ui.calMonth=(C().ruleStart||todayIso()).slice(0,7);
  document.getElementById("calMonth").value=ui.calMonth;
  { const [yy,mm]=ui.calMonth.split("-").map(Number); document.getElementById("calMonthLabel").textContent=MESES[mm-1]+" de "+yy; }
  const [y,m]=ui.calMonth.split("-").map(Number); const first=ui.calMonth+"-01"; const n=new Date(Date.UTC(y,m,0)).getUTCDate();
  let h='<thead><tr><th>Dia</th><th>Feriado</th><th>Nome</th>'+tms.map(tm=>`<th class="small">${esc(compOf(tm)?.name||"")}<br>${esc(unitOf(tm)?.name||"")}<br><b>${esc(tm.name)}</b></th>`).join("")+'<th></th></tr></thead><tbody>';
  for(let i=0;i<n;i++){ const d=addDays(first,i); const c=state.calendar[d]||{};
    h+=`<tr class="${dow(d)===0?"sunrow":""}"><td class="d">${DOW[dow(d)]} ${br(d)}</td><td><input type="checkbox" data-hol="${d}" ${c.holiday?"checked":""}></td><td><input data-holname="${d}" value="${esc(c.name||"")}" placeholder="—" style="width:200px"></td>`;
    for(const tm of tms){ const cl=closureFor(tm.id,d); const cls=cl?.closed?(cl.weekly&&!c.t?.[tm.id]?"w":"f"):cl?"h":"o"; const lab=cl?.closed?"Fechado":cl?"Feriado":"Aberto";
      h+=`<td><span class="calc ${cls}" data-cal="${tm.id}|${d}" title="${esc(cl?.name||"")}">${lab}</span></td>`; }
    h+=`<td class="small"><a href="#" data-calall="${d}|F">fechar todos</a> · <a href="#" data-calall="${d}|A">abrir todos</a></td></tr>`;
  }
  document.getElementById("calTable").innerHTML=h+'</tbody>';
}
function calSet(tid,d,v){ const c=(state.calendar[d] ||= {name:"",holiday:false,t:{}}); c.t ||= {};
  const tm=state.teams.find(x=>x.id===tid); const weeklyClosed=tm?.openDays?.[dow(d)]===false;
  if(v==="F"){ if(weeklyClosed) delete c.t[tid]; else c.t[tid]="F"; }
  else { if(weeklyClosed) c.t[tid]="A"; else delete c.t[tid]; }
  if(!c.name&&!c.holiday&&!Object.keys(c.t).length) delete state.calendar[d]; }
function renderCad(){
  const tid=team().id; const poss=teamPositions(tid);
  // funcionários
  const row=e=>{ const bs=bankSaldo(e); return `<tr><td>${empLabel(e)}</td><td>${e.sex==="F"?"F":e.sex==="M"?"M":'<span class="badge b-warn">?</span>'}</td><td>${esc(TYPES[e.type||"CLT"]||e.type)}</td>
    <td>${(e.positions||[]).map((p,i)=>{const P=posById(p);return P?`<span class="chip" style="background:${P.color}22;color:${P.color}">${esc(P.name)}${i===0?" ★":""}</span>`:"";}).join("")}</td>
    <td class="small">${(()=>{ const r=horarioAtual(e); if(!r) return isRotated(e)?'<span class="badge b-warn">sem horário</span>':'<span class="muted">—</span>'; const c=horarioCalc(r); return `${c.entrada}–${c.saida}<br><span class="muted">int. ${c.intIni}–${c.intFim}</span>`+(fichaPendente(e)?'<br><span class="badge b-warn">ficha pendente</span>':""); })()}</td>
    <td class="small">${bankTxt(e)}</td>
    <td class="small muted" style="max-width:260px">${(()=>{ const r=bankResumo(e); return (r?`<span title="Composição do banco">Banco: ${esc(r)}</span>`:"")+(r&&e.notes?"<br>":"")+esc(e.notes||""); })()}</td><td><button class="secondary sm" data-edit-emp="${e.id}">Editar</button></td></tr>`; };
  const head='<thead><tr><th>Nome</th><th>Sexo</th><th>Tipo</th><th>Posições (★ principal)</th><th>Horário</th><th>Banco</th><th>Obs.</th><th></th></tr></thead>';
  const act=teamEmployees(tid,true).filter(e=>e.active!==false), off=teamEmployees(tid,true).filter(e=>e.active===false);
  document.getElementById("empTable").innerHTML=head+'<tbody>'+`<tr class="sep"><td colspan="8">Ativos (${act.length})</td></tr>`+act.map(row).join("")+`<tr class="sep"><td colspan="8">Desligados (${off.length}) — mantidos para registro; não entram nas regras nem no gerador</td></tr>`+(off.map(row).join("")||'<tr><td colspan="8" class="muted small">Nenhum.</td></tr>')+'</tbody>';
  // posições
  let h='<thead><tr><th>Posição</th><th>Sigla</th><th>Cor</th>'+DOW.map(d=>`<th>${d}</th>`).join("")+'<th>Pessoas aptas</th><th></th></tr></thead><tbody>';
  for(const p of poss){
    const apt=teamEmployees(tid).filter(e=>(e.positions||[]).includes(p.id)).length;
    h+=`<tr><td><input data-pos="${p.id}" data-f="name" value="${esc(p.name)}" style="width:130px"></td><td><input data-pos="${p.id}" data-f="short" value="${esc(p.short)}" style="width:60px" maxlength="4"></td><td><input type="color" data-pos="${p.id}" data-f="color" value="${esc(p.color)}"></td>`+
      DOW.map((_,i)=>`<td><input type="number" min="0" data-pos="${p.id}" data-f="d${i}" value="${+p.demand?.[i]||0}" style="width:52px"></td>`).join("")+
      `<td>${apt}</td><td><button class="ghost sm" data-del-pos="${p.id}">Excluir</button></td></tr>`;
  }
  document.getElementById("posTable").innerHTML=h+'</tbody>';
  document.getElementById("ovPos").innerHTML=poss.map(p=>`<option value="${p.id}">${esc(p.name)}</option>`).join("");
  const ovs=Object.entries(state.demandOverrides).filter(([k])=>poss.some(p=>k.endsWith("|"+p.id))).sort();
  document.getElementById("ovList").innerHTML=ovs.length?ovs.map(([k,v])=>{const [d,pid]=k.split("|");return `<span class="chip b-info">${DOW[dow(d)]} ${brFull(d)} · ${esc(posById(pid)?.name)}: ${v} <a href="#" data-del-ov="${esc(k)}">✕</a></span>`;}).join(" "):'<span class="muted small">Nenhum ajuste.</span>';
  // equipes
  document.getElementById("teamList").innerHTML=state.companies.map(c=>`<div style="margin:10px 0;padding:10px;border:1px solid var(--border);border-radius:10px">
    <div class="row"><b>Empresa</b><input data-ren="companies|${c.id}" value="${esc(c.name)}" style="width:220px"><button class="secondary sm" data-add-unit="${c.id}">+ Unidade</button><button class="ghost sm" data-del="companies|${c.id}">Excluir</button></div>
    ${state.units.filter(u=>u.companyId===c.id).map(u=>`<div style="margin:8px 0 0 24px">
      <div class="row"><span class="muted">Unidade</span><input data-ren="units|${u.id}" value="${esc(u.name)}" style="width:200px"><button class="secondary sm" data-add-team="${u.id}">+ Turno</button><button class="ghost sm" data-del="units|${u.id}">Excluir</button></div>
      ${state.teams.filter(t=>t.unitId===u.id).map(t=>`<div class="row" style="margin:4px 0 0 24px"><span class="muted">Turno</span><input data-ren="teams|${t.id}" value="${esc(t.name)}" style="width:160px"><span class="muted small">${state.employees.filter(e=>e.teamId===t.id).length} funcionário(s) · ${teamPositions(t.id).length} posição(ões)</span><button class="ghost sm" data-copy-pos="${t.id}" title="Copiar posições e demanda do turno selecionado no topo">Copiar posições do turno atual</button><button class="ghost sm" data-del="teams|${t.id}">Excluir</button></div>`).join("")}
    </div>`).join("")}</div>`).join("");
}
function renderRules(){
  const c=C();
  const set=(id,v)=>document.getElementById(id).value=v;
  set("cStart",c.ruleStart);set("cWeekMode",c.weekMode);set("cRests",c.restsPerWeek);set("cPreRests",c.preRestsPerWeek);set("cMaxConsec",c.maxConsecutive);
  set("cSunM",c.sundayWeeks.M);set("cSunF",c.sundayWeeks.F);set("cConsec",c.consecutiveOffs);set("cClosedRest",c.closedCountsAsRest?"1":"0");set("c8h24",c.use8h24?"1":"0");set("cAvisoHor",c.avisarHorario?"1":"0");
  { const ht=c.horarioTurno||{}; // horário padrão de cada turno
    document.getElementById("hTurnos").innerHTML=`<b>Horário padrão de cada turno</b> <span class="small muted">(opcional) usado só para conferir as 11h entre jornadas e a jornada de quem ainda não tem horário cadastrado ou é puxado para outro turno. Não vale como horário oficial: o funcionário assina o horário cadastrado na ficha dele.</span>
      <table class="list" style="margin-top:4px"><thead><tr><th>Turno</th><th>Entrada</th><th>Início do intervalo</th><th>Saída calculada</th><th></th></tr></thead><tbody>`+
      state.teams.map(t=>{ const p=ht[t.id], cc=p?horarioCalc({desde:c.ruleStart,entrada:p.entrada,intervalo:p.intervalo,jornada:jornadaPadrao()}):null;
        return `<tr><td>${esc(teamLabel(t))}</td><td><input type="time" data-ht="${esc(t.id)}" data-hk="entrada" value="${p?.entrada||""}"></td><td><input type="time" data-ht="${esc(t.id)}" data-hk="intervalo" value="${p?.intervalo||""}"></td>
          <td>${cc?(cc.intervaloOk?cc.saida:'<span class="badge b-warn">intervalo fora da jornada</span>'):'<span class="muted">—</span>'}</td><td>${p?`<a href="#" data-htdel="${esc(t.id)}">limpar</a>`:""}</td></tr>`; }).join("")+`</tbody></table>`; }
  if(document.getElementById("savedInfo")) document.getElementById("savedInfo").textContent=NUVEM_ON?"Os dados ficam no banco de dados (Firebase), compartilhados entre os usuários.":state.savedAt?"Último salvamento neste navegador: "+new Date(state.savedAt).toLocaleString("pt-BR"):"";
}

// ---------- pendências (Configuração, administrador) ----------
function renderPendencias(){
  const out=document.getElementById("pendOut"); if(!out) return;
  const L=[...(C().pendencias||[])].sort((a,b)=>(a.feito?1:0)-(b.feito?1:0));
  out.innerHTML=L.length?'<table class="list"><tbody>'+L.map(p=>`<tr><td style="width:28px"><input type="checkbox" data-pend-ok="${esc(p.id)}" ${p.feito?"checked":""}></td>
    <td${p.feito?' style="text-decoration:line-through;color:var(--muted)"':""}>${esc(p.texto)}</td>
    <td class="small muted" style="white-space:nowrap">${p.feito?"concluída em "+brFull(p.feito):"desde "+brFull(p.criado)}</td>
    <td><a href="#" data-pend-del="${esc(p.id)}" title="Remover">✕</a></td></tr>`).join("")+'</tbody></table>':'<p class="small muted">Nenhuma pendência.</p>';
}

// ---------- popover de célula ----------
let popCtx=null;
function openPop(td){
  const e=empById(td.dataset.e), d=td.dataset.d; const vt=td.dataset.vt||e.teamId; popCtx={e,d,vt};
  const s=stat(e,d), en=entry(e,d)||{}; const pop=document.getElementById("pop");
  if(s==="NA"){ pop.classList.add("hidden"); return; }
  const tid=vt; const poss=teamPositions(tid);
  const awayNote=en.at&&en.at!==vt?`<div class="note small" style="margin:6px 0">Neste dia trabalha em <b>${esc(teamLabel(state.teams.find(x=>x.id===en.at)))}</b>. ${vt===e.teamId?"Marcar algo aqui o traz de volta ao turno de origem.":""}</div>`:(vt!==e.teamId?`<div class="note small" style="margin:6px 0">Puxado de <b>${esc(teamLabel(state.teams.find(x=>x.id===e.teamId)))}</b>. "Trabalho" = trabalha aqui neste dia; "Limpar" devolve o dia ao turno de origem.</div>`:"");
  const cur=en.p||primaryPos(e);
  const opts=poss.map(p=>`<option value="${p.id}" ${p.id===cur?"selected":""}>${esc(p.name)}${(e.positions||[]).includes(p.id)?"":" (fora do cadastro)"}</option>`).join("");
  const cl=closureFor(tid,d);
  pop.innerHTML=`<div class="row"><b>${esc(e.name)}</b><span class="spacer"></span><span class="muted small">${DOW[dow(d)]} ${brFull(d)}</span></div>
   ${cl?`<div class="small muted">${esc(cl.name)}${cl.closed?" — loja fechada":""}</div>`:""}${awayNote}
   <div class="row" style="gap:6px;margin-top:6px">
   <label class="f" style="flex:1">Posição<select id="popPos">${opts}</select></label>
   <label class="f" style="flex:1">Acumula também<select id="popPos2"><option value="">— nenhuma —</option>${poss.map(p=>`<option value="${p.id}" ${p.id===en.p2?"selected":""}>${esc(p.name)}${(e.positions||[]).includes(p.id)?"":" (fora do cadastro)"}</option>`).join("")}</select></label></div>
   <div class="opts">
     <button data-s="T">Trabalho</button><button class="success" data-s="F">Folga</button><button class="secondary" data-s="FC">Folga comp.</button>
     <button class="secondary" data-s="FE">Férias</button><button class="secondary" data-s="AF">Afastamento</button><button class="ghost" data-s="">Limpar</button>
   </div>
   <label class="row small"><input type="checkbox" id="popLock" ${en.l?"checked":""}> travar (o gerador não altera)</label>
   <div class="small muted" style="margin-top:4px">"Acumula também": a pessoa cobre duas posições no dia (ex.: caixa + boqueta). Só você define; o gerador nunca acumula.</div>
   <div class="small muted" style="margin-top:6px">Atalhos: T trabalho · F folga · C comp. · V férias · A afast. · Del limpar · Esc fechar</div>`;
  const r=td.getBoundingClientRect(); pop.classList.remove("hidden");
  let left=r.left+window.scrollX-120, top=r.bottom+window.scrollY+6;
  left=Math.max(8,Math.min(left,window.scrollX+document.documentElement.clientWidth-300));
  if(r.bottom+260>window.innerHeight) top=r.top+window.scrollY-pop.offsetHeight-6;
  pop.style.left=left+"px"; pop.style.top=top+"px";
}
function setCell(s){
  if(!popCtx) return; const {e,d,vt}=popCtx; const en=entry(e,d)||{};
  if(vt&&vt!==e.teamId){ // linha de puxado
    if(s==="T"){ const p=document.getElementById("popPos")?.value; const p2=document.getElementById("popPos2")?.value; pullDay(e,d,vt,p); const ne=state.schedule[d][e.id]; if(p2&&p2!==p) ne.p2=p2; else delete ne.p2; if(document.getElementById("popLock")?.checked) ne.l=1; }
    else if(s===""){ unpullDay(e,d,vt); }
    else { uiAlert("Na linha de puxado use só Trabalho ou Limpar. Folgas, férias etc. se marcam no turno de origem."); return; }
    closePop(); changed(); return; }
  const p=document.getElementById("popPos")?.value; const l=document.getElementById("popLock")?.checked;
  state.schedule[d] ||= {};
  if(s==="") { if(l) state.schedule[d][e.id]={s:"",l:1}; else delete state.schedule[d][e.id]; }
  else { const ne={s}; if(s==="T"&&p) ne.p=p; const p2=document.getElementById("popPos2")?.value; if(s==="T"&&p2&&p2!==p) ne.p2=p2; if(l) ne.l=1;
    state.schedule[d][e.id]=ne; }
  if(state.schedule[d][e.id]&&state.schedule[d][e.id].s===""&&!l) delete state.schedule[d][e.id];
  if(!Object.keys(state.schedule[d]).length) delete state.schedule[d];
  closePop(); changed();
}
function closePop(){document.getElementById("pop").classList.add("hidden");popCtx=null;}

// ---------- modal funcionário ----------
function editEmployee(id){
  const isNew=!id; const e=isNew?{id:uid("f"),name:"",sex:"",teamId:team().id,type:"CLT",positions:[],active:true,shift:{start:"",end:"",breakMin:60},notes:"",bank:[]}:clone(empById(id));
  e.bank=e.bank||[];
  const poss=teamPositions(e.teamId);
  const host=document.getElementById("modalHost");
  host.innerHTML=`<div class="modal-bg"><div class="modal">
   <h2>${isNew?"Novo funcionário":"Editar funcionário"}</h2>
   <div class="formgrid">
    <label class="f">Nome<input id="mName" value="${esc(e.name)}"></label>
    <label class="f">Sexo<select id="mSex"><option value="" disabled ${!e.sex?"selected":""}>Selecione</option><option value="F" ${e.sex==="F"?"selected":""}>Feminino</option><option value="M" ${e.sex==="M"?"selected":""}>Masculino</option></select></label>
    <label class="f">Tipo de contrato<select id="mType">${Object.entries(TYPES).map(([k,v])=>`<option value="${k}" ${(e.type||"CLT")===k?"selected":""}>${v}</option>`).join("")}</select></label>
    <label class="f">Turno<select id="mTeam">${state.teams.map(t=>`<option value="${t.id}" ${t.id===e.teamId?"selected":""}>${esc(teamLabel(t))}</option>`).join("")}</select></label>
    <label class="f">Situação<span class="row" style="min-height:34px;border:1px solid var(--border);border-radius:8px;padding:0 10px"><input type="checkbox" id="mOff" ${e.active===false?"checked":""}> desligado</span></label>
   </div>
   <h3>Posições que pode atuar</h3>
   <div id="mPos">${poss.map(p=>`<div class="row small" style="margin:3px 0"><label class="row"><input type="checkbox" value="${p.id}" ${(e.positions||[]).includes(p.id)?"checked":""}> ${esc(p.name)}</label><label class="row muted"><input type="radio" name="mPrim" value="${p.id}" ${primaryPos(e)===p.id?"checked":""}> principal</label></div>`).join("")||'<span class="muted small">Cadastre posições para esta equipe.</span>'}</div>
   <h3>Horário de trabalho</h3>
   <div class="small muted">Oficializa o horário do funcionário; não muda a montagem da escala. Jornada de <b>${hm(jornadaPadrao())}</b> (aba Regras) + <b>1h</b> de intervalo. Vale a partir de ${br(C().ruleStart)} (escala 5x2).</div>
   <div class="formgrid" style="margin-top:6px">
    <label class="f">Entrada<input type="time" id="hEnt"></label>
    <label class="f">Início do intervalo<input type="time" id="hInt"></label>
    <label class="f">Vale a partir de<input type="date" id="hDesde"></label>
    <label class="f">Ficha assinada pelo funcionário em<input type="date" id="hCiencia"></label>
   </div>
   ${C().horarioTurno?.[e.teamId]?`<button type="button" class="secondary sm" id="hPadrao">Usar o horário padrão do turno (${esc(C().horarioTurno[e.teamId].entrada)})</button>`:""}
   <div id="hResumo" class="small" style="margin-top:4px"></div>
   <div id="hHist" class="small" style="margin-top:4px"></div>
   <h3>Banco de dias e horas</h3>
   <div class="small muted">Escolha o tipo e informe a quantidade. Feriado, folga trabalhada e hora extra somam; horas compensadas descontam; ajuste aceita + ou −. Cada folga "FC" marcada na escala desconta 1 dia automaticamente.</div>
   <div class="row small" style="margin:6px 0"><input type="date" id="bDate"><select id="bTipo">${Object.entries(BANK_TIPOS).map(([k,t])=>`<option value="${k}">${t.nome} (${t.kind==="h"?"horas":"dias"})</option>`).join("")}</select><input type="text" inputmode="decimal" id="bQty" placeholder="ex.: 2 ou 1,5" style="width:110px"><input id="bReason" placeholder="Motivo" style="flex:1;min-width:140px"><button class="sm" id="bAdd" type="button">Lançar</button></div>
   <div id="bList"></div>
   <label class="f" style="margin-top:8px">Observações<textarea id="mNotes" rows="2">${esc(e.notes||"")}</textarea></label>
   <div class="row" style="margin-top:14px">${isNew?"":'<button class="danger" id="mDel">Excluir</button><button class="secondary" id="mFicha" type="button">Imprimir ficha de horário</button>'}<span class="spacer"></span><button class="secondary" id="mCancel">Cancelar</button><button id="mSave">Salvar</button></div>
  </div></div>`;
  const $=s=>host.querySelector(s);
  const drawBank=()=>{ const tmp=Object.assign({},e); const bs=bankSaldo(tmp);
    $("#bList").innerHTML=(e.bank.length?'<table class="list"><thead><tr><th>Data</th><th>Tipo</th><th>Qtd.</th><th>Motivo</th><th></th></tr></thead><tbody>'+[...e.bank].sort((a,b)=>(a.date||"").localeCompare(b.date||"")).map(b=>`<tr><td>${brFull(b.date)||"—"}</td><td>${esc(BANK_TIPOS[bankTipo(b)].nome)}</td><td>${b.kind==="h"?hmSigned(b.qty):(b.qty>0?"+":"")+b.qty}</td><td>${esc(b.reason||"")}</td><td><a href="#" data-bdel="${b.id}">✕</a></td></tr>`).join("")+'</tbody></table>':'<span class="muted small">Nenhum lançamento.</span>')+
      `<div class="row small" style="margin-top:6px"><b>Saldo:</b> horas ${hmSigned(bs.hours)} · dias ${bs.days>0?"+":""}${bs.days} <span class="muted">(${bs.daysGross} lançados − ${bs.fcUsed} FC na escala${bs.fcUsed?": "+bs.fcDias.map(br).join(", "):""})</span></div>`; };
  // horário de trabalho
  e.horarios=limpaHorarios(e.horarios);
  { const cur=horarioAtual(e), hoje=todayIso();
    $("#hEnt").value=cur?.entrada||""; $("#hInt").value=cur?.intervalo||"";
    $("#hDesde").value=cur?.desde||(hoje>C().ruleStart?hoje:C().ruleStart); $("#hCiencia").value=cur?.ciencia||""; }
  const novoHorario=()=>{ const r={desde:$("#hDesde").value,entrada:$("#hEnt").value,intervalo:$("#hInt").value,jornada:jornadaPadrao()}; if($("#hCiencia").value) r.ciencia=$("#hCiencia").value; return r; };
  let avisoCiencia=false;
  const mudouHorario=()=>{ const vig=horarioEm(e,$("#hDesde").value||"9999-12-31"); if($("#hCiencia").value&&vig&&(vig.entrada!==$("#hEnt").value||vig.intervalo!==$("#hInt").value)){ $("#hCiencia").value=""; avisoCiencia=true; } };
  const drawHor=()=>{ const r=novoHorario();
    if(!r.entrada){ $("#hResumo").innerHTML='<span class="muted">Informe a entrada.</span>'; }
    else if(!r.intervalo){ $("#hResumo").innerHTML='<span class="muted">Informe o início do intervalo.</span>'; }
    else { const c=horarioCalc(r);
      $("#hResumo").innerHTML=`<b>Saída: ${c.saida}</b> · intervalo ${c.intIni}–${c.intFim} · ${hm(c.jornada)} por dia, ${hm(c.semanal)} por semana (5 dias)`+
        (c.noturno?`<br><span class="badge b-info">${hm(c.noturno)} de relógio entre 22h e 5h = ${hm(c.noturnoFicto)} pela hora noturna reduzida (52min30s): sai ${hm(c.reducao)} mais cedo; adicional noturno sobre essas horas</span>`:"")+
        (c.intervaloOk?"":'<br><span class="badge b-warn">O intervalo deve começar ao menos 1h depois da entrada e terminar ao menos 1h antes da saída.</span>')+
        (avisoCiencia?'<br><span class="badge b-warn">O horário mudou: imprima a ficha nova e colha a assinatura do funcionário.</span>':""); }
    const hs=[...e.horarios].reverse();
    $("#hHist").innerHTML=hs.length?'<b>Histórico</b> <span class="muted">(para corrigir um erro de digitação, mantenha a mesma data de vigência)</span><table class="list"><thead><tr><th>Vale a partir de</th><th>Horário</th><th>Jornada</th><th>Ficha</th><th></th></tr></thead><tbody>'+
      hs.map(h=>`<tr><td>${brFull(h.desde)}</td><td>${esc(horarioTxt(h))}</td><td>${hm(h.jornada)}</td><td>${h.ciencia?"assinada em "+brFull(h.ciencia):'<span class="badge b-warn">ficha pendente</span>'}</td><td><a href="#" data-hdel="${esc(h.desde)}" title="Remover este horário">✕</a></td></tr>`).join("")+'</tbody></table>':'<span class="muted">Nenhum horário cadastrado ainda.</span>'; };
  $("#hEnt").addEventListener("input",()=>{ const s=parseHM($("#hEnt").value); if(s!=null&&!$("#hInt").value) $("#hInt").value=fmtHM(s+240); mudouHorario(); drawHor(); });
  $("#hInt").addEventListener("input",()=>{ mudouHorario(); drawHor(); });
  if($("#hPadrao")) $("#hPadrao").onclick=()=>{ const p=C().horarioTurno?.[$("#mTeam")?.value||e.teamId]||C().horarioTurno?.[e.teamId]; if(!p) return; $("#hEnt").value=p.entrada; $("#hInt").value=p.intervalo; mudouHorario(); drawHor(); }; $("#hDesde").addEventListener("change",drawHor); $("#hCiencia").addEventListener("change",()=>{ avisoCiencia=false; drawHor(); });
  $("#hHist").onclick=ev=>{ const a=ev.target.closest("[data-hdel]"); if(!a) return; ev.preventDefault(); e.horarios=e.horarios.filter(h=>h.desde!==a.dataset.hdel); drawHor(); };
  const aplicaHorario=()=>{ const r=novoHorario(); if(!r.entrada&&!r.intervalo) return true;
    if(!r.entrada||!r.intervalo||!r.desde){ uiAlert("Horário de trabalho: informe entrada, início do intervalo e a data a partir da qual vale."); return false; }
    if(!horarioCalc(r).intervaloOk){ uiAlert("Horário de trabalho: o intervalo deve começar ao menos 1h depois da entrada e terminar ao menos 1h antes da saída."); return false; }
    const vig=horarioEm(e,r.desde);
    if(vig&&vig.entrada===r.entrada&&vig.intervalo===r.intervalo&&vig.jornada===r.jornada){ // horário igual: só atualiza a data da assinatura
      if((vig.ciencia||"")!==(r.ciencia||"")){ if(r.ciencia) vig.ciencia=r.ciencia; else delete vig.ciencia; } return true; }
    e.horarios=limpaHorarios(e.horarios.filter(h=>h.desde!==r.desde).concat([r])); return true; };
  if($("#mFicha")) $("#mFicha").onclick=()=>{ const tmp=clone(e); tmp.name=$("#mName").value.trim()||e.name; const r=novoHorario();
    if(r.entrada&&r.intervalo&&r.desde&&horarioCalc(r).intervaloOk) tmp.horarios=limpaHorarios(e.horarios.filter(h=>h.desde!==r.desde).concat([r]));
    if(!horarioAtual(tmp)){ uiAlert("Cadastre o horário de trabalho antes de imprimir a ficha."); return; } imprimirFichas([tmp]); };
  enhanceDates(host);
  drawBank(); drawHor();
  $("#bAdd").onclick=()=>{ let q=parseFloat(String($("#bQty").value).replace(",",".")); if(!q){uiAlert("Informe a quantidade.");return;}
    const tp=$("#bTipo").value, t=BANK_TIPOS[tp]; if(t.sinal) q=Math.abs(q)*t.sinal; // o tipo define se soma ou desconta (ajuste usa o sinal digitado)
    e.bank.push({id:uid("b"),date:$("#bDate").value,kind:t.kind,tipo:tp,qty:t.kind==="h"?Math.round(q*60):q,reason:limpaTxt($("#bReason").value)}); $("#bQty").value="";$("#bReason").value=""; drawBank(); };
  $("#bList").onclick=ev=>{const a=ev.target.closest("[data-bdel]");if(!a)return;ev.preventDefault();e.bank=e.bank.filter(b=>b.id!==a.dataset.bdel);drawBank();};
  $("#mCancel").onclick=()=>host.innerHTML="";
  if($("#mDel")) $("#mDel").onclick=async ()=>{ if(!(await uiConfirm("Excluir "+e.name+" e toda a escala dele? Para quem saiu da empresa, prefira marcar desligado e manter o registro."))) return;
    state.employees=state.employees.filter(x=>x.id!==e.id); for(const d in state.schedule) delete state.schedule[d][e.id]; host.innerHTML=""; changed(); };
  $("#mSave").onclick=()=>{
    e.name=$("#mName").value.trim(); if(!e.name){uiAlert("Informe o nome.");return;}
    if(!$("#mSex").value){uiAlert("Informe o sexo: define a regra de domingos (homens 1 a cada "+C().sundayWeeks.M+" semanas, mulheres 1 a cada "+C().sundayWeeks.F+").");return;}
    e.sex=$("#mSex").value; e.type=$("#mType").value; e.teamId=$("#mTeam").value; e.notes=$("#mNotes").value; e.active=!$("#mOff").checked;
    const checked=[...host.querySelectorAll("#mPos input[type=checkbox]:checked")].map(x=>x.value);
    const prim=host.querySelector("input[name=mPrim]:checked")?.value;
    e.positions=prim&&checked.includes(prim)?[prim,...checked.filter(x=>x!==prim)]:checked;
    if(!aplicaHorario()) return;
    const i=state.employees.findIndex(x=>x.id===e.id); if(i>=0) state.employees[i]=e; else state.employees.push(e);
    host.innerHTML=""; changed();
  };
}

// ---------- puxar funcionário ----------
function pullDay(e,d,tid,p){ const day=(state.schedule[d] ||= {}); const en=day[e.id];
  const prev=en?.at?en.prev:(en&&en.s?(({l,...r})=>r)(en):null); const ne={s:"T",p,at:tid}; if(en?.at===tid&&en.p2&&en.p2!==p) ne.p2=en.p2; if(prev) ne.prev=prev; day[e.id]=ne; }
function unpullDay(e,d,tid){ const en=state.schedule[d]?.[e.id]; if(!en||en.at!==tid) return false;
  if(en.prev) state.schedule[d][e.id]=en.prev; else delete state.schedule[d][e.id];
  if(!Object.keys(state.schedule[d]).length) delete state.schedule[d]; return true; }
function pullInfoHtml(e,ds,tid){ return ds.map(d=>{const en=entry(e,d), s=stat(e,d); const here=en?.at===tid;
  if(closureFor(tid,d)?.closed) return `${DOW[dow(d)]} ${br(d)}: <span class="muted">turno fechado aqui (não inclui)</span>`;
  return `${DOW[dow(d)]} ${br(d)}: ${here?"já está aqui":s==="T"?(whereWorks(e,d)===e.teamId?"trabalha na origem → passa para cá":"já trabalha em outro turno → passa para cá"):s==="F"?"<b style='color:var(--danger)'>está de folga</b> (perderá a folga)":s==="FE"||s==="AF"?"<b style='color:var(--danger)'>férias/afastamento</b> (não altera)":s==="X"?"origem fechada":"sem definição na origem"}${en?.l?" · <b>travada</b> (não altera)":""}`;}).join("<br>"); }
function editGuest(eid){
  const tid=team().id, e=empById(eid); if(!e) return; const poss=teamPositions(tid);
  const cur=Object.keys(state.schedule).filter(d=>state.schedule[d]?.[eid]?.at===tid).sort();
  if(!cur.length){ uiAlert(e.name+" não tem dias neste turno."); return; }
  const p0=state.schedule[cur[0]][eid].p||poss[0]?.id;
  const host=document.getElementById("modalHost");
  host.innerHTML=`<div class="modal-bg"><div class="modal"><h2>${esc(e.name)} em ${esc(teamLabel(team()))}</h2>
   <p class="small muted">Origem: ${esc(teamLabel(state.teams.find(x=>x.id===e.teamId)))}. Dias atuais aqui (${cur.length}): ${cur.map(br).join(", ")}.</p>
   <div class="formgrid">
    <label class="f">De<input type="date" id="egFrom" value="${cur[0]}"></label><label class="f">Até<input type="date" id="egTo" value="${cur[cur.length-1]}"></label>
    <label class="f">Posição aqui<select id="egPos">${poss.map(p=>`<option value="${p.id}" ${p.id===p0?"selected":""}>${esc(p.name)}</option>`).join("")}</select></label>
   </div>
   <p class="small muted" style="margin-top:6px">Dias que saírem do período voltam para o turno de origem como estavam antes de ele ser puxado (ou ficam sem definição lá, se não havia nada). Para dias isolados, clique na célula da linha dele: "Trabalho" inclui o dia, "Limpar" devolve.</p>
   <div id="egInfo" class="small" style="margin-top:8px;max-height:220px;overflow:auto"></div>
   <div class="row" style="margin-top:14px"><button class="ghost" id="egDel" style="color:var(--danger)">Remover deste turno</button><span class="spacer"></span><button class="secondary" id="egCancel">Cancelar</button><button id="egOk">Salvar período</button></div></div></div>`;
  const $=s=>host.querySelector(s); enhanceDates(host);
  const rng=()=>{ const ds=[]; for(let d=$("#egFrom").value; d&&d<=$("#egTo").value; d=addDays(d,1)) ds.push(d); return ds; };
  const info=()=>{ const ds=rng(), out=cur.filter(d=>!ds.includes(d)); $("#egInfo").innerHTML=(ds.length?pullInfoHtml(e,ds,tid):"<b>Período vazio.</b>")+(out.length?`<br><b>Voltam para a origem:</b> ${out.map(br).join(", ")}`:""); };
  $("#egFrom").onchange=info; $("#egTo").onchange=info; info();
  $("#egCancel").onclick=()=>host.innerHTML="";
  $("#egDel").onclick=async ()=>{ if(!(await uiConfirm("Remover "+e.name+" deste turno em todos os "+cur.length+" dia(s)?"))) return; let skip=0; for(const d of cur){ if(state.schedule[d][eid].l){skip++;continue;} unpullDay(e,d,tid); } host.innerHTML=""; changed(); if(skip) uiAlert(skip+" dia(s) travado(s) mantido(s)."); };
  $("#egOk").onclick=()=>{ const ds=rng(); if(!ds.length){ uiAlert("Informe um período válido (De ≤ Até)."); return; } const p=$("#egPos").value; let skip=0;
    for(const d of cur) if(!ds.includes(d)){ if(state.schedule[d][eid].l){skip++;continue;} unpullDay(e,d,tid); }
    for(const d of ds){ if(closureFor(tid,d)?.closed){ unpullDay(e,d,tid); continue; } const en=entry(e,d); if(en?.l||en?.s==="FE"||en?.s==="AF"){ if(!(en?.at===tid)) skip++; continue; } pullDay(e,d,tid,p); }
    host.innerHTML=""; changed(); if(skip) uiAlert(skip+" dia(s) não alterado(s): célula travada, férias ou afastamento."); };
}
function pullEmployee(){
  const tid=team().id, poss=teamPositions(tid);
  const cands=state.employees.filter(e=>e.teamId!==tid&&e.active!==false).sort((a,b)=>teamLabel(state.teams.find(x=>x.id===a.teamId)).localeCompare(teamLabel(state.teams.find(x=>x.id===b.teamId)))||a.name.localeCompare(b.name));
  const host=document.getElementById("modalHost"); const d0=ui.viewStart;
  host.innerHTML=`<div class="modal-bg"><div class="modal"><h2>Puxar funcionário para ${esc(teamLabel(team()))}</h2>
   <p class="small muted">Para casos excepcionais. Nos dias escolhidos a pessoa trabalha aqui e não no turno de origem. O dia conta para as regras dela (folgas, dias seguidos, domingos) e aparece como "↗" na escala de origem.</p>
   <div class="formgrid">
    <label class="f" style="grid-column:1/-1">Funcionário<select id="plEmp">${cands.map(e=>`<option value="${e.id}">${esc(e.name)} — ${esc(teamLabel(state.teams.find(x=>x.id===e.teamId)))} (${esc(posById(primaryPos(e))?.name||"")})</option>`).join("")}</select></label>
    <label class="f">De<input type="date" id="plFrom" value="${d0}"></label><label class="f">Até<input type="date" id="plTo" value="${d0}"></label>
    <label class="f">Posição aqui<select id="plPos">${poss.map(p=>`<option value="${p.id}">${esc(p.name)}</option>`).join("")}</select></label>
   </div><div id="plInfo" class="small" style="margin-top:8px"></div>
   <div class="row" style="margin-top:14px"><span class="spacer"></span><button class="secondary" id="plCancel">Cancelar</button><button id="plOk">Puxar</button></div></div></div>`;
  const $=s=>host.querySelector(s); enhanceDates(host);
  const info=()=>{ const e=empById($("#plEmp").value); if(!e) return; const ds=[]; for(let d=$("#plFrom").value; d&&d<=$("#plTo").value; d=addDays(d,1)) ds.push(d);
    const pm=poss.find(p=>p.name===posById(primaryPos(e))?.name); if(pm) $("#plPos").value=pm.id;
    $("#plInfo").innerHTML=pullInfoHtml(e,ds,tid); };
  for(const id of ["#plEmp","#plFrom","#plTo"]) $(id).onchange=info; info();
  $("#plCancel").onclick=()=>host.innerHTML="";
  $("#plOk").onclick=()=>{ const e=empById($("#plEmp").value); if(!e) return; const p=$("#plPos").value; let n=0,skip=0;
    for(let d=$("#plFrom").value; d&&d<=$("#plTo").value; d=addDays(d,1)){ const en=entry(e,d); if(closureFor(tid,d)?.closed) continue; if(en?.l||en?.s==="FE"||en?.s==="AF"){skip++;continue;} pullDay(e,d,tid,p); n++; }
    host.innerHTML=""; changed(); if(skip) uiAlert(skip+" dia(s) não alterado(s): célula travada, férias ou afastamento."); };
}
