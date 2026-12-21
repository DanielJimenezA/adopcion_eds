"use strict";
const $ = (id) => document.getElementById(id),
  fmt = (n) => new Intl.NumberFormat("es-MX").format(n),
  pct = (n) =>
    new Intl.NumberFormat("es-MX", {
      style: "percent",
      maximumFractionDigits: 1,
    }).format(n);
const names = {
  sinba_ce: "Consulta externa",
  sinba_pf: "Planificación familiar",
  sinba_sm: "Salud mental",
  sinba_sb: "Salud bucal",
  sinba_proc: "Procedimientos quirúrgicos",
  sinba_proc_q: "Procedimientos dentro de quirófano",
  sinba_egr: "Egresos",
  eds_moce: "MoCE",
  eds_cir: "Cirugías",
  eds_hosp: "Hospitalizaciones",
  seul_urgencias: "Urgencias",
  pheds_urgencias: "Urgencias",
};
let data,
  quality,
  chart,
  details,
  auditDetails,
  monthlyDetails,
  mapChart,
  barChart,
  mapReady = false,
  unitNames = {};
const smallCharts = [];
const HRAES = new Set([
  "CSIMB003506",
  "CSIMB003511",
  "OCIMB006826",
  "GTIMB000015",
  "MCIMB012295",
  "TSIMB002865",
  "YNIMB000012",
]);
const inGroup = (c) =>
  $("group").value === "hraes" ? HRAES.has(c) : !HRAES.has(c);
