// Escala de Trabalho — login (Firebase Authentication) e dados compartilhados (Cloud Firestore).
// Organização no banco:
//   acessos/{email}            papel: "admin" (tudo + acessos) | "gerente" (edita tudo) | "consulta" (só vê)
//   cadastro/principal         empresas, unidades, turnos, posições, funcionários, funcionamento, regras
//   escala/{turno}__{AAAA-MM}  escala de um turno num mês (os dias de cada funcionário do turno)
//   historico/{id}             cópia da versão anterior antes de cada alteração (só o administrador lê)
//   registros/{id}             registro de cada acesso ao site (só o administrador lê)
// As permissões valem no servidor (firestore.rules); a tela só evita que a pessoa tente o que não pode.
import { initializeApp } from "https://www.gstatic.com/firebasejs/13.4.0/firebase-app.js";
import { getAuth, onAuthStateChanged, signInWithEmailAndPassword, signOut, sendPasswordResetEmail, updatePassword,
  reauthenticateWithCredential, EmailAuthProvider, connectAuthEmulator } from "https://www.gstatic.com/firebasejs/13.4.0/firebase-auth.js";
import { getFirestore, doc, setDoc, updateDoc, deleteDoc, addDoc, getDocs, collection, query, orderBy, limit, onSnapshot,
  connectFirestoreEmulator, serverTimestamp, deleteField, FieldPath } from "https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js";

const app = initializeApp(window.FIREBASE_CONFIG);
const auth = getAuth(app);
const db = getFirestore(app);
const local = ["localhost", "127.0.0.1"].includes(location.hostname);
if (local && new URLSearchParams(location.search).has("emulador")) { // só para testes no computador
  connectAuthEmulator(auth, "http://127.0.0.1:9099", { disableWarnings: true });
  connectFirestoreEmulator(db, "127.0.0.1", 8080);
}

const $ = id => document.getElementById(id);
const PAPEL = { admin: "Administrador", gerente: "Gerente", consulta: "Consulta" };
let EMAIL = null, ACESSO = null, started = false, unsubs = [];
let remoteCad = null, remoteEsc = new Map(), gotCad = false, gotEsc = false, remotePending = false;
const synced = new Map(), syncedData = new Map(); // conteúdo já gravado/recebido por documento

// ---------- utilidades ----------
const stable = v => JSON.stringify(v, (k, x) => x && typeof x === "object" && !Array.isArray(x) ? Object.keys(x).sort().reduce((o, kk) => (o[kk] = x[kk], o), {}) : x);
const strip = d => { const { atualizadoPor, atualizadoPorNome, atualizadoEm, ...c } = d || {}; return c; };
const hhmm = dt => dt.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
const meuNome = () => (ACESSO?.nome || "").trim() || EMAIL;
const clone = v => JSON.parse(JSON.stringify(v));
const okEmail = s => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s);

// campos aceitos no documento de cadastro (as regras do servidor exigem a mesma lista)
const CAD_KEYS = ["app", "version", "config", "companies", "units", "teams", "positions", "employees", "calendar", "demandOverrides", "scheduleRev"];
// Funcionários ficam no banco como mapa {id: dados}, e não como lista: assim cada funcionário é gravado
// separadamente e duas pessoas editando funcionários diferentes ao mesmo tempo não apagam a mudança uma da outra.
// "ordem" guarda a posição na lista; quem ainda não tem recebe o próximo número (nunca renumera os outros).
function empParaMapa(lista) {
  const L = Array.isArray(lista) ? lista : [];
  let max = Math.max(-1, ...L.map(e => Number.isInteger(e.ordem) ? e.ordem : -1));
  const m = {}; for (const e of L) { const o = clone(e); if (!Number.isInteger(o.ordem)) o.ordem = ++max; m[e.id] = o; }
  return m;
}
function empParaLista(v) { // aceita o formato antigo (lista) e o novo (mapa)
  if (Array.isArray(v)) return v;
  return Object.values(v || {}).sort((a, b) => (a.ordem ?? 1e9) - (b.ordem ?? 1e9) || String(a.name).localeCompare(String(b.name)));
}
function splitState(s) {
  const cad = {}; for (const k of CAD_KEYS) if (s[k] !== undefined) cad[k] = clone(s[k]);
  if (cad.employees) cad.employees = empParaMapa(cad.employees);
  cad.teamUnit = Object.fromEntries((s.teams || []).map(t => [t.id, t.unitId || ""]));
  const empTeam = Object.fromEntries((s.employees || []).map(e => [e.id, e.teamId]));
  const esc = {};
  for (const [d, day] of Object.entries(s.schedule || {})) for (const [eid, en] of Object.entries(day || {})) {
    const tid = empTeam[eid]; if (!tid || !en) continue;
    const id = tid + "__" + d.slice(0, 7);
    const o = (esc[id] ||= { teamId: tid, unitId: cad.teamUnit[tid] || "", mes: d.slice(0, 7), dias: {} });
    (o.dias[d] ||= {})[eid] = clone(en);
  }
  return { cad, esc };
}
function buildState() {
  const s = remoteCad ? clone(strip(remoteCad)) : {};
  if (s.employees !== undefined) s.employees = empParaLista(s.employees);
  delete s.teamUnit; s.schedule = {};
  for (const d of remoteEsc.values()) for (const [day, m] of Object.entries(d.dias || {})) Object.assign((s.schedule[day] ||= {}), m);
  return window.defaults(s);
}
function baseline() { // o que está na tela passa a ser a referência do que já está no banco
  const { cad, esc } = splitState(window.getState());
  synced.clear(); syncedData.clear();
  if (remoteCad) { synced.set("cadastro/principal", stable(cad)); syncedData.set("cadastro/principal", cad);
    // banco ainda no formato antigo (lista): a próxima gravação converte para o mapa
    if (Array.isArray(remoteCad.employees)) { synced.delete("cadastro/principal"); syncedData.set("cadastro/principal", { ...cad, employees: clone(remoteCad.employees) }); } }
  for (const [id, d] of remoteEsc) { const k = "escala/" + id; const mine = esc[id] || { teamId: d.teamId, unitId: d.unitId, mes: d.mes, dias: {} }; synced.set(k, stable(mine)); syncedData.set(k, mine); }
}

