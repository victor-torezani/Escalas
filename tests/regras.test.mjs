// Testes das regras do Firestore (firestore.rules) no emulador oficial, só com dados fictícios.
// Rodar: npm test (dentro de tests/), ou automaticamente no GitHub Actions.
import { test, before, after, beforeEach } from "node:test";
import { readFileSync } from "node:fs";
import { initializeTestEnvironment, assertSucceeds, assertFails } from "@firebase/rules-unit-testing";
import { doc, getDoc, setDoc, updateDoc, addDoc, deleteDoc, collection, getDocs, serverTimestamp, setLogLevel, FieldPath, deleteField } from "firebase/firestore";

setLogLevel("error");
let env;
const UA = "unidade-a", UB = "unidade-b";
const cadastro = () => ({
  companies: [{ id: "c1", name: "Empresa Teste" }],
  units: [{ id: UA, companyId: "c1", name: "Unidade A" }, { id: UB, companyId: "c1", name: "Unidade B" }],
  teams: [{ id: "a-dia", unitId: UA, name: "Dia" }, { id: "b-dia", unitId: UB, name: "Dia" }],
  positions: [], employees: { f1: { id: "f1", name: "Fulano Teste", teamId: "a-dia", ordem: 0 } },
  teamUnit: { "a-dia": UA, "b-dia": UB }, config: {},
});
const escala = (email, teamId = "a-dia", unitId = UA, mes = "2027-01", extra = {}) => ({
  teamId, unitId, mes, dias: { [mes + "-04"]: { f1: { s: "T" } } }, atualizadoPor: email, atualizadoEm: serverTimestamp(), ...extra,
});
const como = (email) => env.authenticatedContext(email.split("@")[0], { email }).firestore();
const visitante = () => env.unauthenticatedContext().firestore();

before(async () => {
  env = await initializeTestEnvironment({ projectId: "demo-escalas", firestore: { rules: readFileSync(new URL("../firestore.rules", import.meta.url), "utf8") } });
});
after(async () => { await env.cleanup(); });
beforeEach(async () => {
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async ctx => {
    const db = ctx.firestore();
    await setDoc(doc(db, "acessos/admin@teste.com"), { papel: "admin", unidades: [] });
    await setDoc(doc(db, "acessos/gerente.a@teste.com"), { papel: "gerente", unidades: [UA] });
    await setDoc(doc(db, "acessos/consulta@teste.com"), { papel: "consulta", unidades: [] });
    await setDoc(doc(db, "cadastro/principal"), cadastro());
    await setDoc(doc(db, "escala/a-dia__2027-01"), { teamId: "a-dia", unitId: UA, mes: "2027-01", dias: {} });
    await setDoc(doc(db, "escala/b-dia__2027-01"), { teamId: "b-dia", unitId: UB, mes: "2027-01", dias: {} });
  });
});

// ---- visitante e usuário sem acesso ----
test("visitante sem login não lê cadastro, escala nem acessos", async () => {
  const db = visitante();
  await assertFails(getDoc(doc(db, "cadastro/principal")));
  await assertFails(getDoc(doc(db, "escala/a-dia__2027-01")));
  await assertFails(getDocs(collection(db, "escala")));
  await assertFails(getDocs(collection(db, "acessos")));
});
test("visitante sem login não grava", async () => {
  await assertFails(setDoc(doc(visitante(), "escala/a-dia__2027-01"), escala("x@teste.com")));
});
test("usuário logado mas sem acesso liberado não lê nada", async () => {
  const db = como("estranho@teste.com");
  await assertFails(getDoc(doc(db, "cadastro/principal")));
  await assertFails(getDocs(collection(db, "escala")));
  await assertFails(getDoc(doc(db, "acessos/admin@teste.com")));
});
test("usuário sem acesso não consegue se dar acesso", async () => {
  await assertFails(setDoc(doc(como("estranho@teste.com"), "acessos/estranho@teste.com"), { papel: "admin", atualizadoPor: "estranho@teste.com", atualizadoEm: serverTimestamp() }));
});

