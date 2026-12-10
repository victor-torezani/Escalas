// Escala de Trabalho — versão para celular (só consulta).
// Aparece sozinha em telas estreitas; computador e iPad continuam com a tela completa.
"use strict";
// "screen": na impressão a largura do papel é estreita e não deve ativar a versão de celular.
const MQ_CEL = window.matchMedia("screen and (max-width: 760px)");
let imprimindo = false;
function celModo(m) {
  if (window.MOBILE === m) return;
  window.MOBILE = m; document.body.classList.toggle("mobile", m);
  if (state.teams.length) { invalidate(); render(); }
}
window.MOBILE = MQ_CEL.matches;
document.body.classList.toggle("mobile", window.MOBILE);
MQ_CEL.addEventListener("change", e => { if (!imprimindo) celModo(e.matches); });
// Imprimir sempre usa a tela completa, mesmo no celular.
window.addEventListener("beforeprint", () => { imprimindo = true; celModo(false); });
window.addEventListener("afterprint", () => { imprimindo = false; celModo(MQ_CEL.matches); });
ui.mTab = "dia"; ui.mDay = null; ui.mEmp = null;

const STATUS_CEL = { F: ["Folga", "s-F"], FC: ["Folga comp.", "s-FC"], FE: ["Férias", "s-FE"], AF: ["Afastamento", "s-AF"], X: ["Fechado", "s-X"], NA: ["Desligado", "s-NA"], "": ["Sem definição", "s-empty"] };
function celDia(d) { return DOW[dow(d)] + " " + br(d); }
function celChip(e, d) {
  const s = stat(e, d), en = entry(e, d);
  if (s === "T") {
    const p = posById(en?.p || primaryPos(e)), p2 = en?.p2 ? posById(en.p2) : null;
    const outro = whereWorks(e, d) !== e.teamId ? state.teams.find(t => t.id === whereWorks(e, d)) : null;
    return `<span class="mchip" style="background:${p?.color || "#16a085"}">${esc(p?.name || "Trabalho")}${p2 ? " + " + esc(p2.name) : ""}</span>` + (outro ? ` <span class="small muted">em ${esc((unitOf(outro)?.name || "") + " " + outro.name)}</span>` : "");
  }
  const [txt, cls] = STATUS_CEL[s] || [s, ""];
  return `<span class="mchip ${cls}">${txt}</span>`;
}

function renderMobile() {
  const box = document.getElementById("mob"); if (!box || !ui.viewStart || !state.teams.length) return; // ainda iniciando
  const tid = team().id;
  if (!ui.mDay) ui.mDay = todayIso();
  const sel = document.getElementById("mTeam");
  sel.innerHTML = teamsOrdered().map(t => `<option value="${t.id}" ${t.id === tid ? "selected" : ""}>${esc(teamLabel(t))}</option>`).join("");
  document.querySelectorAll("#mTabs button").forEach(b => b.classList.toggle("on", b.dataset.m === ui.mTab));
  document.getElementById("mUser").textContent = document.getElementById("userInfo")?.textContent || "";
  const out = document.getElementById("mOut");
  out.innerHTML = ui.mTab === "dia" ? celRenderDia(tid) : ui.mTab === "func" ? celRenderFunc(tid) : celRenderAlertas(tid);
}

function celRenderDia(tid) {
  const d = ui.mDay, cl = closureFor(tid, d);
  let h = `<div class="mnav"><button data-mday="-1" aria-label="Dia anterior">‹</button><div class="mnavtxt"><b>${DOW[dow(d)]} ${brFull(d)}</b>${d === todayIso() ? ' <span class="badge b-info">hoje</span>' : ` <a href="#" data-mday="0">ir para hoje</a>`}</div><button data-mday="1" aria-label="Dia seguinte">›</button></div>`;
  if (cl) h += `<div class="mcard mclosed">${cl.closed ? "Fechado" : "Feriado"}: ${esc(cl.name || "")}</div>`;
  if (cl && cl.closed) return h;
  const emps = teamEmployees(tid, true).concat(state.employees.filter(x => x.teamId !== tid && entry(x, d)?.at === tid));
  let falta = 0;
  for (const p of teamPositions(tid)) {
    const who = emps.filter(e => worksAt(e, d, tid) && ((entry(e, d)?.p || primaryPos(e)) === p.id || entry(e, d)?.p2 === p.id));
    const need = demandFor(tid, p.id, d); if (!need && !who.length) continue;
    const cls = who.length < need ? "b-err" : who.length > need ? "b-warn" : "b-ok"; falta += Math.max(0, need - who.length);
    h += `<div class="mcard" style="border-left:6px solid ${p.color}"><div class="mrow"><b>${esc(p.name)}</b><span class="badge ${cls}">${who.length}/${need}</span></div>
      <div class="mnames">${who.map(e => esc(e.name) + (e.teamId !== tid ? ' <span class="small muted">(de outro turno)</span>' : "") + (entry(e, d)?.p2 === p.id ? ' <span class="small muted">(acumula)</span>' : "")).join("<br>") || '<span class="muted">ninguém</span>'}</div></div>`;
  }
  const own = teamEmployees(tid, true).filter(e => applicable(e, d));
  const grupos = [["Folga", ["F", "FC"]], ["Férias / afastamento", ["FE", "AF"]], ["Sem definição", [""]]];
  for (const [nome, sts] of grupos) {
    const ls = own.filter(e => sts.includes(stat(e, d))); if (!ls.length) continue;
    h += `<div class="mcard"><div class="mrow"><b>${nome}</b><span class="badge b-grey">${ls.length}</span></div><div class="mnames">${ls.map(e => esc(e.name) + (stat(e, d) === "FC" ? ' <span class="small muted">(comp.)</span>' : "")).join("<br>")}</div></div>`;
  }
  return h;
}

