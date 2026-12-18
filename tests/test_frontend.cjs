// Regresión de fechas y conciliación mensual; sin CDN ni datos reales.
// Ejecutar con Node: node tests/test_frontend.cjs
const vm = require("node:vm"), fs = require("node:fs"), path = require("node:path"), assert = require("node:assert/strict");
const nodes = {
  group:{value:"general"}, entity:{value:"SR"}, clues:{value:"ALL"},
  weekStart:{value:"1"}, week:{value:"51"}, view:{value:"weekly"}
};
const context = vm.createContext({console, window:{}, document:{getElementById:id=>nodes[id],addEventListener(){}}, nodes, assert});
vm.runInContext(fs.readFileSync(path.join(__dirname,"../js/app.js"),"utf8"),context);
vm.runInContext(`
  data={metadata:{ultima_semana_iso:51, fecha_corte:"2026-12-17",fecha_corte_2025:"2025-12-18",semana_final_parcial:true}};
  details={areas:{"Consulta externa":{"SR001":{},"SR002":{},"MC001":{}}}};
  monthlyDetails={areas:{"Consulta externa":{
    SR001:{sinba_ce:{"2025-01-01":4,"2025-12-50":10,"2025-12-51":3,"2026-12-50":1,"2026-12-51":5},eds_moce:{"2026-01-01":2,"2026-12-50":3080,"2026-12-51":386}},
    SR002:{eds_moce:{"2026-12-51":1}},
    MC001:{eds_moce:{"2026-12-51":99}}
  }}};
  const s={id:"integral_triple",area:"Consulta externa",sinba_year:2025,sinba_sources:["sinba_ce"],eds_source:"eds_moce"};
  assert.equal(weekEnd(50),"2026-12-13");
  assert.equal(weekEnd(51),"2026-12-17");
  assert.equal(weekEnd(51,2025),"2025-12-18");
  assert.equal(weekStartDate(1),"2026-01-01");
  assert.equal(weekStartDate(51),"2026-12-14");
  assert.equal(weekLabel(51),"S51*");
  assert.equal(monthlyRows(s,50,50).reduce((v,r)=>v+r.eds,0),3080);
  assert.equal(monthlyRows(s,51,51).reduce((v,r)=>v+r.eds,0),387);
  assert.equal(monthlyRows(s,51,50).reduce((v,r)=>v+r.eds,0),3467);
  assert.equal(monthlyRows(s,51,1).reduce((v,r)=>v+r.eds,0),3469);
  nodes.clues.value="SR001";
  assert.equal(monthlyRows(s,51,50).reduce((v,r)=>v+r.eds,0),3466);
  assert.equal(monthlyRows(s,51,50).reduce((v,r)=>v+r.sinba,0),13);
  nodes.view.value="monthly"; nodes.weekStart.value="51";
  assert.equal(window.dashboardExportRows(s,51).reduce((v,r)=>v+r.eds,0),386);
`,context);
console.log("OK: calendario ISO, semana parcial, rango mensual, filtros entidad/CLUES y datos de exportación.");
