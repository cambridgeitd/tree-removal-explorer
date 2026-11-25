const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const M=require('../model.js');
const D=JSON.parse(fs.readFileSync(path.join(__dirname,'../data/trees.json'),'utf8'));
const G=JSON.parse(fs.readFileSync(path.join(__dirname,'../data/geography.json'),'utf8'));
const all=M.filter(D.permits,{records:'all'});
assert.deepEqual(M.summarize(all),{permits:2235,trees:1861,unknown:1194,mapped:2232});
assert.equal(D.permits.reduce((s,p)=>s+p.trees.filter(t=>t.itemized).length,0),990);
// Independently known Cartesian join: 26 removed rows x 66 replacement rows.
const large=D.permits.find(p=>p.id==='1164508');
assert.ok(large);assert.equal(large.trees.filter(t=>t.itemized).length,26);
assert.equal(large.replacement_items.length,66);
for(const [key,fc] of Object.entries(G)){
  const areas=M.aggregate(all,fc.features,key,'permits','total');
  const values=[...areas.values()];
  assert.equal(values.reduce((s,a)=>s+a.permits,0),2232,key);
  assert.equal(values.reduce((s,a)=>s+a.trees,0),all.filter(p=>p.areas[key]).reduce((s,p)=>s+p.selectedTrees,0),key);
  assert.equal(values.reduce((s,a)=>s+a.unknown,0),all.filter(p=>p.areas[key]&&p.selectedUnknown).length,key);
  for(const a of values){
    const selected=M.filter(D.permits,{records:'all',area:{geography:key,id:a.feature.properties.id}});
    assert.equal(selected.length,a.permits);
  }
  const density=M.aggregate(all,fc.features,key,'trees','density');
  for(const a of density.values())assert.equal(a.value,a.feature.properties.acres>0?a.trees/a.feature.properties.acres*100:null);
}
assert.equal(M.filter(D.permits,{records:'all',year:'2026'}).length,209);
assert.equal(M.filter(D.permits,{records:'all',year:'2026'},{ignoreYear:true}).length,2235);
assert.equal(M.filter(D.permits,{search:'zzzxq_nomatch'}).length,0);
const norway=M.filter(D.permits,{species:'Norway Maple',dbh:'24'});
assert.ok(norway.length);
assert.ok(norway.every(p=>p.matches.every(t=>t.species==='Norway Maple'&&t.dbh>=24)));
assert.equal(M.summarize(norway).unknown,0);
assert.equal(M.filter(D.permits,{records:'all',start:'2025-01-01',end:'2025-12-31'}).length,287);
assert.equal(M.csv(norway).split('\r\n').length,norway.reduce((s,p)=>s+p.matches.length,0)+1);
const unknown=all.find(p=>p.selectedUnknown);
assert.ok(M.csv([unknown]).includes('"false","false"'));
assert.ok(M.csv(all).includes('"-71.'));
assert.ok(!M.csv(all).includes('"\'-71.'));
assert.equal(M.summarize([]).permits,0);
console.log('PASS: source totals, join deduplication, all four geographic reconciliations, area drill-downs, density, year/date/species/diameter filters, empty state, and CSV scope.');

// Tree-first regressions: exact unique source identity, one entry per point/card,
// species searches must not bring along unrelated trees on the same permit.
const individual=M.filter(D.permits,{});
assert.deepEqual(M.summarize(individual),{permits:782,trees:990,unknown:0,mapped:782});
const trees=M.entries(individual);
assert.equal(trees.length,990);
assert.equal(new Set(trees.map(t=>t.key)).size,990);
assert.ok(trees.every(t=>t.tree.itemized&&t.tree.count===1));
const brattle=M.entries(M.filter(D.permits,{search:'165 Brattle St'}));
assert.equal(brattle.filter(t=>t.id==='1164508').length,26);
const searchMaple=M.entries(M.filter([large],{search:'Amur Maple'}));
assert.ok(searchMaple.length>0);
assert.ok(searchMaple.every(t=>t.tree.species==='Amur Maple'));
for(const [key,fc] of Object.entries(G)){
 const totals=[...M.aggregate(individual,fc.features,key,'trees','total').values()];
 assert.equal(totals.reduce((s,a)=>s+a.trees,0),990);
}
assert.equal(M.csv(individual).split('\r\n').length,991);
assert.equal(M.filter(D.permits,{year:'2020'}).length,0);
assert.ok(M.filter(D.permits,{year:'2020',records:'all'}).length>0);
assert.equal(M.entries(all).filter(e=>!e.tree.itemized).reduce((s,e)=>s+(e.tree.count??0),0),871);
console.log('PASS: default 990 tree cards/points, 782 associated permits, 26 (not 1716) Brattle tree entries, tree-specific search, tree totals in all four geographies, 990-row export, explicit grouped-record coverage.');

// Source permit fields are independent answers, including explicit missingness.
for(const [key,counts] of Object.entries({specialCircumstances:{Yes:1090,No:368,'Not recorded':777},replacementTree:{Yes:1,No:1458,'Not recorded':776}})){
  for(const [value,count] of Object.entries(counts))assert.equal(M.filter(D.permits,{records:'all',[key]:value}).length,count,`${key}: ${value}`);
}
assert.equal(M.filter(D.permits,{records:'all',reason:'Tree can no longer be maintained.'}).length,287);
assert.equal(M.filter(D.permits,{records:'all',reason:'Not recorded'}).length,1679);
const range=M.periodRange(30,new Date('2026-11-03T16:00:00Z'));
assert.deepEqual(range,{start:'2026-10-05',end:'2026-11-03'});
assert.deepEqual(M.periodRange(30,new Date('2024-03-01T02:00:00Z')),{start:'2024-01-31',end:'2024-02-29'});
const fixture=['2026-10-04','2026-10-05','2026-11-03','2026-11-04'].map((date,i)=>({...large,id:String(i),date,specialCircumstances:'Yes',replacementTree:i===1?'':'No',reason:'Other',description:'Oak near HOUSE'}));
assert.deepEqual(M.filter(fixture,{...range,specialCircumstances:'Yes',reason:'Other',description:' house '}).map(p=>p.id),['1','2']);
assert.deepEqual(M.filter(fixture,{...range,replacementTree:'Not recorded'}).map(p=>p.id),['1']);
assert.deepEqual(M.filter(fixture,{...range,replacementTree:'No'}).map(p=>p.id),['2']);
assert.equal(M.filter(fixture,{...range,specialCircumstances:'No'}).length,0);
assert.ok(M.csv(M.filter(fixture,range)).includes('"special_circumstances","reason_for_removal","replacement_tree","reason_description"'));
console.log('PASS: source-field counts, blank vs No, combined permit filters, inclusive last-30-day range, Cambridge timezone/leap day, and exported filter fields.');
