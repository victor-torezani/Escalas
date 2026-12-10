// Escala de Trabalho — diálogos, importação/exportação, eventos e inicialização
"use strict";
// ---------- diálogos (funcionam também como página publicada, onde alert/confirm/prompt são bloqueados) ----------
function uiDialog(msg,{ok="OK",cancel=null,input=null}={}){ return new Promise(res=>{
  const host=document.getElementById("dlgHost"); const wrap=document.createElement("div"); wrap.className="modal-bg"; wrap.style.zIndex=300;
  wrap.innerHTML=`<div class="modal" style="max-width:460px"><div class="dlgmsg" style="white-space:pre-wrap;line-height:1.45"></div>${input!==null?'<input class="dlgin" style="width:100%;margin-top:10px">':""}<div class="row" style="margin-top:16px"><span class="spacer"></span>${cancel?`<button class="secondary dlgno">${cancel}</button>`:""}<button class="dlgok">${ok}</button></div></div>`;
  wrap.querySelector(".dlgmsg").textContent=String(msg); const inp=wrap.querySelector(".dlgin"); if(inp) inp.value=input;
  const done=v=>{ document.removeEventListener("keydown",key,true); wrap.remove(); res(v); };
  const key=e=>{ if(e.key==="Escape"){ e.preventDefault(); e.stopPropagation(); done(input!==null?null:false); } else if(e.key==="Enter"){ e.preventDefault(); e.stopPropagation(); done(input!==null?inp.value:true); } };
  wrap.querySelector(".dlgok").onclick=()=>done(input!==null?inp.value:true); const no=wrap.querySelector(".dlgno"); if(no) no.onclick=()=>done(input!==null?null:false);
  document.addEventListener("keydown",key,true); host.appendChild(wrap); (inp||wrap.querySelector(".dlgok")).focus(); }); }
function uiAlert(msg){ return uiDialog(msg); }
function uiConfirm(msg){ return uiDialog(msg,{ok:"Confirmar",cancel:"Cancelar"}); }
function uiPrompt(msg,def=""){ return uiDialog(msg,{ok:"OK",cancel:"Cancelar",input:def}); }

// ---------- import/export ----------
function exportName(){ const nw=new Date(), z=n=>String(n).padStart(2,"0"); return `Dados - ${nw.getFullYear()}-${z(nw.getMonth()+1)}-${z(nw.getDate())} ${z(nw.getHours())}h${z(nw.getMinutes())}.json`; }
let dlCap; // capacidade de download da página publicada (undefined = não verificado)
if(window.claude&&typeof window.claude.use==="function") window.claude.use("downloads").then(d=>{dlCap=d;}).catch(()=>{dlCap=null;}); else dlCap=null;
async function exportJson(){
  const txt=JSON.stringify(state,null,2), name=exportName();
  if(window.claude&&typeof window.claude.use==="function"){ // página publicada: download pela plataforma
    let d=dlCap; if(d===undefined){ try{ d=await window.claude.use("downloads"); }catch(e){ d=null; } dlCap=d; }
    if(d){ try{ await d.save({filename:name,data:txt}); return; }catch(e){ if(e&&e.code==="declined") return; if(e&&e.code==="rate_limited"){ uiAlert("Já há um download aguardando confirmação. Tente de novo em instantes."); return; } } }
    return copyJsonDialog(txt,name); }
  const blob=new Blob([txt],{type:"application/json"});
  const a=document.createElement("a"); a.href=URL.createObjectURL(blob); a.download=name; a.click(); setTimeout(()=>URL.revokeObjectURL(a.href),2000);
  if(window.cloudBackupDone) cloudBackupDone();
}
function copyJsonDialog(txt,name){ const host=document.getElementById("modalHost");
  host.innerHTML=`<div class="modal-bg"><div class="modal"><h2>Exportar dados</h2><p class="small muted">O download não está disponível aqui. Copie o texto abaixo e cole num arquivo chamado <b>${esc(name)}</b> (ou num e-mail/nota para guardar).</p><textarea id="cpTxt" readonly style="width:100%;height:220px;font:12px monospace"></textarea><div class="row" style="margin-top:12px"><span class="spacer"></span><button class="secondary" id="cpClose">Fechar</button><button id="cpCopy">Copiar</button></div></div></div>`;
  host.querySelector("#cpTxt").value=txt; host.querySelector("#cpClose").onclick=()=>host.innerHTML="";
  host.querySelector("#cpCopy").onclick=async()=>{ try{ await navigator.clipboard.writeText(txt); host.querySelector("#cpCopy").textContent="Copiado ✓"; }catch(e){ const ta=host.querySelector("#cpTxt"); ta.select(); uiAlert("Não consegui copiar automaticamente. O texto está selecionado: use Copiar do teclado/menu."); } }; }
async function importText(txt){
  let o; try{o=JSON.parse(txt);}catch(e){uiAlert("JSON inválido: "+e.message);return;}
  if(!o||o.app!=="escala-5x2"){ if(!(await uiConfirm("Este arquivo não parece ser da Escala de Trabalho. Importar mesmo assim?"))) return; }
  if(!(await uiConfirm("Substituir todos os dados atuais pelos do arquivo? Exporte antes se quiser guardar uma cópia."))) return;
  window.__copiaExtra=true; // guarda uma cópia de tudo antes de substituir
  state=defaults(o); ui.team=state.teams[0].id; changed(); populateTeams();
}