function celPeriodo() {
  const end = addDays(ui.viewStart, ui.viewWeeks * 7 - 1);
  return `<div class="mnav"><button data-mweek="-1" aria-label="Semana anterior">‹</button><div class="mnavtxt"><b>${br(ui.viewStart)} a ${br(end)}</b> <span class="small muted">(${ui.viewWeeks} sem.)</span></div><button data-mweek="1" aria-label="Semana seguinte">›</button></div>`;
}
function celRenderFunc(tid) {
  const emps = teamEmployees(tid, true).filter(e => e.active !== false).sort((a, b) => a.name.localeCompare(b.name));
  if (!emps.length) return '<p class="muted">Nenhum funcionário neste turno.</p>';
  if (!emps.some(e => e.id === ui.mEmp)) ui.mEmp = emps[0].id;
  const e = empById(ui.mEmp);
  let h = `<select id="mEmp" class="mselect">${emps.map(x => `<option value="${x.id}" ${x.id === e.id ? "selected" : ""}>${esc(x.name)}</option>`).join("")}</select>` + celPeriodo();
  const pos = (e.positions || []).map(p => posById(p)?.name).filter(Boolean).join(", ");
  h += `<p class="small muted" style="margin:0 2px 8px">${esc(pos)} · ${e.sex === "F" ? "domingo de folga a cada " + C().sundayWeeks.F + " semanas" : "domingo de folga a cada " + C().sundayWeeks.M + " semanas"}${horarioAtual(e) ? "<br><b>Horário:</b> " + esc(horarioTxt(horarioAtual(e))) : ""}</p>`;
  for (let k = 0; k < ui.viewWeeks; k++) {
    const w = addDays(weekStartOf(ui.viewStart), 7 * k), wd = range(w, 7), app = wd.filter(d => applicable(e, d));
    const r = app.filter(d => isRest(stat(e, d))).length, req = restsReq(w), vazia = app.length && app.every(d => stat(e, d) === "");
    const cls = isManual(e) || !app.length || vazia ? "b-grey" : restCls(r, req);
    h += `<div class="mcard"><div class="mrow"><b>Semana ${br(w)} a ${br(addDays(w, 6))}</b><span class="badge ${cls}" title="${vazia ? "Semana ainda não preenchida" : restTip(r, req)}">${vazia ? "–" : r} folga(s)</span></div>`;
    for (const d of wd) { const cl = closureFor(whereWorks(e, d), d);
      h += `<div class="mday${d === todayIso() ? " mtoday" : ""}"><span class="${dow(d) === 0 ? "mdom" : ""}">${celDia(d)}</span><span>${celChip(e, d)}${cl && stat(e, d) !== "X" && cl.name ? ` <span class="small muted">${esc(cl.name)}</span>` : ""}</span></div>`; }
    h += `</div>`;
  }
  const al = issues().list.filter(i => i.emp === e.id && inPeriod(i) && i.sev !== "info");
  if (al.length) h += `<div class="mcard"><b>Alertas de ${esc(e.name)}</b>${al.map(i => `<div class="malert ${i.sev}"><span class="badge ${i.sev === "erro" ? "b-err" : "b-warn"}">${i.sev}</span> ${esc(i.msg)}</div>`).join("")}</div>`;
  return h;
}
function celRenderAlertas(tid) {
  const ord = { erro: 0, aviso: 1 };
  const list = issues().list.filter(i => inPeriod(i) && i.sev !== "info").sort((a, b) => ord[a.sev] - ord[b.sev] || (a.dates[0] || "").localeCompare(b.dates[0] || ""));
  const ne = list.filter(i => i.sev === "erro").length;
  let h = celPeriodo() + `<p class="small" style="margin:0 2px 8px"><span class="badge ${ne ? "b-err" : "b-ok"}">${ne} erro(s)</span> <span class="badge ${list.length - ne ? "b-warn" : "b-ok"}">${list.length - ne} aviso(s)</span></p>`;
  if (!list.length) return h + '<div class="mcard muted">Nenhum alerta no período.</div>';
  return h + list.map(i => `<div class="mcard malert ${i.sev}"><span class="badge ${i.sev === "erro" ? "b-err" : "b-warn"}">${i.sev}</span> <b>${esc(i.empName || "Equipe")}</b><div class="small">${esc(i.msg)}</div></div>`).join("");
}

document.addEventListener("click", e => {
  if (!window.MOBILE) return;
  const t = e.target;
  const tab = t.closest("#mTabs button"); if (tab) { ui.mTab = tab.dataset.m; renderMobile(); window.scrollTo(0, 0); return; }
  const md = t.closest("[data-mday]"); if (md) { e.preventDefault(); const n = +md.dataset.mday; ui.mDay = n ? addDays(ui.mDay, n) : todayIso(); renderMobile(); return; }
  const mw = t.closest("[data-mweek]"); if (mw) { ui.viewStart = addDays(ui.viewStart, 7 * +mw.dataset.mweek); renderMobile(); return; }
  if (t.closest("#mLogout")) { document.getElementById("logoutBtn")?.click(); return; }
});
document.addEventListener("change", e => {
  if (!window.MOBILE) return;
  if (e.target.id === "mTeam") { ui.team = e.target.value; populateTeams(); invalidate(); renderMobile(); }
  if (e.target.id === "mEmp") { ui.mEmp = e.target.value; renderMobile(); }
});