// ---- consulta ----
test("consulta lê cadastro e escala", async () => {
  const db = como("consulta@teste.com");
  await assertSucceeds(getDoc(doc(db, "cadastro/principal")));
  await assertSucceeds(getDocs(collection(db, "escala")));
});
test("consulta não grava escala nem cadastro", async () => {
  const db = como("consulta@teste.com");
  await assertFails(setDoc(doc(db, "escala/a-dia__2027-01"), escala("consulta@teste.com")));
  await assertFails(setDoc(doc(db, "cadastro/principal"), { ...cadastro(), atualizadoPor: "consulta@teste.com", atualizadoEm: serverTimestamp() }));
});
test("consulta lê só o próprio acesso e não lista os outros", async () => {
  const db = como("consulta@teste.com");
  await assertSucceeds(getDoc(doc(db, "acessos/consulta@teste.com")));
  await assertFails(getDoc(doc(db, "acessos/admin@teste.com")));
  await assertFails(getDocs(collection(db, "acessos")));
});
test("consulta não se promove a administrador", async () => {
  await assertFails(setDoc(doc(como("consulta@teste.com"), "acessos/consulta@teste.com"), { papel: "admin", atualizadoPor: "consulta@teste.com", atualizadoEm: serverTimestamp() }));
});

// ---- gerente (edita tudo, menos os acessos) ----
test("gerente grava a escala de qualquer unidade e o cadastro", async () => {
  const db = como("gerente.a@teste.com");
  await assertSucceeds(setDoc(doc(db, "escala/a-dia__2027-01"), escala("gerente.a@teste.com")));
  await assertSucceeds(setDoc(doc(db, "escala/b-dia__2027-02"), escala("gerente.a@teste.com", "b-dia", UB, "2027-02")));
  await assertSucceeds(setDoc(doc(db, "cadastro/principal"), { ...cadastro(), atualizadoPor: "gerente.a@teste.com", atualizadoEm: serverTimestamp() }));
});
test("gerente não grava escala com unidade trocada nem com nome de documento errado", async () => {
  const db = como("gerente.a@teste.com");
  await assertFails(setDoc(doc(db, "escala/b-dia__2027-01"), escala("gerente.a@teste.com", "b-dia", UA)));
  await assertFails(setDoc(doc(db, "escala/b-dia__2027-01"), escala("gerente.a@teste.com")));
});
test("gerente não mexe em acessos e não apaga escala", async () => {
  const db = como("gerente.a@teste.com");
  await assertFails(getDocs(collection(db, "acessos")));
  await assertFails(setDoc(doc(db, "acessos/gerente.a@teste.com"), { papel: "admin", atualizadoPor: "gerente.a@teste.com", atualizadoEm: serverTimestamp() }));
  await assertFails(setDoc(doc(db, "acessos/outro@teste.com"), { papel: "gerente", atualizadoPor: "gerente.a@teste.com", atualizadoEm: serverTimestamp() }));
  await assertFails(deleteDoc(doc(db, "acessos/consulta@teste.com")));
  await assertFails(deleteDoc(doc(db, "escala/a-dia__2027-01")));
});