const HIDDEN = new Set(["ce_2025", "ce_2026"]);
const INTEGRAL = ["sinba_ce", "sinba_pf", "sinba_sm", "sinba_sb"];
const ENTITY_NAMES = {
  AG: "Aguascalientes",
  BC: "Baja California",
  BS: "Baja California Sur",
  CC: "Campeche",
  CS: "Chiapas",
  CH: "Chihuahua",
  CL: "Coahuila",
  CM: "Colima",
  DF: "Ciudad de México",
  DG: "Durango",
  GT: "Guanajuato",
  GR: "Guerrero",
  HG: "Hidalgo",
  JC: "Jalisco",
  MC: "México",
  MN: "Michoacán",
  MS: "Morelos",
  NT: "Nayarit",
  NL: "Nuevo León",
  OC: "Oaxaca",
  PL: "Puebla",
  QT: "Querétaro",
  QR: "Quintana Roo",
  SP: "San Luis Potosí",
  SL: "Sinaloa",
  SR: "Sonora",
  TC: "Tabasco",
  TS: "Tamaulipas",
  TL: "Tlaxcala",
  VZ: "Veracruz",
  YN: "Yucatán",
  ZS: "Zacatecas",
};
// Un selector identifica un año calendario Y una semana ISO, no solo su número.
const dateText = iso => iso ? iso.split("-").reverse().join("/") : "—";
const padWeek = week => String(week).padStart(2, "0");
function weekEnd(week, year = 2026) {
  if (year === 2025 && week === 53) return "2025-12-31";
  if (year === 2026 && week === data.metadata.ultima_semana_iso)
    return data.metadata.fecha_corte;
  const d = new Date(Date.UTC(year, 0, 4));
  d.setUTCDate(4 - ((d.getUTCDay() + 6) % 7) + (week - 1) * 7 + 6);
  return d.toISOString().slice(0, 10);
}
function weekStartDate(week, year) {
  if (week === 1) return year + "-01-01";
  const prev = new Date(weekEnd(week - 1, year) + "T00:00:00Z");
  prev.setUTCDate(prev.getUTCDate() + 1);
  return prev.toISOString().slice(0, 10);
}
function period(year, week, equivalent = false) {
  const date = equivalent && week === data.metadata.ultima_semana_iso &&
      week <= 52 ? data.metadata.fecha_corte_2025 : weekEnd(week, year);
  return {year, week, date, equivalent: equivalent && date !== weekEnd(week, year)};
}
function periodLabel(p, date = false) {
  if (!p) return "No aplica";
  const label = p.year === 2025 && p.week === 53 ? "2025 · cierre anual (29–31 dic)" :
    p.year + " · S" + padWeek(p.week) + (p.equivalent ||
      (p.year === 2026 && p.week === data.metadata.ultima_semana_iso && data.metadata.semana_final_parcial) ? "*" : "");
  return date ? label + " (" + dateText(p.date) + ")" : label;
}
function parsePeriod(value) {
  const [year, week] = String(value).split("-").map(Number);
  if (![2025, 2026].includes(year) || !Number.isInteger(week) || week < 1 || week > (year === 2025 ? 53 : data.metadata.ultima_semana_iso))
    throw Error("Selecciona un año y una semana válidos.");
  return period(year, week);
}
function availablePeriods() {
  return [2025, 2026].flatMap(year => Array.from(
    {length: year === 2025 ? 53 : data.metadata.ultima_semana_iso},
    (_,i) => period(year,i+1)));
}
const equivalent25 = p => period(2025, Math.min(p.week, 52), p.week <= 52);
function comparisonContext(initial = $("weekStart").value, final = $("week").value) {
  const start = parsePeriod(initial), end = parsePeriod(final);
  if (start.date > end.date) throw Error("La semana inicial no puede ser posterior a la final.");
  if (start.year !== end.year) return {
    mode: "cross", start, end,
    first: {historical:start,current:null},
    last: {historical:start,current:end},
    fromWeek: 1
  };
  if (start.year === 2025) return {
    mode:"history", start,end,
    first:{historical:start,current:null},last:{historical:end,current:null},fromWeek:start.week
  };
  return {mode:"aligned",start,end,
    first:{historical:equivalent25(start),current:start},
    last:{historical:equivalent25(end),current:end},fromWeek:start.week};
}
function pairCaption(pair) {
  return "Referencia "+periodLabel(pair.historical,true)+" · Actual "+periodLabel(pair.current,true);
}
function territoryCutCaption(ctx) {
  const initial = $("territoryCut")?.value === "initial";
  return "Corte " + (initial ? "inicial" : "final") + " · " + pairCaption(initial ? ctx.first : ctx.last);
}
function matchingClues(area) {
  const entity = $("entity").value, clue = $("clues").value;
  return Object.keys(details.areas[area] || {}).filter(c =>
    (entity === "ALL" || c.startsWith(entity)) &&
    (clue === "ALL" || c === clue) && inGroup(c));
}
function availableClues(area) {
  return {values:Object.keys(details.areas[area] || {}).filter(inGroup),diagnostic:false};
}
// Referencia equivalente parcial: leer solo los días comparables, conservando
// la semana completa en el histórico cuando se selecciona explícitamente 2025.
function sourceWeek(s, clue, key, p, week) {
  if (!p || week > p.week) return null;
  if (p.equivalent && week === p.week) {
    const partial = monthlyDetails.equivalente_2025?.[s.area]?.[clue]?.[key] || {};
    return Object.values(partial).reduce((x,y)=>x+y,0);
  }
  return details.areas[s.area]?.[clue]?.[key]?.[`${p.year}-${week}`] || 0;
}
function sourceTotal(s, clue, keys, p) {
  if (!p) return null;
  let total=0;
  for (const k of keys) for(let w=1;w<=p.week;w++) total+=sourceWeek(s,clue,k,p,w)||0;
  return total;
}
function hasReference(s, c, year) {
  const src=details.areas[s.area]?.[c] || {};
  return s.sinba_sources.some(k => Object.entries(src[k]||{}).some(
    ([key,n])=>key.startsWith(year+"-") && n>0));
}
const countText = (v, available = true) => !available ? "No aplica" : v==null ? "Sin histórico" : fmt(v);
const deltaText = v => v == null ? "—" : (v>0?"+":"")+fmt(v);
function snapshots(s,pair) {
  const empty=(code,name)=>({code,name,s25:0,s26:0,eds:0,clues:0,withEds:0,
    comparable25:0,comparable26:0,withoutHistory25:0,withoutHistory26:0,
    denominator25:0,denominator26:0,numerator25:0,numerator26:0,hist25InCut:0});
  const all=empty("ALL","Total"), byEntity={};
  for (const c of matchingClues(s.area)) {
    const prefix=c.slice(0,2), o=byEntity[prefix] ||= empty(prefix,ENTITY_NAMES[prefix]||prefix);
    const h25=hasReference(s,c,2025),h26=hasReference(s,c,2026);
    const s25=sourceTotal(s,c,s.sinba_sources,pair.historical),s26=sourceTotal(s,c,s.sinba_sources,pair.current);
    const eds=sourceTotal(s,c,[s.eds_source],pair.current);
    for(const item of [all,o]) {
      item.clues++; item.s25+=s25||0; item.s26+=s26||0; item.eds+=eds||0;
      if(eds>0)item.withEds++;
      if(h25)item.comparable25++;else item.withoutHistory25++;
      if(h26)item.comparable26++;else item.withoutHistory26++;
      // Para un porcentaje, el numerador y denominador utilizan las mismas
      // unidades con volumen SINBA válido en el corte elegido.
      if(s25>0){item.denominator25+=s25;item.numerator25+=eds||0;item.hist25InCut++;}
      if(s26>0){item.denominator26+=s26;item.numerator26+=eds||0;}
    }
  }
  const finish=o=>({...o,
    s25:pair.historical && o.comparable25 ? o.s25:null,
    s26:pair.current && o.comparable26 ? o.s26:null,
    eds:pair.current?o.eds:null,
    withEds:pair.current?o.withEds:null,
    p25:pair.current&&o.denominator25>0?100*o.numerator25/o.denominator25:null,
    p26:pair.current&&o.denominator26>0?100*o.numerator26/o.denominator26:null});
  return {total:finish(all),entities:Object.values(byEntity).map(finish)};
}
function comparisonText(s,ctx,a,b) {
  if(ctx.mode==="cross") {
    const delta=v=>v==null||a.s25==null?"No calculable":deltaText(v-a.s25);
    return `${refName(s)} 2025 (${periodLabel(ctx.start)}): ${countText(a.s25)} | ${refName(s)} 2026 (${periodLabel(ctx.end)}): ${countText(b.s26)} (dif. vs 2025: ${delta(b.s26)}) | ${edsName(s)} 2026: ${countText(b.eds)} (dif. vs 2025: ${delta(b.eds)})`;
  }
  return [["s25",refName(s)+" 2025"],["s26",refName(s)+" 2026"],["eds",edsName(s)+" 2026"]]
    .filter(([key])=>ctx.mode!=="history"||key==="s25")
    .map(([key,label])=>`${label}: ${countText(a[key])} → ${countText(b[key])} (Δ ${deltaText(a[key]==null||b[key]==null?null:b[key]-a[key])})`).join(" | ");
}
function updateEntities() {
  const area = $("area").value,
    previous = $("entity").value;
  const { values } = availableClues(area);
  const prefixes = [...new Set(values.map((c) => c.slice(0, 2)))].sort();
  $("entity").replaceChildren(
    new Option("todas las entidades", "ALL"),
    ...prefixes.map(
      (x) => new Option((ENTITY_NAMES[x] || x) + " (" + x + ")", x),
    ),
  );
  $("entity").value = prefixes.includes(previous) ? previous : "ALL";
  updateClues();
}
function normalizeClues(value) {
  return String(value ?? "")
    .trim()
    .toUpperCase();
}