// ---------- permissões (espelho das regras do servidor) ----------
const isAdmin = () => ACESSO?.papel === "admin";
const isEditor = () => ACESSO?.papel === "admin" || ACESSO?.papel === "gerente";
function podeGravar(key) { return (key === "cadastro/principal" || key.startsWith("escala/")) && isEditor(); }
window.NUVEM = {
  ativo: true,
  email: () => EMAIL,
  papel: () => ACESSO?.papel || null,
  isAdmin,
  isEditor,
  podeEditarTime: () => isEditor(),
};

// ---------- gravação ----------
let saving = 0;
// situação do banco, mostrada abaixo de "Configuração": Atualizando… / Atualizado / Não atualizado
let lastOk = null, lastErr = null;
function status(txt, cls, sub) { const el = $("syncInfo"); if (!el) return; el.textContent = txt; el.className = "nuvemonly " + (cls || "muted"); el.title = "";
  if (sub) { const s = document.createElement("div"); s.className = "syncsub"; s.textContent = sub; el.appendChild(s); }
  const m = $("mSync"); if (m) { m.className = "small " + (cls || "muted"); m.textContent = txt; if (sub) { const s = document.createElement("div"); s.className = "syncsub"; s.textContent = sub; m.appendChild(s); } } }
function situacao() {
  if (!started) return;
  if (lastErr) { status("● Não atualizado — " + lastErr, "err"); return; }
  if (saving > 0) { status(navigator.onLine ? "● Atualizando…" : "● Não atualizado — sem internet (não feche a página)", navigator.onLine ? "warn" : "err"); return; }
  if (window.ui?.pending) { status("● Proposta em revisão: não salva até aplicar", "warn"); return; }
  const quem = ultima ? "Última alteração: " + ultima.nome + " · " + ultima.quando.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" }) + " às " + hhmm(ultima.quando) : "";
  status("● Atualizado" + (lastOk ? " às " + lastOk : ""), "ok", quem);
}
// "Atualizado às": última vez que esta tela ficou igual ao banco (gravação sua ou recebimento de alteração de outra pessoa).
// "última alteração por": autor e hora do documento gravado mais recentemente no banco.
let ultima = null;
function calcUltima() {
  let best = null;
  for (const d of [remoteCad, ...remoteEsc.values()]) {
    if (!d || !d.atualizadoPor) continue;
    const quando = d.atualizadoEm?.toDate ? d.atualizadoEm.toDate() : new Date(); // gravação local ainda sem hora do servidor
    if (!best || quando > best.quando) best = { quando, nome: nomeDe(d.atualizadoPor, d.atualizadoPorNome) };
  }
  ultima = best;
}
// nome para mostrar: o gravado junto (se for nome de verdade), o da lista de acessos, o próprio, ou o começo do e-mail
function nomeDe(em, gravado) {
  if (gravado && !gravado.includes("@")) return gravado;
  const a = acessos.get((em || "").toLowerCase()); if (a?.nome) return a.nome;
  if (em === EMAIL && ACESSO?.nome) return ACESSO.nome;
  const base = (em || "").split("@")[0].replace(/[._-]+/g, " ").trim();
  return base ? base.replace(/\b\w/g, c => c.toUpperCase()) : "?";
}
function recebido() { calcUltima(); if (saving === 0) lastOk = hhmm(new Date()); situacao(); }
window.cloudStatus = situacao;
window.addEventListener("online", situacao); window.addEventListener("offline", situacao);
window.addEventListener("beforeunload", e => { if (started && (saving > 0 || window.ui?.pending)) { e.preventDefault(); e.returnValue = ""; } }); // avisa antes de recarregar/fechar
// Grava só o que mudou (campo a campo). Assim duas pessoas editando o mesmo mês ao mesmo tempo
// não apagam a alteração uma da outra: cada uma envia apenas as células que mexeu.
function gravar(k, d, prev) {
  const ref = doc(db, k), carimbo = ["atualizadoPor", EMAIL, "atualizadoPorNome", meuNome(), "atualizadoEm", serverTimestamp()];
  if (!prev) return setDoc(ref, { ...d, atualizadoPor: EMAIL, atualizadoPorNome: meuNome(), atualizadoEm: serverTimestamp() });
  const pares = [];
  if (k.startsWith("escala/")) {
    for (const f of ["teamId", "unitId", "mes"]) if (d[f] !== prev[f]) pares.push(f, d[f]);
    const A = prev.dias || {}, B = d.dias || {};
    // sempre célula a célula (dia + funcionário), nunca o dia inteiro: não apaga o que outra pessoa gravou no mesmo dia
    for (const dia of new Set([...Object.keys(A), ...Object.keys(B)])) {
      const a = A[dia] || {}, m = B[dia] || {};
      for (const eid of new Set([...Object.keys(a), ...Object.keys(m)]))
        if (stable(a[eid]) !== stable(m[eid])) pares.push(new FieldPath("dias", dia, eid), m[eid] === undefined ? deleteField() : m[eid]);
    }
  } else {
    for (const f of new Set([...Object.keys(prev), ...Object.keys(d)])) if (f !== "employees" && stable(prev[f]) !== stable(d[f])) pares.push(f, d[f] === undefined ? deleteField() : d[f]);
    const A = prev.employees, B = d.employees;
    if (A && B && !Array.isArray(A) && !Array.isArray(B)) { // funcionário a funcionário
      for (const id of new Set([...Object.keys(A), ...Object.keys(B)]))
        if (stable(A[id]) !== stable(B[id])) pares.push(new FieldPath("employees", id), B[id] === undefined ? deleteField() : B[id]);
    } else if (stable(A) !== stable(B)) pares.push("employees", B === undefined ? deleteField() : B); // conversão do formato antigo
    for (const f of Object.keys(strip(remoteCad || {}))) if (!CAD_KEYS.includes(f) && f !== "teamUnit") pares.push(f, deleteField()); // limpa campos fora da lista
  }
  if (!pares.length) return Promise.resolve();
  if (pares.length > 600) return setDoc(ref, { ...d, atualizadoPor: EMAIL, atualizadoPorNome: meuNome(), atualizadoEm: serverTimestamp() }); // mudança muito grande: regrava o documento
  return updateDoc(ref, ...pares, ...carimbo);
}
// Histórico de versões: uma cópia por documento por dia, com a versão de antes da primeira alteração do dia.
// O código da cópia leva a data: se outra pessoa (ou outra aba) já guardou a de hoje, o servidor recusa a segunda
// (as regras só permitem criar; ninguém altera nem apaga). Antes de importar JSON, aplicar proposta ou restaurar,
// guarda uma cópia extra, porque essas ações mudam muita coisa de uma vez.
const copiasDoDia = new Set();
const hojeSP = () => new Date().toLocaleDateString("sv-SE", { timeZone: "America/Sao_Paulo" }); // AAAA-MM-DD
function guardarVersao(k, dados, forcar) {
  const reg = { alvo: k, dados: clone(dados), por: EMAIL, porNome: meuNome(), em: serverTimestamp() };
  if (forcar) return addDoc(collection(db, "historico"), reg).catch(e => console.warn("histórico não gravado", e));
  const dia = hojeSP(), chave = k + "|" + dia; if (copiasDoDia.has(chave)) return Promise.resolve();
  copiasDoDia.add(chave);
  return setDoc(doc(db, "historico", k.replace("/", "_") + "__dia_" + dia), reg).catch(() => {}); // já existe a de hoje: tudo certo
}
window.cloudSave = function () {
  if (!started) return;
  const { cad, esc } = splitState(window.getState());
  const want = new Map([["cadastro/principal", cad]]);
  for (const [id, o] of Object.entries(esc)) want.set("escala/" + id, o);
  for (const [k, d] of syncedData) if (k.startsWith("escala/") && !want.has(k)) want.set(k, { teamId: d.teamId, unitId: d.unitId, mes: d.mes, dias: {} });
  const denied = [], jobs = [], copiaExtra = !!window.__copiaExtra; window.__copiaExtra = false;
  for (const [k, d] of want) {
    const js = stable(d); if (js === synced.get(k)) continue;
    if (k === "cadastro/principal" && !remoteCad && !isEditor()) continue;
    if (!podeGravar(k)) { denied.push(k); continue; }
    const prev = syncedData.get(k), existe = k === "cadastro/principal" ? !!remoteCad : remoteEsc.has(k.slice(7));
    synced.set(k, js); syncedData.set(k, d);
    if (prev && existe) guardarVersao(k, prev, copiaExtra); // cópia da versão anterior, para restaurar se preciso
    jobs.push(gravar(k, d, existe ? prev : null).catch(err => { synced.delete(k); throw Object.assign(err, { key: k }); }));
  }
  if (denied.length) {
    const nomes = denied.map(k => k === "cadastro/principal" ? "cadastros, funcionamento e regras" : "escala de " + (window.teamLabel((window.getState().teams || []).find(t => t.id === syncedData.get(k)?.teamId || k.slice(7).split("__")[0])) || k.slice(7)));
    window.setState(buildState()); baseline(); window.invalidate(); window.render();
    window.uiAlert("Você não tem permissão para alterar: " + [...new Set(nomes)].join("; ") + ".\nA alteração foi desfeita.");
  }
  if (!jobs.length) return;
  saving++; lastErr = null; situacao();
  Promise.all(jobs).then(() => { if (--saving === 0) { lastOk = hhmm(new Date()); situacao(); } })
    .catch(err => { saving = 0; lastErr = "erro ao salvar (" + (err.code || "?") + ")"; situacao(); setTimeout(() => { lastErr = null; situacao(); }, 15000);
      window.uiAlert("Não consegui salvar no banco (" + (err.code || err.message) + ").\nA tela vai voltar para o que está salvo.");
      window.setState(buildState()); baseline(); window.invalidate(); window.render(); });
};