// ---- validação dos dados gravados ----
test("acesso com nome é aceito; nome longo demais é rejeitado", async () => {
  const db = como("admin@teste.com");
  await assertSucceeds(setDoc(doc(db, "acessos/nome@teste.com"), { nome: "Fulana de Tal", papel: "gerente", atualizadoPor: "admin@teste.com", atualizadoEm: serverTimestamp() }));
  await assertSucceeds(setDoc(doc(db, "acessos/admin@teste.com"), { nome: "Admin Teste", papel: "admin", atualizadoPor: "admin@teste.com", atualizadoEm: serverTimestamp() }));
  await assertFails(setDoc(doc(db, "acessos/nome2@teste.com"), { nome: "x".repeat(81), papel: "gerente", atualizadoPor: "admin@teste.com", atualizadoEm: serverTimestamp() }));
});
test("escala com nome do autor é aceita; nome do autor longo demais é rejeitado", async () => {
  const db = como("gerente.a@teste.com");
  await assertSucceeds(setDoc(doc(db, "escala/a-dia__2027-01"), escala("gerente.a@teste.com", "a-dia", UA, "2027-01", { atualizadoPorNome: "Gerente A" })));
  await assertFails(setDoc(doc(db, "escala/a-dia__2027-01"), escala("gerente.a@teste.com", "a-dia", UA, "2027-01", { atualizadoPorNome: "y".repeat(81) })));
  await assertSucceeds(setDoc(doc(db, "cadastro/principal"), { ...cadastro(), atualizadoPor: "gerente.a@teste.com", atualizadoPorNome: "Gerente A", atualizadoEm: serverTimestamp() }));
});
test("acesso com campo antigo/extra (unidades) é rejeitado", async () => {
  await assertFails(setDoc(doc(como("admin@teste.com"), "acessos/y@teste.com"), { papel: "gerente", unidades: [UA], atualizadoPor: "admin@teste.com", atualizadoEm: serverTimestamp() }));
});
test("rejeita escala com autor falso, campo extra, mês inválido ou dias demais", async () => {
  const db = como("gerente.a@teste.com");
  await assertFails(setDoc(doc(db, "escala/a-dia__2027-01"), escala("admin@teste.com")));
  await assertFails(setDoc(doc(db, "escala/a-dia__2027-01"), escala("gerente.a@teste.com", "a-dia", UA, "2027-01", { papel: "admin" })));
  await assertFails(setDoc(doc(db, "escala/a-dia__2027-13"), escala("gerente.a@teste.com", "a-dia", UA, "2027-13")));
  const muitos = Object.fromEntries(Array.from({ length: 32 }, (_, i) => ["d" + i, {}]));
  await assertFails(setDoc(doc(db, "escala/a-dia__2027-01"), escala("gerente.a@teste.com", "a-dia", UA, "2027-01", { dias: muitos })));
  await assertFails(setDoc(doc(db, "escala/a-dia__2027-01"), { ...escala("gerente.a@teste.com"), atualizadoEm: new Date(2020, 0, 1) }));
});
test("coleções fora do previsto são negadas", async () => {
  await assertFails(setDoc(doc(como("admin@teste.com"), "outra/x"), { a: 1 }));
  await assertFails(getDoc(doc(como("admin@teste.com"), "outra/x")));
});

// ---- administrador ----
test("administrador grava cadastro e escala de qualquer unidade", async () => {
  const db = como("admin@teste.com");
  await assertSucceeds(setDoc(doc(db, "cadastro/principal"), { ...cadastro(), atualizadoPor: "admin@teste.com", atualizadoEm: serverTimestamp() }));
  await assertSucceeds(setDoc(doc(db, "escala/b-dia__2027-01"), escala("admin@teste.com", "b-dia", UB)));
});
test("administrador gerencia acessos", async () => {
  const db = como("admin@teste.com");
  await assertSucceeds(getDocs(collection(db, "acessos")));
  await assertSucceeds(setDoc(doc(db, "acessos/novo@teste.com"), { papel: "gerente", atualizadoPor: "admin@teste.com", atualizadoEm: serverTimestamp() }));
  await assertSucceeds(deleteDoc(doc(db, "acessos/consulta@teste.com")));
});
test("acesso: rejeita papel inválido, e-mail com maiúsculas e campos extras", async () => {
  const db = como("admin@teste.com");
  const ok = { papel: "consulta", atualizadoPor: "admin@teste.com", atualizadoEm: serverTimestamp() };
  await assertFails(setDoc(doc(db, "acessos/x@teste.com"), { ...ok, papel: "dono" }));
  await assertFails(setDoc(doc(db, "acessos/Maiuscula@teste.com"), ok));
  await assertFails(setDoc(doc(db, "acessos/x@teste.com"), { ...ok, extra: true }));
});
test("administrador não rebaixa nem remove o próprio acesso", async () => {
  const db = como("admin@teste.com");
  await assertFails(setDoc(doc(db, "acessos/admin@teste.com"), { papel: "consulta", atualizadoPor: "admin@teste.com", atualizadoEm: serverTimestamp() }));
  await assertFails(deleteDoc(doc(db, "acessos/admin@teste.com")));
});