function cluesLabel(clues) {
  const code = normalizeClues(clues);
  const name = unitNames[code];

  return name ? `${code} — ${name}` : code;
}
function updateClues() {
  const area = $("area").value,
    previous = $("clues").value,
    entity = $("entity").value;
  const { values, diagnostic } = availableClues(area);
  const term = ($("cluesSearch")?.value || "").trim().toLocaleLowerCase("es");
  const clues = values
    .filter(
      (c) =>
        (entity === "ALL" || c.startsWith(entity)) &&
        (!term ||
          `${c} ${unitNames[c] || ""}`.toLocaleLowerCase("es").includes(term)),
    )
    .sort();
  $("clues").replaceChildren(
    new Option(
      (diagnostic
        ? "CLUES disponibles (sin coincidencias)"
        : "todas las CLUES") +
        " (" +
        clues.length +
        ")",
      "ALL",
    ),
    ...clues.map(
      (c) => new Option(unitNames[c] ? `${c} — ${unitNames[c]}` : c, c),
    ),
  );
  $("clues").value = clues.includes(previous) ? previous : "ALL";
  render();
}

const refName = s => s.area === "Urgencias" ? "SEUL" : "SINBA";
const edsName = s => s.area === "Urgencias" ? "PHEDS" : "EDS";
function scenarioName(s) {
  if (s.id === "integral_triple")
    return `${refName(s)} 2025 vs ${refName(s)} 2026 vs ${edsName(s)} ${
      names[s.eds_source]
    } 2026 (${s.sinba_sources.map((k) => names[k]).join(" + ")})`;
  const left = s.sinba_sources.map((x) => names[x]).join(" + ");
  return `${refName(s)} ${s.sinba_year}: ${left} vs ${edsName(s)} 2026: ${names[s.eds_source]}`;
}
function visibleScenarios(area) {
  return data.escenarios.filter(
    (s) => s.area === area && !HIDDEN.has(s.id) && s.id !== "integral_triple",
  );
}
function mainScenario(area) {
  const base =
    visibleScenarios(area).find(
      (s) =>
        s.sinba_year === 2025 &&
        s.sinba_sources.length ===
          Math.max(
            ...visibleScenarios(area).map((x) => x.sinba_sources.length),
          ),
    ) || visibleScenarios(area)[0];
  return base
    ? { ...base, id: "integral_triple", sinba_sources: [...base.sinba_sources] }
    : null;
}
function selected() {
  return mainScenario($("area").value);
}
const MONTH_NAMES=["Ene","Feb","Mar","Abr","May","Jun","Jul","Ago","Sep","Oct","Nov","Dic"];
function plotRows(s,ctx,view) {
  const p25=ctx.last.historical,p26=ctx.last.current,cohort=matchingClues(s.area);
  const fields=[["sinba",p25,s.sinba_sources],["sinba2026",p26,s.sinba_sources],["eds",p26,[s.eds_source]]];
  const lo=ctx.fromWeek,hi=Math.max(p25?.week||0,p26?.week||0);
  if(view==="monthly"){
    const month=p=>p?Number(p.date.slice(5,7)):0;
    const lower=p=>p?Number(weekStartDate(Math.min(lo,p.week),p.year).slice(5,7)):12;
    const first=Math.min(lower(p25),lower(p26)),last=Math.max(month(p25),month(p26));
    const rows=Array.from({length:last-first+1},(_,i)=>({month:first+i,label:MONTH_NAMES[first+i-1],sinba:null,sinba2026:null,eds:null}));
    for(const [field,p,keys] of fields){
      if(!p||p.week<lo||(field!=="eds"&&!cohort.some(c=>hasReference(s,c,p.year))))continue;
      for(const row of rows) if(row.month>=lower(p)&&row.month<=month(p))row[field]=0;
      for(const c of cohort)for(const k of keys){
        const src=monthlyDetails.areas[s.area]?.[c]?.[k]||{};
        for(const [key,n] of Object.entries(src)){
          const [y,m,w]=key.split("-").map(Number);
          if(y!==p.year||w<lo||w>p.week||p.equivalent&&w===p.week)continue;
          if(rows[m-first]?.[field]!=null)rows[m-first][field]+=n;
        }
        if(p.equivalent){
          const eq=monthlyDetails.equivalente_2025?.[s.area]?.[c]?.[k]||{};
          for(const [key,n] of Object.entries(eq)){
            const [y,m,w]=key.split("-").map(Number);
            if(y===p.year&&w===p.week&&w>=lo&&rows[m-first]?.[field]!=null)rows[m-first][field]+=n;
          }
        }
      }
    }
    return rows;
  }
  const rows=Array.from({length:hi},(_,i)=>{
    const w=i+1;
    return {week:w,label:w===53&&p25?.week===53 ? (p26?.week===53?"Cierre25 / S53":"Cierre 25") :
      "S"+padWeek(w)+(p26?.week===w&&p26.date===data.metadata.fecha_corte&&data.metadata.semana_final_parcial?"*":""),sinba:null,sinba2026:null,eds:null};
  });
  for(const [field,p,keys] of fields){
    if(!p||(field!=="eds"&&!cohort.some(c=>hasReference(s,c,p.year))))continue;
    let running=0;
    for(let w=1;w<=p.week;w++){
      let n=0;
      for(const c of cohort)for(const k of keys)n+=sourceWeek(s,c,k,p,w)||0;
      running+=n;
      rows[w-1][field]=view==="cumulative"?running:n;
    }
  }
  return rows.filter(r=>r.week>=lo);
}
function graphOption(s,rows) {
  const series=[
    {name:refName(s)+" 2025",key:"sinba",color:"#9F2241"},
    {name:refName(s)+" 2026",key:"sinba2026",color:"#A57F2C"},
    {name:edsName(s)+" "+names[s.eds_source]+" 2026",key:"eds",color:"#006657"}
  ];
  return {
    animation:true,animationDuration:1000,animationDurationUpdate:500,
    color:series.map(x=>x.color),
    tooltip:{trigger:"axis",formatter:params=>"<strong>"+(params[0]?.axisValueLabel||"")+"</strong><br>"+
      params.map(x=>x.marker+" "+x.seriesName+": <strong>"+(x.value==null?"No disponible":fmt(x.value))+"</strong>").join("<br>")},
    legend:{top:4,type:"scroll",textStyle:{fontSize:12,color:"#264c42"}},
    grid:{top:75,left:65,right:95,bottom:55,containLabel:true},
    xAxis:{type:"category",boundaryGap:false,data:rows.map(r=>r.label),axisLabel:{fontSize:12,interval:rows.length>26?"auto":0}},
    yAxis:{type:"value",min:0,name:"Registros",axisLabel:{formatter:v=>v>=1000000?(v/1000000).toFixed(1)+"M":v>=1000?Math.round(v/1000)+"k":v}},
    series:series.map(x=>({name:x.name,type:"line",data:rows.map(r=>r[x.key]),
      itemStyle:{color:x.color},lineStyle:{color:x.color,width:3},showSymbol:rows.filter(r=>r[x.key]!=null).length===1,
      emphasis:{focus:"series"},endLabel:{show:true,formatter:({seriesName})=>seriesName,color:x.color,fontSize:10},
      labelLayout:{moveOverlap:"shiftY"}}))
  };
}
function render() {
  const s=selected();
  if(!s)return;
  const ctx=comparisonContext(),view=$("view").value;
  const first=snapshots(s,ctx.first),last=snapshots(s,ctx.last),a=first.total,b=last.total;
  const specs=[["s25","sinba2025","ref25Cut",refName(s)+" 2025","historical"],
    ["s26","sinba2026","ref26Cut",refName(s)+" 2026","current"],["eds","eds","edsCut",edsName(s)+" 2026","current"]];
  $("ref25Title").textContent=refName(s)+" 2025 · acumulado";
  $("ref26Title").textContent=refName(s)+" 2026 · acumulado";
  $("edsTitle").textContent=edsName(s)+" 2026 · acumulado";
  for(const [key,id,note,label,periodKey] of specs){
    const p0=ctx.first[periodKey],p1=ctx.last[periodKey];
    $(id).textContent=countText(b[key],!!p1);
    $(note).textContent=p1?periodLabel(p1,true):"Fuera del año seleccionado";
    if(ctx.mode==="cross"){
      $(note+"Initial").textContent=key==="s25"?"Referencia seleccionada en 2025":
        "Corte inicial: "+periodLabel(ctx.start);
      $(note+"Delta").textContent=key==="s25"?"Base de comparación":
        a.s25==null||b[key]==null?"Sin referencia comparable":"Dif. vs "+refName(s)+" 2025: "+deltaText(b[key]-a.s25);
    }else{
      $(note+"Initial").textContent=p0?periodLabel(p0)+": "+countText(a[key]):"Sin corte para este año";
      $(note+"Delta").textContent=a[key]==null||b[key]==null?"—":"Variación: "+deltaText(b[key]-a[key]);
    }
  }
  $("cohort").textContent=b.withEds==null?"No aplica":fmt(b.withEds);
  $("cohortInitial").textContent=a.withEds==null?"Sin registros EDS 2025 en este tablero":
    periodLabel(ctx.start)+": "+fmt(a.withEds)+" · Variación: "+deltaText(b.withEds-a.withEds);
  $("shareTitle").textContent="Relación "+edsName(s)+" 2026 / "+refName(s)+" 2025";
  $("share").textContent=b.p25==null?"No calculable":pct(b.p25/100);
  $("shareExplanation").textContent=ctx.last.current?"Solo CLUES con volumen histórico en el corte elegido":"No se dispone de EDS 2025";
  $("shareInitial").textContent=a.p25==null?"Corte inicial: no calculable":
    "Inicial: "+pct(a.p25/100)+(b.p25!=null?" · Variación: "+(b.p25-a.p25).toFixed(1)+" p.p.":"");
  $("mapSubtitle").textContent=edsName(s)+" 2026 / "+refName(s)+" 2025 · "+territoryCutCaption(ctx);
  $("barsSubtitle").textContent=territoryCutCaption(ctx);
  $("barsNote").textContent="Las barras comparten escala desde cero. No se suman sistemas ni años. El porcentaje usa las unidades con volumen histórico en el corte seleccionado.";
  $("emptyNotice").hidden=b.clues!==0;
  $("cohortWarning").hidden=b.withoutHistory25===0&&b.withoutHistory26===0;
  $("cohortWarning").textContent=`${fmt(b.withoutHistory25)} CLUES sin histórico 2025 y ${fmt(b.withoutHistory26)} sin registros SINBA/SEUL 2026. Los registros EDS se conservan; el porcentaje histórico usa únicamente unidades con referencia válida en el corte.`;
  $("filterNotice").textContent=`Universo EDS: ${fmt(b.clues)} CLUES en la selección · ${$("entity").selectedOptions[0].text} · ${$("clues").value==="ALL"?"todas las CLUES":$("clues").value}.`;
  $("chartTitle").textContent=(view==="monthly"?"Evolución mensual":view==="cumulative"?"Evolución acumulada":"Evolución semanal")+" · "+s.area;
  $("chartSubtitle").textContent=ctx.mode==="cross"?"Series alineadas por semana del año; 2025 y 2026 concluyen en sus cortes respectivos. "+pairCaption(ctx.last):
    ctx.mode==="history"?"Histórico 2025 · "+periodLabel(ctx.start,true)+" → "+periodLabel(ctx.end,true):
    "Semanas equivalentes · "+periodLabel(ctx.start,true)+" → "+periodLabel(ctx.end,true)+" · Referencia "+periodLabel(ctx.last.historical,true);
  $("weekComparison").textContent="Inicial: "+periodLabel(ctx.start,true)+" · Final: "+periodLabel(ctx.end,true)+". "+
    (ctx.mode==="cross"?"Comparación de acumulados desde el 1 de enero de cada año; no mide crecimiento entre duraciones iguales. El corte 2025 seleccionado es la referencia fija.":
     "Cada corte acumula desde el 1 de enero. Variación = final menos inicial.")+
    (ctx.end.year===2026&&ctx.end.date===data.metadata.fecha_corte&&data.metadata.semana_final_parcial?" * Semana 2026 parcial.":"");
  const rows=plotRows(s,ctx,view);
  chart.setOption(graphOption(s,rows),true);
  renderTerritory(s,ctx,first,last);
  $("executiveReading").textContent=comparisonText(s,ctx,a,b)+". "+
    (b.p25==null?"No hay una relación histórica calculable en la selección.":
     `El volumen ${edsName(s)} 2026 representa ${pct(b.p25/100)} de ${refName(s)} 2025 en ${fmt(b.hist25InCut)} CLUES con volumen histórico en el corte seleccionado. `)+
    " Los conteos son filas, no eventos deduplicados. La relación no es una tasa de adopción de unidades.";
}
function rebuild(){updateEntities();}
function download(){
  const s=selected(),ctx=comparisonContext(),view=$("view").value,rows=plotRows(s,ctx,view);
  const lines=[["periodo","corte_inicial","corte_final","referencia_2025","corte_2026",
    refName(s).toLowerCase()+"_2025",refName(s).toLowerCase()+"_2026",edsName(s).toLowerCase()+"_2026"].join(","),
    ...rows.map(r=>[r.label,ctx.start.date,ctx.end.date,ctx.last.historical?.date||"",ctx.last.current?.date||"",
      r.sinba??"",r.sinba2026??"",r.eds??""].join(","))];
  const url=URL.createObjectURL(new Blob(["\ufeff"+lines.join("\r\n")],{type:"text/csv;charset=utf-8"}));
  const a=document.createElement("a");a.href=url;a.download=`adopcion_${s.area}_${view}_${ctx.start.date}_${ctx.end.date}.csv`;a.click();URL.revokeObjectURL(url);
}
async function init() {
  try {
    if (!window.echarts)
      throw new Error(
        "No se pudo cargar ECharts. Comprueba la conexión a internet.",
      );
    const [r, q, d, ad, md] = await Promise.all([
      fetch("data/series_semanales.json", {cache: "no-store"}),
      fetch("data/resumen_calidad.json", {cache: "no-store"}),
      fetch("data/detalle_clues.json", {cache: "no-store"}),
      fetch("data/auditoria_clues.json", {cache: "no-store"}),
      fetch("data/detalle_mensual.json", {cache: "no-store"}),
    ]);
    if (!r.ok || !q.ok || !d.ok || !ad.ok || !md.ok)
      throw new Error(
        "Faltan los JSON: ejecuta el procesador antes de publicar.",
      );
    data = await r.json();
    quality = await q.json();
    details = await d.json();
    auditDetails = await ad.json();
    monthlyDetails = await md.json();
    if (data.metadata?.version_corte !== 3 ||
        !data.metadata.id_proceso ||
        [quality, details, auditDetails, monthlyDetails].some(
          x => x.metadata?.id_proceso !== data.metadata.id_proceso
        ))
      throw new Error("Los JSON están desactualizados o no pertenecen al mismo corte. Regenera los cinco archivos con python scripts/build_data.py.");
    if (!data.metadata?.metodo_cruce?.startsWith("Universo EDS por área"))
      throw new Error("Los JSON todavía corresponden al cruce antiguo SINBA–EDS. Ejecuta python scripts/build_data.py y recarga el tablero.");

    if (!data.escenarios.some(s => s.area === "Urgencias")) {
      const option = [...$("area").options].find(o => o.value === "Urgencias");
      if (option) { option.disabled = true; option.textContent = "Urgencias (regenerar datos)"; }
    }
    chart = echarts.init($("chart"));
    // window.addEventListener("resize", () => {
    //   chart.resize();
    //   mapChart?.resize();
    //   barChart?.resize();
    // });
    window.addEventListener("resize", () => {
      chart.resize();
      mapChart?.resize();
      barChart?.resize();
    });
    barChart = echarts.init($("entityBars"));
    mapChart = echarts.init($("mexicoMap"));
    const last = data.metadata.ultima_semana_iso;

    try {
      const response = await fetch("config/unidades_catalogo.csv");

      if (!response.ok) {
        throw new Error(`HTTP ${response.status}`);
      }

      const csv = (await response.text()).replace(/^\uFEFF/, "");
      const lines = csv.split(/\r?\n/).filter(Boolean);

      // Extrae campos CSV con comillas y comas internas.
      function parseCSVLine(line) {
        const fields = [];
        let field = "";
        let quoted = false;

        for (let i = 0; i < line.length; i++) {
          const ch = line[i];

          if (ch === '"') {
            if (quoted && line[i + 1] === '"') {
              field += '"';
              i++;
            } else {
              quoted = !quoted;
            }
          } else if (ch === "," && !quoted) {
            fields.push(field);
            field = "";
          } else {
            field += ch;
          }
        }

        fields.push(field);
        return fields;
      }

      const delimiter = lines[0].includes(";") ? ";" : ",";

      for (const line of lines.slice(1)) {
        const fields = delimiter === "," ? parseCSVLine(line) : line.split(";");

        const clues = (fields[0] || "").trim().toUpperCase();
        const nombre = (fields[1] || "").trim();

        if (clues && nombre) {
          unitNames[clues] = nombre;
        }
      }

      console.log("Unidades del catálogo:", Object.keys(unitNames).length);
    } catch (error) {
      console.warn("No se pudo cargar el catálogo de unidades:", error);
    }
    const opts = () => availablePeriods().map(p=>new Option(periodLabel(p,true),p.year+"-"+padWeek(p.week)));
    $("week").replaceChildren(...opts());
    $("weekStart").replaceChildren(...opts());
    $("weekStart").value="2026-01";
    $("week").value="2026-"+padWeek(last);
    $("group").addEventListener("change", () => {
      $("entity").value = "ALL";
      $("clues").value = "ALL";
      updateEntities();
    });
    for (const id of ["area", "view"])
      $(id).addEventListener("change", id === "area" ? rebuild : render);
    for (const id of ["weekStart", "week"])
      $(id).addEventListener("change", () => {
        const first = parsePeriod($("weekStart").value), lastWeek = parsePeriod($("week").value);
        if (first.date > lastWeek.date) {
          if (id === "weekStart") $("week").value = $("weekStart").value;
          else $("weekStart").value = $("week").value;
        }
        render();
      });
    $("cluesSearch").addEventListener("input", updateClues);
    $("entity").addEventListener("change", updateClues);
    $("clues").addEventListener("change", render);
    $("csv").addEventListener("click", download);
    $("barSort").addEventListener("change", render);
    $("territoryCut").addEventListener("change", render);
    $("resetFilters").addEventListener("click", () => {
      $("group").value = "general";
      $("area").value = "Consulta externa";
      rebuild();
      $("entity").value = "ALL";
      updateClues();
      $("clues").value = "ALL";
      $("cluesSearch").value = "";
      $("view").value = "weekly";
      $("territoryCut").value = "final";
      $("weekStart").value = "2026-01";
      $("week").value = "2026-"+padWeek(last);
      render();
    });
    rebuild();
    loadMexicoMap();
    if (window.setupReports) window.setupReports();
    $("updatedAt").textContent = dateText(data.metadata.fecha_corte);
    $("status").textContent =
      `Corte: ${dateText(data.metadata.fecha_corte)} · Histórico 2025: 01/01–31/12 · Procesado: ${dateText(data.metadata.fecha_proceso)} · El corte es el límite de fechas clínicas, no certifica la cobertura de cada fuente.
      ${data.metadata.semana_final_parcial ? "* La última semana incluye solo los días transcurridos hasta la fecha de corte." : ""}`;
  } catch (e) {
    $("status").textContent = "Error: " + e.message;
    console.error(e);
  }
}
document.addEventListener("DOMContentLoaded", init);