// ---------- recebimento (tempo real) ----------
function onRemoteChange() {
  if (!gotCad || !gotEsc) return;
  if (!started) { started = true; window.setState(buildState()); baseline(); window.cloudReady(); afterStart(); return; }
  if (window.ui?.pending) { remotePending = true; return; }
  window.setState(buildState()); baseline(); window.invalidate(); window.render(); renderAcessos();
}
window.cloudAfterReview = () => { if (remotePending) { remotePending = false; window.setState(buildState()); baseline(); window.invalidate(); window.render(); } situacao(); };
function listen() {
  unsubs.push(onSnapshot(doc(db, "cadastro/principal"), snap => {
    const d = snap.exists() ? snap.data() : null; const js = d ? stable(strip(d)) : null;
    remoteCad = d; const first = !gotCad; gotCad = true;
    if (first || js !== synced.get("cadastro/principal")) onRemoteChange();
    recebido();
  }, falhaLeitura));
  unsubs.push(onSnapshot(collection(db, "escala"), qs => {
    let changed = !gotEsc;
    for (const ch of qs.docChanges()) {
      const id = ch.doc.id, k = "escala/" + id;
      if (ch.type === "removed") { remoteEsc.delete(id); changed = true; continue; }
      const d = ch.doc.data(); remoteEsc.set(id, d);
      if (stable(strip(d)) !== synced.get(k)) changed = true;
    }
    gotEsc = true; if (changed) onRemoteChange();
    recebido();
  }, falhaLeitura));
}
function falhaLeitura(err) { console.warn(err); if (err.code === "permission-denied") semAcesso(); else { lastErr = "sem conexão com o banco"; situacao(); } }