// ---- revogação e e-mail ----
test("acesso removido corta a leitura e a gravação na hora", async () => {
  await env.withSecurityRulesDisabled(async ctx => { await deleteDoc(doc(ctx.firestore(), "acessos/gerente.a@teste.com")); });
  const db = como("gerente.a@teste.com");
  await assertFails(getDoc(doc(db, "cadastro/principal")));
  await assertFails(setDoc(doc(db, "escala/a-dia__2027-01"), escala("gerente.a@teste.com")));
});
test("e-mail do login com maiúsculas é reconhecido", async () => {
  const db = env.authenticatedContext("g", { email: "Gerente.A@Teste.com" }).firestore();
  await assertSucceeds(getDoc(doc(db, "cadastro/principal")));
});
test("token sem e-mail não tem acesso", async () => {
  const db = env.authenticatedContext("semEmail", {}).firestore();
  await assertFails(getDoc(doc(db, "cadastro/principal")));
});

// ---- integridade do banco ----
test("ninguém apaga escala nem cadastro pelo site (nem o administrador)", async () => {
  const db = como("admin@teste.com");
  await assertFails(deleteDoc(doc(db, "escala/a-dia__2027-01")));
  await assertFails(deleteDoc(doc(db, "cadastro/principal")));
});
test("cadastro com campo fora da lista ou com funcionários demais é rejeitado", async () => {
  const db = como("gerente.a@teste.com"), c = { atualizadoPor: "gerente.a@teste.com", atualizadoEm: serverTimestamp() };
  await assertFails(setDoc(doc(db, "cadastro/principal"), { ...cadastro(), ...c, campoEstranho: 1 }));
  await assertFails(setDoc(doc(db, "cadastro/principal"), { ...cadastro(), ...c, employees: Object.fromEntries(Array.from({ length: 1001 }, (_, i) => ["f" + i, { id: "f" + i }])) }));
});
test("nomes com < > \" ` são rejeitados (acesso e autor da alteração)", async () => {
  const db = como("admin@teste.com");
  await assertFails(setDoc(doc(db, "acessos/z@teste.com"), { nome: "<img src=x>", papel: "gerente", atualizadoPor: "admin@teste.com", atualizadoEm: serverTimestamp() }));
  await assertFails(setDoc(doc(db, "escala/a-dia__2027-01"), escala("admin@teste.com", "a-dia", UA, "2027-01", { atualizadoPorNome: 'x" onmouseover="y' })));
});
test("gravação campo a campo (só a célula alterada) é aceita e validada", async () => {
  const db = como("gerente.a@teste.com");
  await assertSucceeds(updateDoc(doc(db, "escala/a-dia__2027-01"), new FieldPath("dias", "2027-01-05", "f1"), { s: "F" }, "atualizadoPor", "gerente.a@teste.com", "atualizadoEm", serverTimestamp()));
  await assertSucceeds(updateDoc(doc(db, "escala/a-dia__2027-01"), new FieldPath("dias", "2027-01-05", "f1"), deleteField(), "atualizadoPor", "gerente.a@teste.com", "atualizadoEm", serverTimestamp()));
  await assertFails(updateDoc(doc(db, "escala/a-dia__2027-01"), new FieldPath("dias", "2027-01-05", "f1"), { s: "F" }, "atualizadoPor", "outro@teste.com", "atualizadoEm", serverTimestamp()));
  await assertFails(updateDoc(doc(como("consulta@teste.com"), "escala/a-dia__2027-01"), new FieldPath("dias", "2027-01-05", "f1"), { s: "F" }, "atualizadoPor", "consulta@teste.com", "atualizadoEm", serverTimestamp()));
});
const versao = (email, alvo = "escala/a-dia__2027-01") => ({ alvo, dados: { teamId: "a-dia", dias: {} }, por: email, porNome: "Teste", em: serverTimestamp() });
test("histórico: editor cria cópia; consulta e visitante não", async () => {
  await assertSucceeds(addDoc(collection(como("gerente.a@teste.com"), "historico"), versao("gerente.a@teste.com")));
  await assertSucceeds(addDoc(collection(como("admin@teste.com"), "historico"), versao("admin@teste.com", "cadastro/principal")));
  await assertFails(addDoc(collection(como("consulta@teste.com"), "historico"), versao("consulta@teste.com")));
  await assertFails(addDoc(collection(visitante(), "historico"), versao("x@teste.com")));
});
test("histórico: rejeita autor falso, alvo inválido e campos extras", async () => {
  const db = como("gerente.a@teste.com");
  await assertFails(addDoc(collection(db, "historico"), versao("admin@teste.com")));
  await assertFails(addDoc(collection(db, "historico"), versao("gerente.a@teste.com", "acessos/admin@teste.com")));
  await assertFails(addDoc(collection(db, "historico"), { ...versao("gerente.a@teste.com"), extra: 1 }));
});
test("histórico: ninguém altera nem apaga; só o administrador lê", async () => {
  let id;
  await env.withSecurityRulesDisabled(async ctx => { const r = await addDoc(collection(ctx.firestore(), "historico"), { alvo: "cadastro/principal", dados: {}, por: "admin@teste.com", em: new Date() }); id = r.id; });
  await assertSucceeds(getDocs(collection(como("admin@teste.com"), "historico")));
  await assertFails(getDocs(collection(como("gerente.a@teste.com"), "historico")));
  await assertFails(getDoc(doc(como("consulta@teste.com"), "historico/" + id)));
  await assertFails(setDoc(doc(como("admin@teste.com"), "historico/" + id), { alvo: "cadastro/principal", dados: { x: 1 }, por: "admin@teste.com", em: serverTimestamp() }));
  await assertFails(deleteDoc(doc(como("admin@teste.com"), "historico/" + id)));
});
test("duas pessoas gravando células diferentes do mesmo mês ao mesmo tempo: nada se perde", async () => {
  const a = como("admin@teste.com"), g = como("gerente.a@teste.com"), ref = (db) => doc(db, "escala/a-dia__2027-01");
  await Promise.all([
    updateDoc(ref(a), new FieldPath("dias", "2027-01-05", "f1"), { s: "F" }, "atualizadoPor", "admin@teste.com", "atualizadoEm", serverTimestamp()),
    updateDoc(ref(g), new FieldPath("dias", "2027-01-05", "f2"), { s: "F" }, "atualizadoPor", "gerente.a@teste.com", "atualizadoEm", serverTimestamp()),
  ]);
  const snap = await getDoc(ref(a)); const dia = snap.data().dias["2027-01-05"];
  if (!dia || dia.f1?.s !== "F" || dia.f2?.s !== "F") throw new Error("alteração perdida: " + JSON.stringify(dia));
});