// ---------- eventos ----------
function populateTeams(){
  if(!state.teams.some(t=>t.id===ui.team)) ui.team=state.teams[0].id;
  const t=team(), u=unitOf(t), c=compOf(t);
  const cs=document.getElementById("compSel"), us=document.getElementById("unitSel"), ts=document.getElementById("teamSel");
  cs.innerHTML=state.companies.map(x=>`<option value="${x.id}">${esc(x.name)}</option>`).join(""); cs.value=c?.id||"";
  us.innerHTML=state.units.filter(x=>x.companyId===c?.id).map(x=>`<option value="${x.id}">${esc(x.name)}</option>`).join(""); us.value=u?.id||"";
  ts.innerHTML=state.teams.filter(x=>x.unitId===u?.id).map(x=>`<option value="${x.id}">${esc(x.name)}</option>`).join(""); ts.value=t.id;
}
async function applyScheduleUpdate(){
  const U=SCHEDULE_UPDATE; if(!U||state.scheduleRev===U.rev) return;
  const hasData=Object.keys(state.schedule||{}).length>0;
  if(hasData&&!(await uiConfirm("Recarregar a escala só com os dados da planilha \"ESCALA 5X2 - BLD (rev1)\"?\n\nApaga da escala tudo o que não está na planilha (inclusive o que foi gerado ou editado no aplicativo, em todos os turnos). Funcionários, posições, funcionamento e regras ficam como estão.\n\nDica: se quiser guardar a escala atual, cancele, use Exportar JSON e reabra o arquivo."))) return;
  const norm=s=>String(s||"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().trim();
  const out={}; const miss=new Set(); let n=0;
  for(const [d,day] of Object.entries(U.schedule)) for(const [eid,en] of Object.entries(day)){
    let e=empById(eid);
    if(!e){ const nm=norm(U.names?.[eid]); e=state.employees.find(x=>x.teamId===U.team&&norm(x.name).split(" ")[0]===nm); }
    if(!e){ miss.add(U.names?.[eid]||eid); continue; }
    const ne=Object.assign({},en);
    if(ne.p&&!posById(ne.p)){ const want=ne.p.replace(U.team+"-",""); const p=teamPositions(e.teamId).find(q=>norm(q.name).startsWith(want.slice(0,4))); if(p) ne.p=p.id; else delete ne.p; }
    (out[d] ||= {})[e.id]=ne; n++; }
  state.schedule=out; state.scheduleRev=U.rev; save(); invalidate();
  if(hasData) setTimeout(()=>uiAlert("Escala atualizada: "+n+" células de "+Object.keys(out).length+" dias."+(miss.size?"\nNão encontrados no cadastro (ignorados): "+[...miss].join(", "):"")),50);
}
function init(){
  applyScheduleUpdate();
  enhanceDates(document);
  ui.team=state.teams[0].id;
  ui.viewStart=weekStartOf(todayIso()); // ao abrir/recarregar: semana atual; trocar de aba mantém o período
  populateTeams();
  document.getElementById("teamSel").onchange=e=>{ui.team=e.target.value;populateTeams();invalidate();render();if(ui.diagOpen)refreshDiag("turno alterado");};
  document.getElementById("unitSel").onchange=e=>{const t=state.teams.find(x=>x.unitId===e.target.value); if(!t){uiAlert("Esta unidade ainda não tem turno. Crie em Cadastros.");populateTeams();return;} ui.team=t.id;populateTeams();invalidate();render();};
  document.getElementById("compSel").onchange=e=>{const us=state.units.filter(u=>u.companyId===e.target.value).map(u=>u.id); const t=state.teams.find(x=>us.includes(x.unitId)); if(!t){uiAlert("Esta empresa ainda não tem unidade/turno. Crie em Cadastros.");populateTeams();return;} ui.team=t.id;populateTeams();invalidate();render();};
  document.getElementById("tabs").onclick=e=>{const b=e.target.closest(".tab");if(!b)return;ui.tab=b.dataset.tab;
    document.querySelectorAll(".tab").forEach(x=>x.classList.toggle("active",x===b));
    document.querySelectorAll("section[id^=tab-]").forEach(s=>s.classList.toggle("hidden",s.id!=="tab-"+ui.tab)); closePop(); render();};
  document.getElementById("cfgBtn").onclick=()=>{ if(!ehAdmin()) return; ui.tab="config"; document.querySelectorAll(".tab").forEach(x=>x.classList.remove("active"));
    document.querySelectorAll("section[id^=tab-]").forEach(s=>s.classList.toggle("hidden",s.id!=="tab-config")); closePop(); render(); };
  document.getElementById("prevBtn").onclick=()=>{ui.viewStart=addDays(ui.viewStart,-7);render();};
  document.getElementById("nextBtn").onclick=()=>{ui.viewStart=addDays(ui.viewStart,7);render();};
  document.getElementById("viewStart").onchange=e=>{if(e.target.value){ui.viewStart=weekStartOf(e.target.value);render();}};
  document.getElementById("viewWeeks").onchange=e=>{ui.viewWeeks=+e.target.value;render();};
  document.getElementById("showInactive").onchange=render; document.getElementById("showCoverage").onchange=render;
  document.getElementById("pullBtn").onclick=pullEmployee;
  document.getElementById("grid").addEventListener("click",e=>{
    const th=e.target.closest("th[data-day]"), nm=e.target.closest("td.name[data-row]");
    if(!(th||nm)||!(ui.lockMode||e.shiftKey)) return;
    if(ui.showBefore){ uiAlert("Volte para \"depois\" para travar."); return; }
    const tid=team().id, days=range(ui.viewStart,ui.viewWeeks*7);
    const showIn=document.getElementById("showInactive").checked;
    let cells=[];
    if(th){ const d=th.dataset.day; const emps=teamEmployees(tid,true).filter(x=>showIn||applicable(x,d)).concat(guestsIn(tid,[d])); cells=emps.filter(x=>!["NA","X"].includes(stat(x,d))).map(x=>[x.id,d]); }
    else { const x=empById(nm.dataset.row); cells=days.filter(d=>!["NA","X"].includes(stat(x,d))).map(d=>[x.id,d]); }
    const allLocked=cells.length&&cells.every(([id,d])=>state.schedule[d]?.[id]?.l);
    for(const [id,d] of cells){ const day=(state.schedule[d] ||= {}); const en=day[id];
      if(allLocked){ if(en){ delete en.l; if(!en.s) delete day[id]; } } else { if(en) en.l=1; else day[id]={s:"",l:1}; }
      if(!Object.keys(day).length) delete state.schedule[d]; }
    changed(); });
  document.getElementById("grid").onclick=e=>{ const gn=e.target.closest("td[data-guest]"); if(gn&&!e.shiftKey&&!ui.lockMode){ if(ui.showBefore){ uiAlert("Volte para \"depois\" para editar."); return; } editGuest(gn.dataset.guest); return; }
    const td=e.target.closest("td.c");if(!td)return;
    if(ui.showBefore){ uiAlert("Você está vendo a escala ANTES da proposta. Volte para \"depois\" para editar."); return; }
    if(e.shiftKey||ui.lockMode){ toggleLock(td.dataset.e,td.dataset.d); return; } openPop(td);};
  document.getElementById("lockModeBtn").onclick=()=>{ ui.lockMode=!ui.lockMode; document.body.classList.toggle("lockmode",ui.lockMode);
    const b=document.getElementById("lockModeBtn"); b.textContent="🔒 Travar células: "+(ui.lockMode?"SIM":"não"); b.className=ui.lockMode?"sm":"secondary sm"; };
  document.getElementById("reviewBar").onclick=e=>{ const b=e.target.closest("[data-rv]"); if(!b) return; const a=b.dataset.rv;
    if(a==="apply"){ window.__copiaExtra=true; applyReview(); } else if(a==="discard") discardReview(); else if(a==="toggle") toggleBefore(); else if(a==="list"){ document.querySelector('.tab[data-tab="gerar"]').click(); } };
  document.getElementById("pop").onclick=e=>{const b=e.target.closest("button[data-s]");if(b)setCell(b.dataset.s);};
  document.addEventListener("keydown",e=>{
    if(!popCtx){return;} if((e.target.tagName==="SELECT"||e.target.tagName==="INPUT")&&e.key!=="Escape"){ if(e.key==="Enter"&&e.target.tagName==="INPUT"){e.preventDefault();setCell("T");} return; }
    const k=e.key.toLowerCase(); const map={t:"T",f:"F",c:"FC",v:"FE",a:"AF",delete:"",backspace:""};
    if(k==="escape"){closePop();return;} if(k in map){e.preventDefault();setCell(map[k]);}
  });
  document.addEventListener("mousedown",e=>{if(popCtx&&!e.target.closest("#pop")&&!e.target.closest("td.c"))closePop();});
  // setor
  // resumo
  document.body.addEventListener("click",async e=>{
    const a=e.target.closest("[data-alert-emp]"); if(a){e.preventDefault();ui.tab="alertas";document.querySelector('.tab[data-tab="alertas"]').click();document.getElementById("aEmp").value=a.dataset.alertEmp;renderAlerts();return;}
    const g=e.target.closest("[data-goto]"); if(g){e.preventDefault();ui.viewStart=addDays(weekStartOf(g.dataset.goto),0);document.querySelector('.tab[data-tab="grade"]').click();return;}
    const ed=e.target.closest("[data-edit-emp]"); if(ed){editEmployee(ed.dataset.editEmp);return;}
    const dp=e.target.closest("[data-del-pos]"); if(dp){ if((await uiConfirm("Excluir a posição? Funcionários perdem essa posição."))){const id=dp.dataset.delPos;state.positions=state.positions.filter(p=>p.id!==id);state.employees.forEach(x=>x.positions=(x.positions||[]).filter(p=>p!==id));changed();} return;}
    const dov=e.target.closest("[data-del-ov]"); if(dov){e.preventDefault();delete state.demandOverrides[dov.dataset.delOv];changed();return;}
    const del=e.target.closest("[data-del]"); if(del){ const [kind,id]=del.dataset.del.split("|");
      const teamsAffected=kind==="teams"?[id]:kind==="units"?state.teams.filter(t=>t.unitId===id).map(t=>t.id):state.teams.filter(t=>state.units.some(u=>u.id===t.unitId&&u.companyId===id)).map(t=>t.id);
      if(state.teams.length-teamsAffected.length<1){uiAlert("Precisa haver ao menos um turno.");return;}
      if(state.employees.some(x=>teamsAffected.includes(x.teamId))){uiAlert("Mova ou exclua os funcionários desses turnos antes.");return;}
      if(!(await uiConfirm("Excluir? Posições dos turnos afetados também serão apagadas."))) return;
      state.teams=state.teams.filter(t=>!teamsAffected.includes(t.id)); state.positions=state.positions.filter(p=>!teamsAffected.includes(p.teamId));
      if(kind==="units"||kind==="companies") state.units=state.units.filter(u=>!(kind==="units"?u.id===id:u.companyId===id));
      if(kind==="companies") state.companies=state.companies.filter(c=>c.id!==id);
      populateTeams(); changed(); return; }
    const au=e.target.closest("[data-add-unit]"); if(au){const n=(await uiPrompt("Nome da unidade"));if(!n)return;state.units.push({id:uid("u"),companyId:au.dataset.addUnit,name:n});changed();return;}
    const at=e.target.closest("[data-add-team]"); if(at){const n=(await uiPrompt("Nome do turno (ex.: Dia, Noite)"));if(!n)return;const t={id:uid("t"),unitId:at.dataset.addTeam,name:n};state.teams.push(t);changed();return;}
    const cp=e.target.closest("[data-copy-pos]"); if(cp){const to=cp.dataset.copyPos, from=team().id; if(to===from){uiAlert("Selecione no topo o turno de origem.");return;}
      if(!(await uiConfirm("Copiar as posições e a demanda de "+teamLabel(team())+" para "+teamLabel(state.teams.find(x=>x.id===to))+"?")))return;
      for(const p of teamPositions(from)) if(!teamPositions(to).some(q=>q.name===p.name)) state.positions.push(Object.assign(clone(p),{id:uid("p"),teamId:to})); changed(); return;}
  });
  document.getElementById("aEmp").onchange=renderAlerts; document.getElementById("aSev").onchange=renderAlerts; 
  // cadastros
  document.getElementById("addEmpBtn").onclick=()=>editEmployee(null);
  document.getElementById("fichasBtn").onclick=()=>{ const L=teamEmployees(team().id).filter(e=>horarioAtual(e)); if(!L.length){ uiAlert("Nenhum funcionário deste turno tem horário cadastrado."); return; } imprimirFichas(L); };
  document.getElementById("quadroBtn").onclick=()=>imprimirQuadro(team().id);
  document.getElementById("horCsvBtn").onclick=exportarHorariosCsv;
  document.getElementById("addPosBtn").onclick=()=>{state.positions.push({id:uid("p"),teamId:team().id,name:"Nova posição",short:"NOV",color:"#607d8b",demand:[0,0,0,0,0,0,0]});changed();};
  document.getElementById("posTable").onchange=e=>{const i=e.target.closest("[data-pos]");if(!i)return;const p=posById(i.dataset.pos);const f=i.dataset.f;
    if(f.startsWith("d")){p.demand=p.demand||[0,0,0,0,0,0,0];p.demand[+f.slice(1)]=Math.max(0,+i.value||0);} else p[f]=i.value; changed();};
  document.getElementById("addOvBtn").onclick=()=>{const d=document.getElementById("ovDate").value,p=document.getElementById("ovPos").value;if(!d||!p){uiAlert("Informe data e posição.");return;}state.demandOverrides[d+"|"+p]=Math.max(0,+document.getElementById("ovQty").value||0);changed();};

  // funcionamento
  document.getElementById("openTable").onchange=e=>{const i=e.target.closest("[data-open]");if(!i)return;const [id,k]=i.dataset.open.split("|");const tm=state.teams.find(x=>x.id===id);tm.openDays ||= [true,true,true,true,true,true,true];tm.openDays[+k]=i.checked;changed();};
  document.getElementById("calTable").onclick=e=>{
    const c=e.target.closest("[data-cal]"); if(c){const [tid,d]=c.dataset.cal.split("|"); const cl=closureFor(tid,d); calSet(tid,d,cl?.closed?"A":"F"); changed(); return;}
    const a=e.target.closest("[data-calall]"); if(a){e.preventDefault();const [d,v]=a.dataset.calall.split("|"); for(const tm of state.teams) calSet(tm.id,d,v); changed();}
  };
  document.getElementById("calTable").onchange=e=>{
    const h=e.target.closest("[data-hol]"); if(h){const d=h.dataset.hol;const c=(state.calendar[d] ||= {name:"",holiday:false,t:{}});c.holiday=h.checked;if(c.holiday&&!c.name)c.name="Feriado";changed();return;}
    const nm=e.target.closest("[data-holname]"); if(nm){const d=nm.dataset.holname;const c=(state.calendar[d] ||= {name:"",holiday:false,t:{}});c.name=nm.value;if(!c.name&&!c.holiday&&!Object.keys(c.t||{}).length)delete state.calendar[d];changed();}
  };
  document.getElementById("calMonthLabel").onclick=()=>{ try{ document.getElementById("calMonth").showPicker(); }catch(e){} };
  document.getElementById("calMonth").onchange=e=>{if(e.target.value){ui.calMonth=e.target.value;render();}};
  const shiftMonth=k=>{const [y,m]=ui.calMonth.split("-").map(Number);const d=new Date(Date.UTC(y,m-1+k,1));ui.calMonth=d.toISOString().slice(0,7);render();};
  document.getElementById("calPrev").onclick=()=>shiftMonth(-1); document.getElementById("calNext").onclick=()=>shiftMonth(1);
  document.getElementById("addCompBtn").onclick=async ()=>{const n=(await uiPrompt("Nome da empresa"));if(!n)return;state.companies.push({id:uid("c"),name:n});changed();};
  document.getElementById("teamList").onchange=e=>{const i=e.target.closest("[data-ren]");if(!i)return;const [k,id]=i.dataset.ren.split("|");state[k].find(x=>x.id===id).name=i.value;populateTeams();changed();};
  // regras
  const cfgMap={cStart:v=>C().ruleStart=v,cWeekMode:v=>C().weekMode=v,cRests:v=>C().restsPerWeek=+v,cPreRests:v=>C().preRestsPerWeek=+v,cMaxConsec:v=>C().maxConsecutive=+v,
    cSunM:v=>C().sundayWeeks.M=+v,cSunF:v=>C().sundayWeeks.F=+v,cConsec:v=>C().consecutiveOffs=v,cClosedRest:v=>C().closedCountsAsRest=v==="1",c8h24:v=>C().use8h24=v==="1",cAvisoHor:v=>C().avisarHorario=v==="1"};
  // horário padrão de cada turno (aba Regras)
  // pendências (Configuração)
  document.getElementById("pendAdd").onclick=()=>{ if(!ehAdmin()) return; const i=document.getElementById("pendNova"), t=limpaTxt(i.value||"").trim().slice(0,300); if(!t) return;
    const L=C().pendencias=C().pendencias||[]; L.push({id:"p"+Date.now().toString(36),texto:t,criado:todayIso()}); i.value=""; changed(); renderPendencias(); };
  document.getElementById("pendNova").addEventListener("keydown",ev=>{ if(ev.key==="Enter") document.getElementById("pendAdd").click(); });
  document.getElementById("pendOut").addEventListener("change",ev=>{ const c=ev.target.closest("[data-pend-ok]"); if(!c||!ehAdmin()) return;
    const p=(C().pendencias||[]).find(x=>x.id===c.dataset.pendOk); if(!p) return; if(c.checked) p.feito=todayIso(); else delete p.feito; changed(); renderPendencias(); });
  document.getElementById("pendOut").addEventListener("click",async ev=>{ const a=ev.target.closest("[data-pend-del]"); if(!a) return; ev.preventDefault(); if(!ehAdmin()) return;
    if(!(await uiConfirm("Remover esta pendência?"))) return; C().pendencias=(C().pendencias||[]).filter(x=>x.id!==a.dataset.pendDel); changed(); renderPendencias(); });
  document.getElementById("hTurnos").addEventListener("change",ev=>{ const i=ev.target.closest("[data-ht]"); if(!i) return;
    const tid=i.dataset.ht, ht=C().horarioTurno=C().horarioTurno||{}, p=ht[tid]||{}; p[i.dataset.hk]=i.value;
    if(p.entrada&&!p.intervalo){ const s=parseHM(p.entrada); if(s!=null) p.intervalo=fmtHM(s+240); }
    if(p.entrada&&p.intervalo) ht[tid]={entrada:p.entrada,intervalo:p.intervalo}; else ht[tid]=p;
    C().horarioTurno=limpaHorarioTurno(ht); if(p.entrada&&p.intervalo) changed(); else renderRules(); });
  document.getElementById("hTurnos").addEventListener("click",ev=>{ const a=ev.target.closest("[data-htdel]"); if(!a) return; ev.preventDefault(); delete C().horarioTurno[a.dataset.htdel]; changed(); });
  for(const [id,fn] of Object.entries(cfgMap)) document.getElementById(id).onchange=e=>{if(e.target.value==="")return;fn(e.target.value);changed();};
  if(document.getElementById("resetBtn")) document.getElementById("resetBtn").onclick=async ()=>{if(!(await uiConfirm("Apagar todos os dados deste navegador e voltar aos dados iniciais? Exporte antes se quiser guardar.")))return;try{localStorage.removeItem(STORAGE_KEY);}catch(e){} state=defaults(SEED?clone(SEED):{});ui.team=state.teams[0].id;populateTeams();changed();};
  // gerar
  document.getElementById("gConsec").onchange=e=>e.target.dataset.touched="1";
  const period=()=>{const ws=document.getElementById("gWeek").value,n=+document.getElementById("gWeeks").value;return range(ws,n*7);};
  document.getElementById("genBtn").onclick=async ()=>{
    const ws=document.getElementById("gWeek").value,n=+document.getElementById("gWeeks").value,ow=document.getElementById("gOverwrite").value==="overwrite";
    if(ui.pending){ if(!(await uiConfirm("Há uma proposta em revisão. Descartá-la e gerar outra?"))) return; if(ui.showBefore) toggleBefore(); state.schedule=ui.pending.before; ui.pending=null; renderReview(); invalidate(); }
    const before=clone(state.schedule), endP=addDays(ws,n*7-1);
    const consec=document.getElementById("gConsec").value, tid=team().id;
    const rotOn=document.getElementById("gRot").value==="yes";
    if(rotOn&&document.getElementById("gMethod").value!=="opt"){ document.getElementById("gMethod").value="opt"; }
    if(rotOn){
      const btn=document.getElementById("genBtn"); btn.disabled=true; const tl=+document.getElementById("gTime").value;
      const T=companyTeams(tid).map(x=>x.id); if(!T.includes(tid)) T.unshift(tid); const days=range(ws,n*7);
      const short=()=>{ invalidate(); const by={}; let tot=0; for(const x of T){ let s=0; for(const d of days) s+=coverage(x,d).reduce((a,c)=>a+Math.max(0,c.need-c.have),0); by[x]=s; tot+=s; } return {by,tot}; };
      const errsIn=()=>issues().list; // recalculado por turno abaixo
      const errCount=()=>{ let k=0; for(const x of T) k+=computeIssues(x).list.filter(i=>i.sev==="erro"&&i.dates.some(d=>d>=ws&&d<=endP)&&(i.emp?empById(i.emp)?.teamId===x:true)).length; return k; };
      const step=(i,w,s)=>{ const el=document.getElementById("optSec"); if(el) el.textContent=`etapa ${i}/2 · semana ${w}/${n} · ${s}`; };
      const rolling=async(i,mode)=>{ const agg={status:"Optimal",ms:0,vars:0,loans:[]}; // semana a semana: cada semana já resolvida vira histórico da seguinte
        for(let k=0;k<n;k++){ const r=await generateOptimal(tid,addDays(ws,7*k),1,ow,consec,tl,s=>step(i,k+1,s),mode);
          agg.ms+=r.ms; agg.vars=Math.max(agg.vars,r.vars); agg.loans.push(...(r.loans||[])); if(!/optimal/i.test(r.status)) agg.status=r.status; }
        return agg; };
      document.getElementById("genOut").innerHTML=`<div class="note"><b>Otimizando a empresa toda (${T.length} turnos)…</b> <span id="optSec">etapa 1/2 · semana 1/${n} · 0</span> s (limite ${tl} s por semana). Etapa 1: sem rotação, para comparar. Etapa 2: com rotação permitida. Resolve semana a semana.</div>`;
      try{
        const r1=await rolling(1,1); const s1=short(), e1=errCount(); const sched1=state.schedule;
        state.schedule=clone(before); invalidate();
        const r2=await rolling(2,2); const s2=short(), e2=errCount();
        const useRot=r2.loans.length>0&&(s2.tot<s1.tot||(s2.tot===s1.tot&&e2<e1)); const approx=!/optimal/i.test(r1.status)||!/optimal/i.test(r2.status);
        if(!useRot){ state.schedule=sched1; invalidate(); }
        startReview(tid,ws,endP,before,T); invalidate();
        const st=r=>/optimal/i.test(r.status)?'<span class="badge b-ok">ótima</span>':/time/i.test(r.status)?'<span class="badge b-warn">tempo esgotado</span>':'<span class="badge b-info">'+esc(r.status)+'</span>';
        const tl2=x=>{ const t0=state.teams.find(y=>y.id===x); return (unitOf(t0)?.name||"")+" · "+t0.name; };
        const tab=`<table class="list" style="margin-top:8px;max-width:640px"><thead><tr><th>Turno</th><th class="r">Vagas descobertas sem rotação</th><th class="r">com rotação</th></tr></thead><tbody>${T.map(x=>`<tr><td>${esc(tl2(x))}</td><td class="r">${s1.by[x]}</td><td class="r"><b style="color:${s2.by[x]<s1.by[x]?"var(--success)":s2.by[x]>s1.by[x]?"var(--danger)":"inherit"}">${s2.by[x]}</b></td></tr>`).join("")}<tr><td><b>Total</b></td><td class="r"><b>${s1.tot}</b></td><td class="r"><b>${s2.tot}</b></td></tr><tr><td>Erros de regra no período</td><td class="r">${e1}</td><td class="r">${e2}</td></tr></tbody></table>`;
        const by={}; for(const l of r2.loans) (by[l.eid+"|"+l.to] ||= []).push(l);
        const lst=Object.values(by).map(ls=>{ const e=empById(ls[0].eid); return `<li><b>${esc(e.name)}</b> (${esc(tl2(e.teamId))}) → <b>${esc(tl2(ls[0].to))}</b> como ${esc(posById(ls[0].p)?.name||"")}: ${ls.map(l=>DOW[dow(l.d)]+" "+br(l.d)).join(", ")}</li>`; }).join("");
        document.getElementById("genOut").innerHTML=`<div class="note"><b>Avaliação de rotação — ${esc(compOf(team())?.name||"")}, ${brFull(ws)} a ${brFull(endP)}</b> · etapa 1 ${st(r1)} ${(r1.ms/1000).toFixed(1)} s · etapa 2 ${st(r2)} ${(r2.ms/1000).toFixed(1)} s
          ${tab}
          <p style="margin:10px 0 4px">${useRot?`<span class="badge b-ok">A rotação ajuda</span> cobre <b>${s1.tot-s2.tot}</b> vaga(s)-dia a mais com <b>${r2.loans.length}</b> dia(s) de empréstimo. A proposta em revisão (barra roxa) é a <b>com rotação</b>, nos ${T.length} turnos.`:`<span class="badge b-info">A rotação não compensa</span> ${r2.loans.length?"os empréstimos encontrados não cobrem mais vagas do que reorganizar as folgas dentro de cada turno.":"nenhum empréstimo cobre vaga que a reorganização das folgas não cubra."} A proposta em revisão é a <b>sem rotação</b>, nos ${T.length} turnos.`}</p>
          ${approx?`<p class="small"><span class="badge b-warn">aproximado</span> alguma semana esgotou o tempo; aumente o tempo máximo para uma comparação mais firme.</p>`:""}
          ${r2.loans.length?`<div class="small"><b>Empréstimos na solução com rotação:</b><ul style="margin:4px 0 0 18px">${lst}</ul></div>`:""}
          <p class="small muted">Empréstimo custa como ${ROT_SAME_UNIT}% de uma vaga descoberta (mesma unidade) ou ${ROT_OTHER_UNIT}% (outra unidade): só é usado quando cobre uma vaga. Não se monta Noite num dia seguida de Dia no outro (11h entre jornadas). Quem é emprestado aparece como "puxado" no turno que recebe; as regras dele continuam contadas no turno de origem.</p></div>`;
      }catch(err){ state.schedule=before; invalidate(); document.getElementById("genOut").innerHTML=`<div class="note"><span class="badge b-err">Falha no otimizador</span> ${esc(err.message)}</div>`; }
      finally{ btn.disabled=false; }
      ui.viewStart=ws; render(); if(ui.diagOpen) refreshDiag("após gerar a proposta"); return;
    }
    if(document.getElementById("gMethod").value==="opt"){
      const btn=document.getElementById("genBtn"); btn.disabled=true; const tl=+document.getElementById("gTime").value;
      if(ui.diagOpen) document.getElementById("diagOut").innerHTML='<p class="small muted">Gerando proposta… as sugestões serão atualizadas ao terminar.</p>';
      document.getElementById("genOut").innerHTML=`<div class="note"><b>Otimizando…</b> <span id="optSec">0</span> s (limite ${tl} s). Pode continuar olhando as outras abas.</div>`;
      generateOptimal(tid,ws,n,ow,consec,tl,s=>{const el=document.getElementById("optSec"); if(el) el.textContent=s;}).then(res=>{
        startReview(tid,ws,endP,before); invalidate(); const end=addDays(ws,n*7-1);
        const errs=issues().list.filter(i=>i.sev==="erro"&&i.dates.some(d=>d>=ws&&d<=end));
        let sh=0; const byDay=[]; for(const d of range(ws,n*7)){ const s=coverage(tid,d).filter(c=>c.need>c.have); sh+=s.reduce((a,c)=>a+c.need-c.have,0); if(s.length) byDay.push(DOW[dow(d)]+" "+br(d)+": "+s.map(c=>(c.need-c.have)+" "+c.pos.short).join(", ")); }
        const st=/optimal/i.test(res.status)?'<span class="badge b-ok">solução ótima</span>':/time/i.test(res.status)?'<span class="badge b-warn">tempo esgotado — melhor solução encontrada</span>':'<span class="badge b-info">'+esc(res.status)+'</span>';
        document.getElementById("genOut").innerHTML=`<div class="note"><b>Proposta otimizada (em revisão — aplique ou descarte na barra roxa)</b> em ${(res.ms/1000).toFixed(1)} s ${st} · ${res.vars} variáveis. ${errs.length?`<span class="badge b-err">${errs.length} erro(s) de regra</span> — o quadro não comporta todas as regras com as células fixas; veja Alertas.`:'<span class="badge b-ok">Sem erros de regra no período.</span>'} <b>${sh}</b> vaga(s)-dia descoberta(s) no período.</div>`+
          (byDay.length?`<div class="small">${byDay.map(esc).join("<br>")}</div>`:"")+`<p class="small muted">Vagas descobertas que sobram vêm do tamanho do quadro: nenhuma combinação de folgas cobre tudo.</p>`;
        ui.viewStart=ws; render(); if(ui.diagOpen) refreshDiag("após gerar a proposta");
      }).catch(err=>{ document.getElementById("genOut").innerHTML=`<div class="note"><span class="badge b-err">Falha no otimizador</span> ${esc(err.message)}. Use o método Rápido.</div>`; }).finally(()=>btn.disabled=false);
      return;
    }
    const t0=performance.now(); const log=generate(tid,ws,n,ow,consec); startReview(tid,ws,endP,before); invalidate();
    const errs=issues().list.filter(i=>i.sev==="erro"&&i.dates.some(d=>d>=ws&&d<=addDays(ws,n*7-1)));
    document.getElementById("genOut").innerHTML=`<div class="note"><b>Proposta gerada (em revisão — aplique ou descarte na barra roxa)</b> em ${Math.round(performance.now()-t0)} ms. ${errs.length?`<span class="badge b-err">${errs.length} erro(s) de regra no período</span> — veja a aba Alertas.`:'<span class="badge b-ok">Sem erros de regra no período.</span>'}</div>`+
      log.map(l=>`<div class="small"><b>Semana ${br(l.ws)}–${br(addDays(l.ws,6))}:</b> `+(l.def.filter(x=>x.short.length).map(x=>DOW[dow(x.d)]+" "+br(x.d)+" falta "+x.short.map(c=>(c.need-c.have)+" "+c.pos.short).join(", ")).join(" · ")||"todas as posições cobertas")+`</div>`).join("")+
      `<p class="small muted">Quando faltar gente mesmo com a proposta, a demanda é maior que o quadro disponível naquele dia: ajuste a demanda, chame extra ou habilite mais posições para quem é polivalente.</p>`;
    ui.viewStart=ws; render(); if(ui.diagOpen) refreshDiag("após gerar a proposta");
  };
  document.getElementById("clearBtn").onclick=async ()=>{const ds=period(); if(!(await uiConfirm("Limpar as células não travadas de "+brFull(ds[0])+" a "+brFull(ds[ds.length-1])+" em "+teamLabel(team())+"?")))return;
    const tid=team().id; const ids=new Set(teamEmployees(tid,true).map(e=>e.id)); for(const d of ds){const day=state.schedule[d];if(!day)continue;for(const id in day){ const en=day[id]; if(en.l) continue; if((ids.has(id)&&!(en.at&&en.at!==tid))||en.at===tid) delete day[id]; } if(!Object.keys(day).length) delete state.schedule[d];} changed();};
  const lockAll=v=>{const ds=period();const ids=new Set(teamEmployees(team().id,true).map(e=>e.id));for(const d of ds){const day=state.schedule[d];if(!day)continue;for(const id in day) if(ids.has(id)){ if(v) day[id].l=1; else delete day[id].l; }} changed();};
  document.getElementById("diagBtn").onclick=()=>{ ui.diagOpen=!ui.diagOpen; refreshDiag(); };
  document.getElementById("diagOut").addEventListener("click",e=>{ if(e.target.closest("[data-diagclose]")){ e.preventDefault(); ui.diagOpen=false; refreshDiag(); } });
  for(const id of ["gWeek","gWeeks"]) document.getElementById(id).addEventListener("change",()=>{ if(ui.diagOpen) refreshDiag("período alterado"); });
  document.getElementById("diagOut").onclick=async e=>{ const a=e.target.closest("[data-pull]"); if(!a) return; e.preventDefault(); const [eid,d,pid]=a.dataset.pull.split("|"); const tid=team().id;
    if(!(await uiConfirm("Puxar "+empById(eid).name+" para "+teamLabel(team())+" em "+brFull(d)+"?"))) return;
    (state.schedule[d] ||= {})[eid]={s:"T",p:pid,at:tid}; changed(); refreshDiag("funcionário puxado"); };
  document.getElementById("copyBtn").onclick=async ()=>{ const f=document.getElementById("cpFrom").value,n=+document.getElementById("cpN").value,to=document.getElementById("cpTo").value,r=+document.getElementById("cpRep").value,ow=document.getElementById("cpOverwrite").value==="overwrite";
    if(to<addDays(f,n*7)&&to>=f&&to!==f){ if(!(await uiConfirm("O destino se sobrepõe à origem. Continuar?"))) return; }
    if(to===f){uiAlert("Origem e destino iguais.");return;}
    const end=addDays(to,n*7*r-1);
    if(!(await uiConfirm(`Copiar ${n} semana(s) a partir de ${brFull(f)} para ${brFull(to)} até ${brFull(end)} (${r}x) em ${teamLabel(team())}?`))) return;
    const c=copyWeeks(team().id,f,n,to,r,ow); document.getElementById("copyOut").textContent=c+" célula(s) copiada(s). Confira os alertas: domingos e dias seguidos podem mudar na emenda entre ciclos.";
    ui.viewStart=to; changed(); };
  document.getElementById("lockBtn").onclick=()=>lockAll(true); document.getElementById("unlockBtn").onclick=()=>lockAll(false);
  // import/export
  document.getElementById("exportBtn").onclick=exportJson;
  document.getElementById("importBtn").onclick=()=>document.getElementById("fileInput").click();
  document.getElementById("fileInput").onchange=e=>{const f=e.target.files[0];if(!f)return;const r=new FileReader();r.onload=()=>importText(r.result);r.readAsText(f,"utf-8");e.target.value="";};
  document.getElementById("pasteBtn").onclick=()=>{const host=document.getElementById("modalHost");
    host.innerHTML=`<div class="modal-bg"><div class="modal"><h2>Colar JSON</h2><textarea id="pasteTxt" rows="12" style="width:100%"></textarea><div class="row" style="margin-top:10px"><span class="spacer"></span><button class="secondary" id="pCancel">Cancelar</button><button id="pOk">Importar</button></div></div></div>`;
    host.querySelector("#pCancel").onclick=()=>host.innerHTML=""; host.querySelector("#pOk").onclick=()=>{const t=host.querySelector("#pasteTxt").value;host.innerHTML="";importText(t);};};
  document.getElementById("printBtn").onclick=()=>{ if(window.claude&&typeof window.claude.use==="function"){ uiAlert("A impressão não está disponível na página publicada. Use o menu do navegador (Compartilhar → Imprimir) ou o arquivo no computador."); return; } window.print(); };
  try{ if(localStorage.getItem(OLD_KEY)){ const b=document.getElementById("oldBtn"); if(!b) throw 0; b.classList.remove("hidden"); b.onclick=()=>{const a=document.createElement("a");a.href=URL.createObjectURL(new Blob([localStorage.getItem(OLD_KEY)],{type:"application/json"}));a.download="escala-5x2-versao-anterior.json";a.click();}; } }catch(e){}
  render();
}
// ---------- permissões na tela (a permissão de verdade é verificada no servidor) ----------
function ehAdmin(){ return !window.NUVEM || NUVEM.isAdmin(); }
function ehEditor(){ return !window.NUVEM || NUVEM.isEditor(); }
function podeEditarTurno(tid){ return !window.NUVEM || NUVEM.podeEditarTime(tid); }
const SO_ADMIN="#tab-cadastros,#tab-funcionamento,#tab-regras,#importBtn,#pasteBtn,#resetBtn";
const SO_TURNO="#grid td,#pullBtn,#lockModeBtn,#genBtn,#clearBtn,#lockBtn,#unlockBtn,#copyBtn,#tab-gerar select,#tab-gerar input";
function bloqueio(e){
  if(!window.NUVEM) return;
  const t=e.target; if(!(t instanceof Element)) return;
  if(t.closest(".livre")) return; // impressões e exportações: liberadas para todos os níveis
  let msg=null;
  if(t.closest(SO_ADMIN)&&t.closest("button,input,select,textarea,a,label,[data-del-pos],[data-add-unit],[data-add-team],td")&&!ehEditor()) msg="Seu acesso é só de consulta.";
  else if(t.closest(SO_TURNO)&&!podeEditarTurno(ui.team)) msg="Seu acesso é só de consulta.";
  if(!msg) return;
  e.preventDefault(); e.stopPropagation(); e.stopImmediatePropagation();
  if(e.type==="click") uiAlert(msg);
}
for(const ev of ["click","change","input","dblclick"]) document.addEventListener(ev,bloqueio,true);

let iniciou=false;
function cloudReady(){ // chamado por nuvem.js depois do login e da primeira leitura do banco
  if(!iniciou){ iniciou=true; init();
  } else populateTeams();
  invalidate(); render();
}
if(NUVEM_ON){ document.body.classList.add("locked","nuvem"); } else init();