// ---------- registro de acessos ----------
// Grava data/hora (do servidor) e o tipo de aparelho de cada acesso. Sem IP, localização ou o que a pessoa olhou.
let registrou = false, ocultoDesde = null;
function aparelho() {
  const ua = navigator.userAgent || "";
  const ipad = /iPad/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
  const sistema = /Windows/.test(ua) ? "Windows" : /Android/.test(ua) ? "Android" : ipad ? "iPadOS" : /iPhone|iPod/.test(ua) ? "iOS"
    : /Macintosh|Mac OS X/.test(ua) ? "macOS" : /CrOS/.test(ua) ? "ChromeOS" : /Linux/.test(ua) ? "Linux" : "Outro";
  const navegador = /Edg/.test(ua) ? "Edge" : /OPR\//.test(ua) ? "Opera" : /SamsungBrowser/.test(ua) ? "Samsung" : /FxiOS|Firefox\//.test(ua) ? "Firefox"
    : /CriOS|Chrome\//.test(ua) ? "Chrome" : /Safari\//.test(ua) ? "Safari" : "Outro";
  const w = Math.round(screen.width) || 0, h = Math.round(screen.height) || 0;
  const tipo = ipad || (/Android/.test(ua) && !/Mobi/.test(ua)) ? "tablet" : /Mobi|iPhone|iPod|Android/.test(ua) || Math.min(w, h) <= 500 ? "celular" : "computador";
  return { aparelho: tipo, navegador, sistema, tela: (w + "x" + h).slice(0, 12) };
}
function registrar() {
  if (!EMAIL || !ACESSO) return Promise.resolve();
  return addDoc(collection(db, "registros"), { email: EMAIL, em: serverTimestamp(), ...aparelho() })
    .catch(e => console.warn("registro de acesso não gravado", e));
}
// Também conta como acesso voltar à página depois de 30 min ou mais em segundo plano (comum no iPad, que fica aberto por dias)
document.addEventListener("visibilitychange", () => {
  if (document.hidden) { ocultoDesde = Date.now(); return; }
  if (started && ocultoDesde && Date.now() - ocultoDesde >= 30 * 60 * 1000) registrar();
  ocultoDesde = null;
});