// ---- registro de acessos ----
const reg = (email, extra = {}) => ({ email, em: serverTimestamp(), aparelho: "tablet", navegador: "Safari", sistema: "iPadOS", tela: "1180x820", ...extra });
test("registro de acesso: qualquer nível registra o próprio; visitante e sem acesso não", async () => {
  for (const em of ["admin@teste.com", "gerente.a@teste.com", "consulta@teste.com"])
    await assertSucceeds(addDoc(collection(como(em), "registros"), reg(em)));
  await assertFails(addDoc(collection(como("estranho@teste.com"), "registros"), reg("estranho@teste.com")));
  await assertFails(addDoc(collection(visitante(), "registros"), reg("x@teste.com")));
});
test("registro de acesso: rejeita e-mail de outra pessoa, hora falsa, aparelho fora da lista e campos extras (ex.: IP)", async () => {
  const db = como("consulta@teste.com"), col = collection(db, "registros"), me = "consulta@teste.com";
  await assertFails(addDoc(col, reg("admin@teste.com")));
  await assertFails(addDoc(col, reg(me, { em: new Date(2020, 0, 1) })));
  await assertFails(addDoc(col, reg(me, { aparelho: "geladeira" })));
  await assertFails(addDoc(col, reg(me, { navegador: "<script>" })));
  await assertFails(addDoc(col, reg(me, { ip: "1.2.3.4" })));
});
test("registro de acesso: só o administrador lê; ninguém altera nem apaga", async () => {
  let id;
  await env.withSecurityRulesDisabled(async ctx => { const r = await addDoc(collection(ctx.firestore(), "registros"), { email: "gerente.a@teste.com", em: new Date() }); id = r.id; });
  await assertSucceeds(getDocs(collection(como("admin@teste.com"), "registros")));
  await assertFails(getDocs(collection(como("gerente.a@teste.com"), "registros")));
  await assertFails(getDoc(doc(como("gerente.a@teste.com"), "registros/" + id)));
  await assertFails(setDoc(doc(como("admin@teste.com"), "registros/" + id), reg("admin@teste.com")));
  await assertFails(deleteDoc(doc(como("admin@teste.com"), "registros/" + id)));
});

