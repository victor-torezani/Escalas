// Escala de Trabalho — validação das regras (descanso, domingos, dias seguidos…)
"use strict";
// ---------- validação ----------
let issueCache=null;
function invalidate(){issueCache=null;}
function issues(){ if(issueCache) return issueCache; issueCache=computeIssues(ui.team); return issueCache; }
function computeIssues(tid){
  const out=[]; const cfg=C(); const {min,max}=dataBounds(tid);
  if(!min) return {list:out,byCell:{}};
  const start=cfg.ruleStart;
  const first=weekStartOf(min), last=max;
  const days=[]; for(let d=first; d<=last; d=addDays(d,1)) days.push(d);
  const add=(sev,e,type,msg,dates)=>out.push({sev,emp:e?.id||"",empName:e?.name||"",type,msg,dates:dates||[],post:(dates&&dates.length?dates[dates.length-1]>=start:true)});
  for(const e of teamEmployees(tid,true).concat(guestsIn(tid,days))){
    if(!isRuled(e)||e.active===false) continue;
    if(!days.some(d=>applicable(e,d))) continue;
    const rot=isRotated(e);
    const S=d=>stat(e,d);
    // sexo
    // 1) dias seguidos
    let run=[];
    const flush=()=>{ const mx=run.length&&run[0]<start?Math.max(6,cfg.maxConsecutive):cfg.maxConsecutive; // sequência que começou no 6x1 (transição): limite legal de 6
      if(run.length>mx){ add("erro",e,"seguidos",run.length+" dias seguidos de trabalho (máx. "+mx+(mx<6?", política interna; limite do TST é 6":(run[0]<start&&cfg.maxConsecutive<6?", transição: sequência iniciada no 6x1, vale o limite legal":""))+"): "+br(run[0])+" a "+br(run[run.length-1])+".",run.slice(mx)); } run=[]; };
    for(const d of days){ if(S(d)==="T") run.push(d); else flush(); }
    flush();
    // 2) folgas por semana
    for(let ws=first; rot&&ws<=last; ws=addDays(ws,7)){
      const wd=range(ws,7), kind=weekKind(ws);
      const app=wd.filter(d=>applicable(e,d));
      if(!app.length) continue;
      const st=app.map(S);
      const req=restsReq(ws);
      const label="Semana "+br(ws)+"–"+br(addDays(ws,6))+(kind==="pre"?" (6x1)":kind==="mix"?" (transição)":"");
      if(st.some(s=>s==="FE"||s==="AF")){ continue; }
      const rests=st.filter(isRest).length, blanks=st.filter(s=>s==="").length;
      if(addDays(ws,6)>last) continue; // semana ainda não planejada por completo
      if(app.length<7){ if(rests===0&&blanks===0&&app.length>=6) add("aviso",e,"folgas",label+": semana parcial (admissão/desligamento) sem folga.",app); continue; }
      if(rests+blanks<req) add("erro",e,"folgas",label+": "+rests+" folga(s); o mínimo é "+req+".",wd);
      else if(rests<req&&blanks) add(kind==="pre"?"info":"aviso",e,"incompleto",label+": "+rests+" folga(s) e "+blanks+" dia(s) sem definição.",wd.filter(d=>S(d)===""));
      if(kind==="post"&&rests>=2&&cfg.consecutiveOffs!=="any"){
        const idx=wd.map((d,i)=>isRest(S(d))?i:-1).filter(i=>i>=0);
        let adj=false; for(let i=1;i<idx.length;i++) if(idx[i]===idx[i-1]+1) adj=true;
        if(!adj) add(cfg.consecutiveOffs==="require"?"erro":"info",e,"separadas",label+": folgas em dias separados.",wd.filter(d=>isRest(S(d))));
      }
    }
    // 3) domingos
    const N=sunWeeks(e); let streak=[];
    for(const d of days){ if(!rot||dow(d)!==0) continue;
      const s=S(d); if(s==="T"){ streak.push(d); if(streak.length>=N && d>=start) add("erro",e,"domingo",N+" domingos seguidos trabalhados ("+streak.slice(-N).map(br).join(", ")+"): precisa folgar ao menos 1 domingo a cada "+N+" semanas"+(e.sex==="F"?" (mulher, revezamento quinzenal)":"")+".",[d]); }
      else streak=[]; }
    // 4) horas (por dia, usando o horário da célula ou o padrão do funcionário)
    {
      const lim=cfg.use8h24?504:480; let noTime=0, night=false, prev=null, gapRest=0;
      for(const d of days){
        const s=S(d);
        if(s==="T"){
          const sh=dayShift(e,d);
          if(!sh){ noTime++; prev=null; gapRest=0; continue; }
          if(sh.work>lim) add("erro",e,"jornada",br(d)+": jornada de "+hm(sh.work)+" ("+sh.label+"), acima de "+hm(lim)+".",[d]);
          if(sh.work>360&&sh.brk<60) add("aviso",e,"intervalo",br(d)+": jornada acima de 6h com intervalo de "+sh.brk+" min (mínimo 1h).",[d]);
          else if(sh.work>240&&sh.work<=360&&sh.brk<15) add("aviso",e,"intervalo",br(d)+": jornada entre 4h e 6h com intervalo menor que 15 min.",[d]);
          if(!night&&nightMin(sh)>0&&d>=start){ night=true; add("info",e,"noturno","Tem trabalho entre 22h e 5h (ex.: "+br(d)+" "+sh.label+"): adicional noturno de 20% e hora noturna de 52min30s.",[]); }
          if(prev){ const gap=sh.start-prev.end, need=660+1440*gapRest;
            if(gap<need) add("erro",e,gapRest?"descanso24":"interjornada",(gapRest?gapRest+" folga(s) entre "+br(prev.d)+" e "+br(d)+": descanso de "+hm(gap)+", mínimo "+hm(need)+" (24h por folga + 11h)":"Entre "+br(prev.d)+" e "+br(d)+": intervalo de "+hm(gap)+" (mínimo 11h)")+".",[d]); }
          prev={d,end:sh.end}; gapRest=0;
        } else if(s===""||s==="NA"){ prev=null; gapRest=0; }
        else gapRest++;
      }
      for(let ws=first; ws<=last; ws=addDays(ws,7)){
        const wd=range(ws,7).filter(d=>d<=last&&S(d)==="T"); const shs=wd.map(d=>dayShift(e,d));
        if(!wd.length||shs.some(x=>!x)) continue;
        const tot=shs.reduce((a,x)=>a+x.work,0), wl=weeklyLimitFor(e,ws);
        if(tot>wl) add("erro",e,"horas","Semana "+br(ws)+": "+hm(tot)+" previstas, acima de "+hm(wl)+(e.type==="Parcial"?" (tempo parcial)":"")+".",wd);
      }
      if(e.type==="Parcial"&&!(+e.partialHours)) add("aviso",e,"cadastro","Tempo parcial sem horas semanais contratadas: usando 30h.",[]);
    }
    if(C().avisarHorario){ if(rot&&!(e.horarios||[]).length&&days.some(d=>d>=start&&applicable(e,d))) add("aviso",e,"cadastro","Sem horário de trabalho cadastrado (Cadastros → Funcionários → Editar).",[]);
    { const p=fichaPendente(e); if(p) add("aviso",e,"cadastro","Horário que vale a partir de "+brFull(p.desde)+" ("+horarioTxt(p)+") sem ficha assinada pelo funcionário.",[]); } }
    // 4b) dias seguidos em turnos diferentes (puxado para outro turno)
    // Noite num dia e outro turno no dia seguinte: risco de menos de 11h entre jornadas. Se os dois horários são conhecidos
    // (do funcionário ou padrão do turno), a conta exata das 11h acima já confere; senão, fica este aviso. Dia → Noite sobra folga: sem aviso.
    for(let i=1;i<days.length;i++){ const a=days[i-1],b=days[i]; if(S(a)==="T"&&S(b)==="T"&&whereWorks(e,a)!==whereWorks(e,b)&&b>=start){
      const ta=state.teams.find(x=>x.id===whereWorks(e,a)), tb=state.teams.find(x=>x.id===whereWorks(e,b));
      if(ehNoite(ta)&&!ehNoite(tb)&&!(dayShift(e,a)&&dayShift(e,b))) add("aviso",e,"troca","Noite em "+br(a)+" ("+teamLabel(ta)+") e "+teamLabel(tb)+" em "+br(b)+": risco de menos de 11h entre jornadas. Confira a saída da noite e a entrada do dia seguinte.",[a,b]); } }
    // 5) posição fora do cadastro, feriado trabalhado, dias vazios
    const blanks=[];
    for(const d of days){ const s=S(d), en=entry(e,d);
      if(s==="T"&&!en?.at&&en?.p2&&!(e.positions||[]).includes(en.p2)) add("aviso",e,"posicao","Em "+br(d)+" acumula "+(posById(en.p2)?.name||en.p2)+", fora das posições cadastradas.",[d]);
      if(s==="T"&&!en?.at&&en?.p&&!(e.positions||[]).includes(en.p)) add("aviso",e,"posicao","Em "+br(d)+" escalado em "+(posById(en.p)?.name||en.p)+", fora das posições cadastradas.",[d]);
      const cl=closureFor(tid,d); if(cl&&!cl.closed&&s==="T"&&d>=start) add("info",e,"feriado","Trabalha em "+br(d)+" ("+cl.name+"): compensar ou pagar em dobro.",[d]);
      if(s===""&&d>=start&&d<=max) blanks.push(d);
    }
    if(blanks.length) add("aviso",e,"vazio",blanks.length+" dia(s) sem definição a partir de "+br(start)+": "+blanks.slice(0,8).map(br).join(", ")+(blanks.length>8?"…":""),blanks);
  }
  // cobertura
  for(const d of days){ if(d<start) continue;
    const cov=coverage(tid,d);
    const short=cov.filter(c=>c.need>c.have);
    if(short.length) out.push({sev:"aviso",emp:"",empName:"",type:"cobertura",msg:DOW[dow(d)]+" "+br(d)+": faltam "+short.map(c=>(c.need-c.have)+" em "+c.pos.name).join(", ")+".",dates:[d],post:true});
  }
  for(let k=out.length-1;k>=0;k--){ const i=out[k]; const e=i.emp&&empById(i.emp); if(!e||e.teamId===tid) continue;
    // puxado de outro turno: as regras dele são cobradas no turno de origem; aqui só o que cai nos dias em que trabalha aqui
    if(["vazio","cadastro"].includes(i.type)){ out.splice(k,1); continue; }
    const hd=i.dates.filter(d=>entry(e,d)?.at===tid); if(!hd.length){ out.splice(k,1); continue; }
    i.dates=hd; i.post=hd[hd.length-1]>=start; }
  const byCell={};
  for(const i of out){ if(!i.emp||i.sev==="info") continue; for(const d of i.dates){ (byCell[i.emp+"|"+d] ||= []).push(i); } }
  return {list:out,byCell};
}
function coverage(tid,d){
  const res=teamPositions(tid).map(p=>({pos:p,need:demandFor(tid,p.id,d),have:0,who:[]}));
  for(const e of teamEmployees(tid,true).concat(state.employees.filter(x=>x.teamId!==tid&&entry(x,d)?.at===tid))){
    if(!worksAt(e,d,tid)) continue;
    const en=entry(e,d); const pid=en?.p||primaryPos(e); const r=res.find(x=>x.pos.id===pid);
    if(r){r.have++;r.who.push(e.name);}
    if(en?.p2&&en.p2!==pid){ const r2=res.find(x=>x.pos.id===en.p2); if(r2){r2.have++;r2.who.push(e.name+" (acumula)");} }
  }
  return res;
}