// ---------- tela de login ----------
function showLogin(msg) {
  document.body.classList.add("locked"); $("loginBox").classList.remove("hidden"); $("noAccess").classList.add("hidden");
  $("loginMsg").textContent = msg || ""; $("loginPass").value = "";
}
function semAcesso() {
  document.body.classList.add("locked"); $("loginBox").classList.add("hidden"); $("noAccess").classList.remove("hidden");
  $("noAccessEmail").textContent = EMAIL || "";
}
function stop() { unsubs.forEach(u => { try { u(); } catch (e) {} }); unsubs = []; remoteCad = null; remoteEsc = new Map(); gotCad = gotEsc = false; started = false; synced.clear(); syncedData.clear(); }

$("loginForm").addEventListener("submit", async e => {
  e.preventDefault(); const em = $("loginEmail").value.trim(), pw = $("loginPass").value;
  if (!okEmail(em) || !pw) { $("loginMsg").textContent = "Informe e-mail e senha."; return; }
  $("loginBtn").disabled = true; $("loginMsg").textContent = "Entrando…";
  try { await signInWithEmailAndPassword(auth, em, pw); }
  catch (err) { $("loginMsg").textContent = err.code === "auth/too-many-requests" ? "Muitas tentativas. Aguarde alguns minutos e tente de novo." : err.code === "auth/network-request-failed" ? "Sem conexão com a internet." : "E-mail ou senha incorretos."; }
  finally { $("loginBtn").disabled = false; }
});
$("forgotBtn").addEventListener("click", async () => {
  const em = $("loginEmail").value.trim(); if (!okEmail(em)) { $("loginMsg").textContent = "Digite o seu e-mail acima e clique de novo em \"Esqueci a senha\"."; return; }
  try { await sendPasswordResetEmail(auth, em); } catch (e) { /* a resposta é a mesma para não revelar quem tem cadastro */ }
  $("loginMsg").textContent = "Se esse e-mail tiver acesso, chega em instantes um link para criar uma nova senha (confira o spam).";
});
$("noAccessOut").addEventListener("click", () => signOut(auth));

onAuthStateChanged(auth, user => {
  stop(); registrou = false;
  if (!user) { EMAIL = null; ACESSO = null; window.setState(window.defaults({})); if (window.ui) window.ui.pending = null; showLogin(); return; }
  EMAIL = (user.email || "").toLowerCase();
  status("Conectando…");
  unsubs.push(onSnapshot(doc(db, "acessos", EMAIL), snap => {
    if (!snap.exists()) { ACESSO = null; stop(); semAcesso(); return; }
    const prev = ACESSO?.papel; ACESSO = snap.data();
    applyRole(); calcUltima(); situacao();
    if (!registrou) { registrou = true; registrar(); }
    if (!unsubs.length || unsubs.length === 1) listen();
    else if (prev !== ACESSO.papel) { window.render(); renderAcessos(); }
  }, err => { console.warn(err); semAcesso(); }));
});