window.dashboardState = () => {
  const s=selected(),ctx=comparisonContext();
  const first=snapshots(s,ctx.first),last=snapshots(s,ctx.last);
  return {data,quality,group:$("group").value,selected:s,selectedClues:matchingClues(s.area),
    territory:($("territoryCut").value==="initial"?first:last).entities,
    territoryCaption:territoryCutCaption(ctx),
    comparisonText:comparisonText(s,ctx,first.total,last.total),
    start:periodLabel(ctx.start),cut:periodLabel(ctx.end),
    initialDate:ctx.start.date,cutDate:ctx.end.date,historyCutDate:ctx.last.historical?.date||"—",
    plotPeriod:"Inicial "+ctx.start.date+" · Final "+ctx.end.date,view:$("view").value};
};
function renderAudit() {
  if (!auditDetails || !details) return;
  const areaName = $("area").value,
    cohort = matchingClues(areaName),
    area = auditDetails.areas[areaName] || {};
  const relevant =
    areaName === "Consulta externa"
      ? [...INTEGRAL, "eds_moce"]
      : areaName === "Cirugías"
        ? ["sinba_proc", "sinba_proc_q", "eds_cir"]
        : areaName === "Urgencias" ? ["seul_urgencias", "pheds_urgencias"] : ["sinba_egr", "eds_hosp"];
  const tb = $("quality");
  if (!tb) return;
  tb.replaceChildren();
  for (const key of relevant) {
    const vals = {
      total: 0,
      clues_faltante: 0,
      fecha_invalida: 0,
      fuera_periodo: 0,
      excluidas_cruce: 0,
    };
    for (const c of cohort) {
      const x = area[c]?.[key];
      if (!x) continue;
      for (const k of Object.keys(vals)) vals[k] += x[k] || 0;
    }
    const tr = document.createElement("tr");
    for (const value of [
      names[key] || key,
      vals.total,
      vals.clues_faltante,
      vals.fecha_invalida,
      vals.fuera_periodo,
      vals.excluidas_cruce,
    ]) {
      const td = document.createElement("td");
      td.textContent = typeof value === "number" ? fmt(value) : value;
      tr.appendChild(td);
    }
    tb.appendChild(tr);
  }
  $("auditContext").textContent = `Registros atribuibles a ${
    cohort.length
  } CLUES del universo EDS seleccionadas del grupo ${
    $("group").value === "hraes" ? "HRAES" : "general"
  }; ${
    $("entity").selectedOptions[0]?.text || "todas las entidades"
  }. Las filas sin CLUES no pueden asignarse a una entidad y se documentan en el resumen global.`;
}