test("histórico: cópia do dia com código fixo só pode ser criada uma vez (a segunda tentativa é recusada)", async () => {
  const db = como("gerente.a@teste.com"), ref = doc(db, "historico/escala_bl-dia__2026-12__dia_2026-12-10");
  await assertSucceeds(setDoc(ref, versao("gerente.a@teste.com")));
  await assertFails(setDoc(ref, versao("gerente.a@teste.com")));
  await assertFails(setDoc(doc(como("admin@teste.com"), "historico/escala_bl-dia__2026-12__dia_2026-12-10"), versao("admin@teste.com")));
});

// ---- funcionários gravados um a um (mapa) ----
const empMapa = { f1: { id: "f1", name: "Fulano Teste", teamId: "a-dia", ordem: 0 }, f2: { id: "f2", name: "Beltrano Teste", teamId: "a-dia", ordem: 1 } };
test("cadastro: aceita funcionários em mapa e grava um funcionário sem mexer nos outros", async () => {
  await env.withSecurityRulesDisabled(async ctx => { await setDoc(doc(ctx.firestore(), "cadastro/principal"), { ...cadastro(), employees: empMapa }); });
  const db = como("gerente.a@teste.com");
  await assertSucceeds(updateDoc(doc(db, "cadastro/principal"), new FieldPath("employees", "f2"), { ...empMapa.f2, name: "Beltrano Novo" }, "atualizadoPor", "gerente.a@teste.com", "atualizadoEm", serverTimestamp()));
  await assertSucceeds(updateDoc(doc(como("admin@teste.com"), "cadastro/principal"), new FieldPath("employees", "f1"), { ...empMapa.f1, name: "Fulano Novo" }, "atualizadoPor", "admin@teste.com", "atualizadoEm", serverTimestamp()));
  let dados; await env.withSecurityRulesDisabled(async ctx => { dados = (await getDoc(doc(ctx.firestore(), "cadastro/principal"))).data(); });
  if (dados.employees.f1.name !== "Fulano Novo" || dados.employees.f2.name !== "Beltrano Novo") throw new Error("uma alteração foi perdida");
  await assertFails(updateDoc(doc(como("consulta@teste.com"), "cadastro/principal"), new FieldPath("employees", "f1"), { id: "f1" }, "atualizadoPor", "consulta@teste.com", "atualizadoEm", serverTimestamp()));
  await assertFails(updateDoc(doc(db, "cadastro/principal"), "employees", "texto", "atualizadoPor", "gerente.a@teste.com", "atualizadoEm", serverTimestamp()));
  await assertFails(updateDoc(doc(db, "cadastro/principal"), "employees", [{ id: "f1" }], "atualizadoPor", "gerente.a@teste.com", "atualizadoEm", serverTimestamp())); // formato antigo (lista)
  await assertFails(setDoc(doc(db, "cadastro/principal"), { ...cadastro(), employees: Object.fromEntries(Array.from({ length: 1001 }, (_, i) => ["f" + i, { id: "f" + i }])) }));
});