// ---------- depois de entrar ----------
function applyRole() {
  document.body.classList.remove("papel-admin", "papel-gerente", "papel-consulta");
  document.body.classList.add("papel-" + (ACESSO?.papel || "consulta"));
  $("userInfo").textContent = meuNome() + " · " + (PAPEL[ACESSO?.papel] || "?"); $("userInfo").title = EMAIL;
  // Configuração é só do administrador: se o nível mudar com a tela aberta, volta para a escala
  if (!isAdmin() && window.ui?.tab === "config") document.querySelector('.tab[data-tab="grade"]')?.click();
}
function afterStart() {
  document.body.classList.remove("locked"); $("loginBox").classList.add("hidden"); $("noAccess").classList.add("hidden");
  applyRole(); lastOk = new Date().toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" }); situacao(); renderAcessos();
  requestAnimationFrame(() => window.render()); // a escala foi desenhada com a tela ainda oculta (largura 0): redesenha já visível
  // conversão única do formato antigo dos funcionários (lista → mapa), com cópia no histórico antes
  if (remoteCad && Array.isArray(remoteCad.employees) && isEditor()) { window.__copiaExtra = true; window.cloudSave(); }
  if (!remoteCad && isAdmin()) window.uiAlert("O banco de dados ainda está vazio.\nUse \"Importar JSON\" com o arquivo exportado da escala para carregar os dados (uma vez só).");
}
$("logoutBtn").addEventListener("click", async () => {
  if (window.ui?.pending && !(await window.uiConfirm("Há uma proposta em revisão que não foi aplicada. Sair mesmo assim?"))) return;
  await signOut(auth); location.reload();
});
$("pwdBtn").addEventListener("click", () => {
  const host = $("modalHost");
  host.innerHTML = `<div class="modal-bg"><div class="modal" style="max-width:420px"><h2>Trocar senha</h2>
    <form id="pwdForm"><label class="f">Senha atual<input type="password" id="pwOld" autocomplete="current-password" required></label>
    <label class="f" style="margin-top:8px">Nova senha (mínimo 8 caracteres)<input type="password" id="pwNew" autocomplete="new-password" minlength="8" required></label>
    <label class="f" style="margin-top:8px">Repita a nova senha<input type="password" id="pwNew2" autocomplete="new-password" minlength="8" required></label>
    <p class="small" id="pwMsg" style="min-height:1.2em"></p>
    <div class="row"><span class="spacer"></span><button type="button" class="secondary" id="pwCancel">Cancelar</button><button type="submit">Salvar</button></div></form></div></div>`;
  host.querySelector("#pwCancel").onclick = () => host.innerHTML = "";
  host.querySelector("#pwdForm").onsubmit = async e => {
    e.preventDefault(); const m = host.querySelector("#pwMsg"); const a = host.querySelector("#pwNew").value;
    if (a.length < 8) { m.textContent = "A nova senha precisa ter pelo menos 8 caracteres."; return; }
    if (a !== host.querySelector("#pwNew2").value) { m.textContent = "As duas senhas novas não são iguais."; return; }
    try { await reauthenticateWithCredential(auth.currentUser, EmailAuthProvider.credential(auth.currentUser.email, host.querySelector("#pwOld").value));
      await updatePassword(auth.currentUser, a); host.innerHTML = ""; window.uiAlert("Senha alterada."); }
    catch (err) { m.textContent = err.code === "auth/too-many-requests" ? "Muitas tentativas. Aguarde alguns minutos." : err.code === "auth/weak-password" ? "Senha fraca: use uma mais longa." : "Senha atual incorreta."; }
  };
});