window.dashboardExportRows = s => plotRows(s,comparisonContext(),$("view").value);

// El mapa utiliza GeoJSON estatal; se conserva un estado informativo si la red no permite obtenerlo.
const MAP_NAMES = {
  Aguascalientes: "AG",
  "Baja California": "BC",
  "Baja California Sur": "BS",
  Campeche: "CC",
  Chiapas: "CS",
  Chihuahua: "CH",
  Coahuila: "CL",
  "Coahuila de Zaragoza": "CL",
  Colima: "CM",
  "Ciudad de México": "DF",
  "Distrito Federal": "DF",
  Durango: "DG",
  Guanajuato: "GT",
  Guerrero: "GR",
  Hidalgo: "HG",
  Jalisco: "JC",
  México: "MC",
  "Estado de México": "MC",
  Michoacán: "MN",
  "Michoacán de Ocampo": "MN",
  Morelos: "MS",
  Nayarit: "NT",
  "Nuevo León": "NL",
  Oaxaca: "OC",
  Puebla: "PL",
  Querétaro: "QT",
  "Quintana Roo": "QR",
  "San Luis Potosí": "SP",
  Sinaloa: "SL",
  Sonora: "SR",
  Tabasco: "TC",
  Tamaulipas: "TS",
  Tlaxcala: "TL",
  Veracruz: "VZ",
  "Veracruz de Ignacio de la Llave": "VZ",
  Yucatán: "YN",
  Zacatecas: "ZS",
};
function geoCode(n) {
  return (
    MAP_NAMES[n] ||
    Object.keys(ENTITY_NAMES).find((k) => ENTITY_NAMES[k] === n) ||
    null
  );
}
async function loadMexicoMap() {
  const sources = [
    "assets/mexico_estados.geojson",
    "https://raw.githubusercontent.com/angelnmara/geojson/master/mexicoHigh.json",
  ];
  for (const url of sources) {
    try {
      const r = await fetch(url);
      if (!r.ok) continue;
      const geo = await r.json();
      if (geo.type !== "FeatureCollection" || !Array.isArray(geo.features))
        continue;
      for (const f of geo.features) {
        const props = f.properties || {};
        const name =
          props.name ||
          props.NOMGEO ||
          props.nom_ent ||
          props.NOM_ENT ||
          props.estado ||
          props.NAME_1 ||
          props.state_name;
        f.properties.name = name || "Entidad sin identificar";
      }
      echarts.registerMap("mexico_eds", geo);
      mapReady = true;
      $("mapStatus").textContent =
        "Seleccione una entidad en el mapa para filtrar los resultados. El 100% indica igualdad de volúmenes, no adopción completa. Gris: sin relación calculable.";
      mapChart.on("click", (p) => {
        const c = geoCode(p.name);
        if (c) {
          $("entity").value = c;
          updateClues();
        }
      });
      render();
      return;
    } catch (e) {
      console.warn("No se pudo cargar geometría", url, e);
    }
  }
  $("mapStatus").textContent =
    "Mapa no disponible: coloque el GeoJSON de las 32 entidades en assets/mexico_estados.geojson (ver README). El gráfico de barras continúa funcionando.";
}
function renderTerritory(s,ctx,initial,final) {
  if(!barChart)return;
  const first=initial.entities,last=final.entities;
  const byInitial=Object.fromEntries(first.map(v=>[v.code,v]));
  const byFinal=Object.fromEntries(last.map(v=>[v.code,v]));
  const values=($("territoryCut").value==="initial"?first:last).slice(),sort=$("barSort").value;
  values.sort((a, b) =>
    sort === "alpha"
      ? a.name.localeCompare(b.name, "es")
      : sort === "desc"
        ? (b.p25 ?? -1) - (a.p25 ?? -1)
        : (a.p25 ?? Infinity) - (b.p25 ?? Infinity),
  );
  const tooltip = (o) => {
    const porcentaje = (v) =>
      v === null || v === undefined ? "No calculable" : `${v.toFixed(1)}%`;

    const first = byInitial[o.code], last = byFinal[o.code];
    const compareVolume = key => {
      if(ctx.mode==="cross"){
        if(key==="s25")return countText(last.s25)+" (referencia inicial)";
        if(last[key]==null)return "No disponible";
        return countText(last[key])+(last.s25==null?"":" (dif. vs 2025: "+deltaText(last[key]-last.s25)+")");
      }
      const isAvailable=key==="s25"||ctx.mode!=="history";
      return countText(first[key],isAvailable)+" → "+countText(last[key],isAvailable)+
        (first[key]!=null&&last[key]!=null?" (Δ "+deltaText(last[key]-first[key])+")":"");
    };
    return `
      <div style="max-width:370px;line-height:1.5;white-space:normal;">
        <strong style="font-size:14px;">${o.name}</strong>
  
        <div style="margin-top:8px;font-weight:600;">
          Cobertura de establecimientos
        </div>
  
        <div>CLUES del universo EDS: <b>${fmt(o.clues)}</b></div>
        <div style="font-size:11px;color:#66736d;">
          CLUES EDS incluidas, con o sin histórico ${refName(s)}.
        </div>
  
        <div>CLUES con EDS: <b>${countText(o.withEds,o.withEds!=null)}</b></div>
        <div>Sin histórico 2025: <b>${fmt(o.withoutHistory25)}</b></div>
        <div>Sin histórico 2026: <b>${fmt(o.withoutHistory26)}</b></div>
        <div style="font-size:11px;color:#66736d;">
          Unidades con registros EDS en el periodo evaluado.
        </div>
  
        <hr style="border:0;border-top:1px solid #e5e9e6;">
  
        <div style="font-weight:600;">Acumulado ${periodLabel(ctx.start)} → ${periodLabel(ctx.end)}</div>
        <div>${refName(s)} 2025: <b>${compareVolume("s25")}</b></div>
        <div>${refName(s)} 2026: <b>${compareVolume("s26")}</b></div>
        <div>${edsName(s)} 2026: <b>${compareVolume("eds")}</b></div>
  
        <hr style="border:0;border-top:1px solid #e5e9e6;">
  
        <div style="font-weight:600;">Relación de volúmenes</div>
        <div>${edsName(s)} / ${refName(s)} 2025: <b>${porcentaje(first.p25)} → ${porcentaje(last.p25)}</b></div>
        <div>${edsName(s)} / ${refName(s)} 2026: <b>${porcentaje(first.p26)} → ${porcentaje(last.p26)}</b></div>
  
        <div style="margin-top:8px;font-size:11px;color:#66736d;">
          Los porcentajes se calculan únicamente con CLUES que tienen referencia ${refName(s)} del año correspondiente; no miden adopción EDS.
          El color y las barras representan el corte territorial mostrado; las flechas comparan ambos cortes.
        </div>
      </div>
    `;
  };
  // Una sola escala absoluta: SINBA 2025 como referencia, ${edsName(s)} 2026 desde cero,
  // y SINBA 2026 como marca horizontal. Nunca apilar volúmenes entre años.
  const maxValue = Math.max(1, ...last.flatMap((v) => [v.s25, v.s26, v.eds]));
  const columnWidth = 76,
    step = 112;
  const plot = $("entityBars");
  plot.style.width =
    Math.max(plot.parentElement.clientWidth - 12, values.length * step + 100) +
    "px";
  plot.style.height = "440px";
  barChart.resize();
  const barData = values.map((v) => ({
    value: v.s25,
    itemStyle: { color: "#f1c7d7", borderRadius: [5, 5, 0, 0] },
  }));
  const edsData = values.map((v) => ({
    value: v.eds,
    itemStyle: { color: "#9bd1bd", borderRadius: [4, 4, 0, 0] },
  }));
  const markData = values.flatMap((v, i) => v.s26 != null ? [[i, v.s26]] : []);
  const legendNames = [`${refName(s)} 2025`, `${edsName(s)} 2026`, `${refName(s)} 2026`];
  barChart.setOption(
    {
      animation: true,
      animationDuration: 1000,
      animationEasing: "cubicOut",
      legend: {
        show: true,
        top: 2,
        left: "center",
        type: "scroll",
        selectedMode: true,
        data: [
          { name: `${refName(s)} 2025`, icon: "roundRect" },
          { name: `${edsName(s)} 2026`, icon: "roundRect" },
          { name: `${refName(s)} 2026`, icon: "path://M0,4 L28,4 L28,7 L0,7 Z" },
        ],
        textStyle: { color: "#235B4E", fontSize: 11 },
        itemWidth: 19,
        itemHeight: 11,
        itemGap: 12,
      },
      tooltip: {
        trigger: "axis",
        axisPointer: { type: "shadow" },
        formatter: (params) => {
          const i = params.find(p=>p.seriesType==="bar")?.dataIndex ?? params.find(p=>p.seriesType==="custom")?.value?.[0];
          return i === undefined ? "" : tooltip(values[i]);
        },
      },
      grid: { left: 67, right: 22, top: 68, bottom: 92 },
      xAxis: {
        type: "category",
        data: values.map((v) => v.name),
        axisLabel: {
          interval: 0,
          rotate: values.length > 5 ? 38 : 0,
          fontSize: 10,
          color: "#235B4E",
          width: 95,
          overflow: "truncate",
        },
        axisTick: { alignWithLabel: true },
      },
      yAxis: {
        type: "value",
        min: 0,
        max: Math.ceil(maxValue * 1.12),
        name: "Registros",
        axisLabel: {
          formatter: (v) =>
            v >= 1000000
              ? (v / 1000000).toFixed(1) + "M"
              : v >= 1000
                ? Math.round(v / 1000) + " mil"
                : v,
        },
        splitLine: { lineStyle: { color: "#e6ece8" } },
      },
      series: [
        {
          name: `${refName(s)} 2025`,
          type: "bar",
          data: barData,
          itemStyle: { color: "#f1c7d7" },
          barWidth: columnWidth,
          barGap: "-100%",
          z: 1,
        },
        {
          name: `${edsName(s)} 2026`,
          type: "bar",
          data: edsData,
          itemStyle: { color: "#9bd1bd" },
          barWidth: columnWidth,
          barGap: "-100%",
          z: 3,
          label: {
            show: values.length <= 8,
            position: "insideTop",
            color: "#10312B",
            fontSize: 10,
            formatter: (p) =>
              values[p.dataIndex].p25 === null
                ? ""
                : values[p.dataIndex].p25.toFixed(1) + "%",
          },
        },
        {
          name: `${refName(s)} 2026`,
          type: "custom",
          data: markData,
          itemStyle: { color: "#A57F2C" },
          z: 6,
          tooltip: { show: false },
          renderItem: (params, api) => {
            const index = api.value(0),
              val = api.value(1);
            const point = api.coord([index, val]);
            const half = columnWidth / 2 + 5;
            return {
              type: "line",
              shape: {
                x1: point[0] - half,
                y1: point[1],
                x2: point[0] + half,
                y2: point[1],
              },
              style: { stroke: "#A57F2C", lineWidth: 3 },
            };
          },
        },
      ],
    },
    true,
  );
  if (mapReady) {
    const byCode = Object.fromEntries(values.map((v) => [v.code, v]));
    const geo = echarts.getMap("mexico_eds").geoJson;
    const entries = geo.features.map((f) => {
      const n = f.properties.name,
        o = byCode[geoCode(n)];
      return {
        name: n,
        value: o?.p25 ?? null,
        itemStyle: !o || o.p25 === null ? { areaColor: "#e3e6e3" } : undefined,
      };
    });
    mapChart.setOption(
      {
        animation: true,
        tooltip: {
          trigger: "item",
          formatter: (p) => {
            const o = byCode[geoCode(p.name)];
            return o
              ? tooltip(o)
              : `${p.name}<br>Sin referencia histórica en la selección`;
          },
        },
        visualMap: {
          type: "piecewise",
          left: "center",
          bottom: 5,
          orient: "horizontal",
          textStyle: { fontSize: 9 },
          pieces: [
            { min: 75, color: "#75ae95", label: "75–100%+" },
            { min: 50, max: 74.999999, color: "#b2d9ba", label: "50–75%" },
            { min: 25, max: 49.999999, color: "#e6d194", label: "25–50%" },
            { min: 0, max: 24.999999, color: "#e9a2a9", label: "0–25%" },
          ],
          outOfRange: { color: "#e3e6e3" },
        },
        series: [
          {
            type: "map",
            map: "mexico_eds",
            aspectScale: 1,
            roam: false,
            selectedMode: false,
            layoutCenter: ["50%", "50%"],
            layoutSize: "175%",
            // Evitar desplazamientos adicionales
            left: "center",
            top: "middle",
            emphasis: { label: { show: true } },
            label: { show: false },
            data: entries,
          },
        ],
      },
      true,
    );
  }
}

