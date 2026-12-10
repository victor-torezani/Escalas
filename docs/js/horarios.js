// Escala de Trabalho — horário de trabalho: ficha do funcionário, quadro de horários e exportação
"use strict";

function imprimirDoc(html) {
  let box = document.getElementById("printDoc");
  if (!box) { box = document.createElement("div"); box.id = "printDoc"; document.body.appendChild(box); }
  box.innerHTML = html; document.body.classList.add("printdoc");
  const fim = () => { document.body.classList.remove("printdoc"); box.innerHTML = ""; window.removeEventListener("afterprint", fim); };
  window.addEventListener("afterprint", fim);
  setTimeout(() => window.print(), 60);
}
function empresaDe(e) { const tm = state.teams.find(t => t.id === e.teamId); return { tm, un: unitOf(tm), co: compOf(tm) }; }
function funcaoDe(e) { return posById(primaryPos(e))?.name || ""; }

function fichaHtml(e) {
  const r = horarioAtual(e), c = horarioCalc(r), { tm, un, co } = empresaDe(e);
  const fut = (e.horarios || []).filter(h => h.desde > r.desde); // mudança já agendada
  const N = sunWeeks(e);
  return `<section class="ficha">
    <h1>Ficha de horário de trabalho</h1>
    <table class="fdados">
      <tr><th>Empresa</th><td>${esc(co?.name || C().companyName || "")}</td><th>Unidade</th><td>${esc(un?.name || "")}</td></tr>
      <tr><th>Funcionário(a)</th><td>${esc(e.name)}</td><th>Turno</th><td>${esc(tm?.name || "")}</td></tr>
      <tr><th>Função</th><td>${esc(funcaoDe(e))}</td><th>Contrato</th><td>${esc(TYPES[e.type || "CLT"] || e.type || "")}</td></tr>
      <tr><th>CPF</th><td></td><th>Vale a partir de</th><td>${brFull(c.desde)}</td></tr>
    </table>
    <h2>Horário</h2>
    <table class="fhor">
      <tr><th>Entrada</th><th>Intervalo para refeição e descanso</th><th>Saída</th><th>Jornada diária</th><th>Jornada semanal</th></tr>
      <tr><td>${c.entrada}</td><td>${c.intIni} às ${c.intFim} (1 hora)</td><td>${c.saida}</td><td>${hm(c.jornada)}</td><td>${hm(c.semanal)} (5 dias)</td></tr>
    </table>
    <ul>
      <li>Escala 5x2: ${C().restsPerWeek} folgas por semana, nos dias definidos na escala mensal.</li>
      <li>Folga em pelo menos 1 domingo a cada ${N} semanas, conforme a escala mensal.</li>
      ${c.noturno ? `<li>Trabalho noturno: ${hm(c.noturno)} de relógio entre 22h e 5h, que valem ${hm(c.noturnoFicto)} pela hora noturna reduzida de 52min30s (CLT, art. 73), com adicional noturno.</li>` : ""}
      ${fut.length ? `<li>Mudança já programada: ${fut.map(h => brFull(h.desde) + ", " + esc(horarioTxt(h))).join("; ")}.</li>` : ""}
    </ul>
    <p class="fdecl">Declaro que recebi esta ficha e estou ciente do meu horário de trabalho.</p>
    <p class="flocal">Local e data: ______________________________, ____/____/________</p>
    <div class="fass"><div>${esc(e.name)}<br><span>Funcionário(a)</span></div><div>${esc(co?.name || C().companyName || "")}<br><span>Empresa</span></div></div>
  </section>`;
}
function imprimirFichas(lista) { imprimirDoc(lista.map(fichaHtml).join("")); }

function imprimirQuadro(tid) {
  const tm = state.teams.find(t => t.id === tid), un = unitOf(tm), co = compOf(tm);
  const L = teamEmployees(tid).filter(e => isRotated(e) || horarioAtual(e)).sort((a, b) => (horarioAtual(a)?.entrada || "99").localeCompare(horarioAtual(b)?.entrada || "99") || a.name.localeCompare(b.name));
  const linhas = L.map(e => { const r = horarioAtual(e), c = horarioCalc(r);
    return `<tr><td>${esc(e.name)}</td><td>${esc(funcaoDe(e))}</td>${c ? `<td>${c.entrada}</td><td>${c.intIni} às ${c.intFim}</td><td>${c.saida}</td><td>${hm(c.jornada)}</td><td>${brFull(c.desde)}</td><td>${c.ciencia ? brFull(c.ciencia) : "pendente"}</td>` : '<td colspan="6">sem horário cadastrado</td>'}</tr>`; }).join("");
  imprimirDoc(`<section class="quadro"><h1>Quadro de horários de trabalho</h1>
    <p><b>${esc(co?.name || C().companyName || "")}</b> · ${esc(un?.name || "")} · Turno ${esc(tm?.name || "")} · emitido em ${brFull(todayIso())}</p>
    <table class="fhor"><tr><th>Funcionário(a)</th><th>Função</th><th>Entrada</th><th>Intervalo</th><th>Saída</th><th>Jornada diária</th><th>Vale desde</th><th>Ficha assinada</th></tr>${linhas || '<tr><td colspan="8">Nenhum funcionário.</td></tr>'}</table>
    <p class="small">Intervalo de 1 hora para refeição e descanso. Folgas e domingos conforme a escala mensal.</p></section>`);
}

function exportarHorariosCsv() {
  const cel = v => { let s = String(v ?? ""); if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; return /[;"\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; }; // evita fórmulas no Excel
  const cab = ["Empresa", "Unidade", "Turno", "Funcionário", "Função", "Contrato", "Entrada", "Início do intervalo", "Fim do intervalo", "Saída", "Jornada diária", "Jornada semanal", "Horas noturnas por dia (relógio)", "Horas noturnas por dia (hora reduzida)", "Vale a partir de", "Ficha assinada em"];
  const rows = [cab];
  for (const e of state.employees.filter(x => x.active !== false).sort((a, b) => teamLabel(state.teams.find(t => t.id === a.teamId)).localeCompare(teamLabel(state.teams.find(t => t.id === b.teamId))) || a.name.localeCompare(b.name))) {
    const { tm, un, co } = empresaDe(e); const c = horarioCalc(horarioAtual(e));
    rows.push([co?.name, un?.name, tm?.name, e.name, funcaoDe(e), TYPES[e.type || "CLT"] || e.type, c?.entrada, c?.intIni, c?.intFim, c?.saida, c ? hm(c.jornada) : "", c ? hm(c.semanal) : "", c ? hm(c.noturno) : "", c ? hm(c.noturnoFicto) : "", c ? brFull(c.desde) : "sem horário", c?.ciencia ? brFull(c.ciencia) : ""]);
  }
  const txt = "﻿" + rows.map(r => r.map(cel).join(";")).join("\r\n");
  const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([txt], { type: "text/csv;charset=utf-8" }));
  a.download = "horarios-de-trabalho-" + todayIso() + ".csv"; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}