// ---------- aba Acessos (só administrador) ----------
let acessos = new Map(), unsubAc = null;
function renderAcessos() {
  const box = $("acessosOut"); if (!box) return;
  if (!isAdmin()) { if (unsubAc) { unsubAc(); unsubAc = null; } box.innerHTML = ""; return; }
  if (!unsubAc) { unsubAc = onSnapshot(collection(db, "acessos"), qs => { acessos = new Map(qs.docs.map(d => [d.id, d.data()])); renderAcessos(); calcUltima(); situacao(); }, e => console.warn(e)); unsubs.push(() => { unsubAc && unsubAc(); unsubAc = null; }); }
  const esc = window.esc, DESC = { admin: "edita tudo e libera acessos", gerente: "edita tudo", consulta: "só vê" };
  const rows = [...acessos.entries()].sort((a, b) => (a[1].nome || a[0]).localeCompare(b[1].nome || b[0])).map(([em, a]) => `<tr><td>${a.nome ? esc(a.nome) : '<span class="muted">sem nome</span>'}</td><td>${esc(em)}</td><td>${esc(PAPEL[a.papel] || a.papel)}</td><td class="small muted">${esc(DESC[a.papel] || "")}</td>
    <td class="small">${ultimoAcesso(em)}</td>
    <td class="r"><button class="ghost sm" data-ac-reg="${esc(em)}">Ver acessos</button> <button class="ghost sm" data-ac-edit="${esc(em)}">Editar</button> ${em === EMAIL ? '<span class="small muted">você</span>' : `<button class="ghost sm" data-ac-del="${esc(em)}" style="color:var(--danger)">Remover</button>`}</td></tr>`).join("");
  box.innerHTML = `<table class="list"><thead><tr><th>Nome</th><th>E-mail</th><th>Nível</th><th>Pode</th><th>Último acesso</th><th></th></tr></thead><tbody>${rows || '<tr><td colspan="6" class="muted">Nenhum acesso cadastrado.</td></tr>'}</tbody></table>`;
}
function acessoForm(em) {
  const a = em ? acessos.get(em) : { papel: "gerente" }; const esc = window.esc;
  const host = $("modalHost");
  host.innerHTML = `<div class="modal-bg"><div class="modal" style="max-width:480px"><h2>${em ? "Editar acesso" : "Novo acesso"}</h2>
    <form id="acForm"><label class="f">Nome<input type="text" id="acNome" maxlength="60" value="${esc(a.nome || "")}" placeholder="Nome e sobrenome" required></label>
    <label class="f" style="margin-top:8px">E-mail<input type="email" id="acEmail" value="${esc(em || "")}" ${em ? "readonly" : ""} required></label>
    <label class="f" style="margin-top:8px">Nível<select id="acPapel"><option value="gerente">Gerente (edita tudo)</option><option value="consulta">Consulta (só vê)</option><option value="admin">Administrador (edita tudo e libera acessos)</option></select></label>
    <p class="small muted" style="margin-top:8px">A pessoa também precisa ter usuário criado no Firebase (Authentication → Usuários) com este mesmo e-mail.</p>
    <p class="small" id="acMsg" style="color:var(--danger);min-height:1.2em"></p>
    <div class="row"><span class="spacer"></span><button type="button" class="secondary" id="acCancel">Cancelar</button><button type="submit">Salvar</button></div></form></div></div>`;
  const $$ = s => host.querySelector(s);
  $$("#acPapel").value = a.papel; if (em === EMAIL) $$("#acPapel").disabled = true; // o administrador não rebaixa a si mesmo
  $$("#acCancel").onclick = () => host.innerHTML = "";
  $$("#acForm").onsubmit = async e => {
    e.preventDefault(); const mail = $$("#acEmail").value.trim().toLowerCase(), papel = $$("#acPapel").value, nome = $$("#acNome").value.trim().replace(/\s+/g, " ");
    if (!nome) { $$("#acMsg").textContent = "Informe o nome."; return; }
    if (!okEmail(mail)) { $$("#acMsg").textContent = "E-mail inválido."; return; }
    try { await setDoc(doc(db, "acessos", mail), { nome, papel, atualizadoPor: EMAIL, atualizadoEm: serverTimestamp() }); host.innerHTML = ""; }
    catch (err) { $$("#acMsg").textContent = "Não foi possível salvar (" + err.code + ")."; }
  };
}
// ---------- registro de acessos: consulta (administrador) ----------
let registros = null, carregandoReg = false; // últimos 500 registros de todos os usuários
const quando = r => r.em?.toDate ? r.em.toDate() : null;
const dataHora = q => q ? q.toLocaleDateString("pt-BR") + " " + hhmm(q) : "—";
async function carregarRegistros() {
  if (!isAdmin() || carregandoReg) return; carregandoReg = true;
  try { const qs = await getDocs(query(collection(db, "registros"), orderBy("em", "desc"), limit(500))); registros = qs.docs.map(d => d.data()); }
  catch (err) { console.warn(err); registros = registros || []; }
  finally { carregandoReg = false; renderAcessos(); }
}
function ultimoAcesso(em) {
  if (!registros) return '<span class="muted">…</span>';
  const r = registros.find(x => x.email === em); if (!r) return '<span class="muted">nenhum registrado</span>';
  return window.esc(dataHora(quando(r)) + " · " + r.aparelho);
}
function verRegistros(em) {
  const esc = window.esc, a = acessos.get(em) || {}, meus = (registros || []).filter(x => x.email === em);
  const desde = Date.now() - 30 * 864e5, ultimos30 = meus.filter(x => (quando(x)?.getTime() || 0) >= desde).length;
  const aparelhos = [...new Set(meus.map(x => x.aparelho + " · " + x.navegador + " · " + x.sistema))];
  const linhas = meus.map(x => `<tr><td>${esc(dataHora(quando(x)))}</td><td>${esc(x.aparelho + " · " + x.navegador + " · " + x.sistema)}</td><td class="small muted">${esc(x.tela || "")}</td></tr>`).join("");
  const host = $("modalHost");
  host.innerHTML = `<div class="modal-bg"><div class="modal" style="max-width:760px"><h2>Acessos de ${esc(a.nome || em)}</h2>
    <p class="small muted">${esc(em)}</p>
    <p><b>Último acesso:</b> ${ultimoAcesso(em)}<br><b>Acessos nos últimos 30 dias:</b> ${ultimos30}<br><b>Aparelhos usados:</b> ${aparelhos.length ? esc(aparelhos.join("; ")) : "—"}</p>
    <div style="max-height:50vh;overflow:auto">${linhas ? `<table class="list"><thead><tr><th>Data e hora</th><th>Aparelho</th><th>Tela</th></tr></thead><tbody>${linhas}</tbody></table>` : '<p class="small muted">Nenhum acesso registrado ainda. O registro começou a valer com esta versão do site.</p>'}</div>
    <p class="small muted" style="margin-top:8px">Considera os 500 registros mais recentes de todos os usuários. Conta como acesso entrar ou abrir o site, e também voltar a ele depois de 30 min ou mais com a página em segundo plano.</p>
    <div class="row"><span class="spacer"></span><button class="secondary" id="regAtualizar">Atualizar</button><button id="regFechar">Fechar</button></div></div></div>`;
  host.querySelector("#regFechar").onclick = () => host.innerHTML = "";
  host.querySelector("#regAtualizar").onclick = async () => { await carregarRegistros(); verRegistros(em); };
}

// ---------- histórico de versões (administrador) ----------
function rotuloDoc(k) {
  if (k === "cadastro/principal") return "Cadastros, funcionamento e regras";
  const [tid, mes] = k.slice(7).split("__"); const t = (window.getState().teams || []).find(x => x.id === tid);
  return "Escala " + (t ? window.teamLabel(t) : tid) + " · " + mes.slice(5) + "/" + mes.slice(0, 4);
}
async function carregarHistorico() {
  const box = $("histOut"); box.innerHTML = '<p class="small muted">Carregando…</p>';
  try {
    const qs = await getDocs(query(collection(db, "historico"), orderBy("em", "desc"), limit(60)));
    const esc = window.esc; const linhas = qs.docs.map(dd => { const h = dd.data(); const q = h.em?.toDate ? h.em.toDate() : null;
      return `<tr><td>${q ? q.toLocaleDateString("pt-BR") + " " + hhmm(q) : "—"}</td><td>${esc(rotuloDoc(h.alvo))}</td><td>${esc(nomeDe(h.por, h.porNome))}</td><td class="r"><button class="ghost sm" data-hist="${esc(dd.id)}">Restaurar esta versão</button></td></tr>`; });
    window.__hist = new Map(qs.docs.map(dd => [dd.id, dd.data()]));
    box.innerHTML = linhas.length ? `<table class="list"><thead><tr><th>Versão de</th><th>Parte</th><th>Alterado em seguida por</th><th></th></tr></thead><tbody>${linhas.join("")}</tbody></table>` : '<p class="small muted">Ainda não há cópias.</p>';
  } catch (err) { box.innerHTML = '<p class="small" style="color:var(--danger)">Não consegui carregar o histórico (' + window.esc(err.code || err.message) + ').</p>'; }
}
async function restaurar(id) {
  const h = window.__hist?.get(id); if (!h) return;
  const q = h.em?.toDate ? h.em.toDate() : null;
  if (!(await window.uiConfirm("Restaurar \"" + rotuloDoc(h.alvo) + "\" como estava em " + (q ? q.toLocaleString("pt-BR") : "?") + "?\n\nA versão atual também é guardada no histórico antes, então dá para voltar."))) return;
  try {
    const atual = h.alvo === "cadastro/principal" ? remoteCad : remoteEsc.get(h.alvo.slice(7));
    if (atual) await guardarVersao(h.alvo, strip(atual), true);
    const dados = clone(h.dados); if (h.alvo === "cadastro/principal" && Array.isArray(dados.employees)) dados.employees = empParaMapa(dados.employees); // cópia antiga, em lista
    await setDoc(doc(db, h.alvo), { ...dados, atualizadoPor: EMAIL, atualizadoPorNome: meuNome(), atualizadoEm: serverTimestamp() });
    window.uiAlert("Versão restaurada."); carregarHistorico();
  } catch (err) { window.uiAlert("Não foi possível restaurar (" + (err.code || err.message) + ")."); }
}
function backupInfo() {
  const el = $("backupInfo"); if (!el) return; let v = null; try { v = localStorage.getItem("escalas.ultimoBackup"); } catch (e) {}
  const dias = v ? Math.floor((Date.now() - +v) / 864e5) : null;
  el.innerHTML = v ? `Última exportação feita neste aparelho: <b>${new Date(+v).toLocaleDateString("pt-BR")}</b>${dias >= 7 ? ' <span class="badge b-warn">há ' + dias + ' dias — faça uma nova</span>' : ""}` : '<span class="badge b-warn">Nenhuma exportação feita neste aparelho</span> Recomendo exportar uma cópia por semana e guardar em local restrito.';
}
window.cloudBackupDone = () => { try { localStorage.setItem("escalas.ultimoBackup", String(Date.now())); } catch (e) {} backupInfo(); };
document.addEventListener("click", async e => {
  if (e.target.closest("#histBtn")) { if (isAdmin()) carregarHistorico(); return; }
  const hb = e.target.closest("[data-hist]"); if (hb) { if (isAdmin()) restaurar(hb.dataset.hist); return; }
  if (e.target.closest("#cfgBtn")) { setTimeout(backupInfo, 0); if (isAdmin()) carregarRegistros(); }
  const rg = e.target.closest("[data-ac-reg]"); if (rg) { if (!isAdmin()) return; if (!registros) await carregarRegistros(); verRegistros(rg.dataset.acReg); return; }
  if (e.target.closest("#acNew")) { acessoForm(null); return; }
  const ed = e.target.closest("[data-ac-edit]"); if (ed) { acessoForm(ed.dataset.acEdit); return; }
  const dl = e.target.closest("[data-ac-del]"); if (dl) {
    if (!(await window.uiConfirm("Remover o acesso de " + dl.dataset.acDel + "?\nA pessoa perde o acesso na hora, mesmo que continue logada."))) return;
    try { await deleteDoc(doc(db, "acessos", dl.dataset.acDel)); } catch (err) { window.uiAlert("Não foi possível remover (" + err.code + ")."); }
  }
});
