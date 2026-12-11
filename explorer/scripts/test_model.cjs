const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const M=require('../model.js');
const D=JSON.parse(fs.readFileSync(path.join(__dirname,'../data/trees.json'),'utf8'));
const G=JSON.parse(fs.readFileSync(path.join(__dirname,'../data/geography.json'),'utf8'));
const all=M.filter(D.permits,{records:'all'});
const isBaseline=D.snapshot==='2026-11-25';
assert.match(D.snapshot,/^\d{4}-\d{2}-\d{2}$/);
assert.equal(D.summary.conflicting_removed_rows,0);
const allSummary=M.summarize(all);
if(isBaseline){
  assert.deepEqual(allSummary,{permits:2254,trees:2553,unknown:780,mapped:2251});
  assert.equal(D.permits.reduce((s,p)=>s+p.trees.filter(t=>t.itemized).length,0),2543);
}else{
  assert.ok(allSummary.permits>=2254);
  assert.ok(allSummary.trees>=2553);
  assert.equal(allSummary.unknown,D.summary.unknown_count_permits);
  assert.equal(allSummary.mapped,allSummary.permits-D.summary.unmapped_permits);
  assert.equal(D.permits.reduce((s,p)=>s+p.trees.filter(t=>t.itemized).length,0),D.summary.itemized_trees);
}
// Removals-only snapshot: 26 removed trees at 165 Brattle St without replacement-row fanout.
const large=D.permits.find(p=>p.id==='1164508');
assert.ok(large);assert.equal(large.trees.filter(t=>t.itemized).length,26);
assert.equal(large.replacements,66);
assert.equal(large.replacement_items.length,0);
for(const [key,fc] of Object.entries(G)){
  const areas=M.aggregate(all,fc.features,key,'permits','total');
  const values=[...areas.values()];
  assert.equal(values.reduce((s,a)=>s+a.permits,0),allSummary.mapped,key);
  assert.equal(values.reduce((s,a)=>s+a.trees,0),all.filter(p=>p.areas[key]).reduce((s,p)=>s+p.selectedTrees,0),key);
  assert.equal(values.reduce((s,a)=>s+a.unknown,0),all.filter(p=>p.areas[key]&&p.selectedUnknown).length,key);
  for(const a of values){
    const selected=M.filter(D.permits,{records:'all',area:{geography:key,id:a.feature.properties.id}});
    assert.equal(selected.length,a.permits);
  }
  const density=M.aggregate(all,fc.features,key,'trees','density');
  for(const a of density.values())assert.equal(a.value,a.feature.properties.acres>0?a.trees/a.feature.properties.acres*100:null);
}
if(isBaseline)assert.equal(M.filter(D.permits,{records:'all',year:'2026'}).length,228);
else assert.ok(M.filter(D.permits,{records:'all',year:'2026'}).length>=228);
assert.equal(M.filter(D.permits,{records:'all',year:'2026'},{ignoreYear:true}).length,allSummary.permits);
assert.equal(M.filter(D.permits,{search:'zzzxq_nomatch'}).length,0);
const norway=M.filter(D.permits,{species:'Norway Maple',dbh:'24'});
assert.ok(norway.length);
assert.ok(norway.every(p=>p.matches.every(t=>t.species==='Norway Maple'&&t.dbh>=24)));
assert.equal(M.summarize(norway).unknown,0);
if(isBaseline)assert.equal(M.filter(D.permits,{records:'all',start:'2025-01-01',end:'2025-12-31'}).length,287);
else assert.ok(M.filter(D.permits,{records:'all',start:'2025-01-01',end:'2025-12-31'}).length>=280);
assert.equal(M.csv(norway).split('\r\n').length,norway.reduce((s,p)=>s+p.matches.length,0)+1);
const unknown=all.find(p=>p.selectedUnknown);
assert.ok(M.csv([unknown]).includes('"false","false"'));
assert.ok(M.csv(all).includes('"-71.'));
assert.ok(!M.csv(all).includes('"\'-71.'));
assert.equal(M.summarize([]).permits,0);
// HTML markup and non-breaking spaces are stripped cleanly from locations and descriptions.
assert.equal(D.permits.flatMap(p=>p.trees).filter(t=>/<[a-zA-Z/]|&[a-zA-Z#0-9]+;|\u00a0/.test(t.location||'')).length,0);
assert.equal(D.permits.filter(p=>/<[a-zA-Z/]|&[a-zA-Z#0-9]+;|\u00a0/.test(p.description||'')).length,0);
console.log('PASS: source totals, removals-only snapshot, HTML stripping, all four geographic reconciliations, area drill-downs, density, year/date/species/diameter filters, empty state, and CSV scope.');

// Tree-first regressions: exact unique OpenGov entryID identity, one entry per point/card,
// species searches must not bring along unrelated trees on the same permit.
const individual=M.filter(D.permits,{});
const indSummary=M.summarize(individual);
if(isBaseline)assert.deepEqual(indSummary,{permits:1474,trees:2543,unknown:0,mapped:1474});
else{
  assert.ok(indSummary.permits>=1474);
  assert.equal(indSummary.trees,D.summary.itemized_trees);
  assert.equal(indSummary.unknown,0);
}
const trees=M.entries(individual);
assert.equal(trees.length,D.summary.itemized_trees);
assert.equal(new Set(trees.map(t=>t.key)).size,D.summary.itemized_trees);
assert.ok(trees.every(t=>t.tree.itemized&&t.tree.count===1));
const brattle=M.entries(M.filter(D.permits,{search:'165 Brattle St'}));
assert.equal(brattle.filter(t=>t.id==='1164508').length,26);
const searchMaple=M.entries(M.filter([large],{search:'Amur Maple'}));
assert.ok(searchMaple.length>0);
assert.ok(searchMaple.every(t=>t.tree.species==='Amur Maple'));
for(const [key,fc] of Object.entries(G)){
 const totals=[...M.aggregate(individual,fc.features,key,'trees','total').values()];
 assert.equal(totals.reduce((s,a)=>s+a.trees,0),individual.filter(p=>p.areas[key]).reduce((s,p)=>s+p.selectedTrees,0));
}
assert.equal(M.csv(individual).split('\r\n').length,D.summary.itemized_trees+1);
assert.equal(M.filter(D.permits,{year:'2020'}).length,0);
if(isBaseline){
  assert.equal(M.filter(D.permits,{year:'2020',records:'all'}).length,305);
  assert.deepEqual(M.summarize(M.filter(D.permits,{year:'2021'})),{permits:146,trees:257,unknown:0,mapped:146});
  assert.deepEqual(M.summarize(M.filter(D.permits,{year:'2023'})),{permits:264,trees:400,unknown:0,mapped:264});
  assert.equal(M.entries(all).filter(e=>!e.tree.itemized).reduce((s,e)=>s+(e.tree.count??0),0),10);
}else{
  assert.ok(M.filter(D.permits,{year:'2020',records:'all'}).length>=300);
  assert.ok(M.summarize(M.filter(D.permits,{year:'2021'})).trees>=250);
  assert.ok(M.summarize(M.filter(D.permits,{year:'2023'})).trees>=390);
  assert.ok(M.entries(all).filter(e=>!e.tree.itemized).reduce((s,e)=>s+(e.tree.count??0),0)>=0);
}
console.log('PASS: tree cards/points, associated permits, 2021-2026 coverage, 26 Brattle tree entries, tree-specific search, tree totals in all four geographies, CSV export, explicit grouped-record coverage.');

// Source permit fields are independent answers, including explicit missingness.
if(isBaseline){
  for(const [key,counts] of Object.entries({specialCircumstances:{Yes:1106,No:370,'Not recorded':778},replacementTree:{Yes:2,No:1476,'Not recorded':776}})){
    for(const [value,count] of Object.entries(counts))assert.equal(M.filter(D.permits,{records:'all',[key]:value}).length,count,`${key}: ${value}`);
  }
  assert.equal(M.filter(D.permits,{records:'all',reason:'Tree can no longer be maintained.'}).length,301);
  assert.equal(M.filter(D.permits,{records:'all',reason:'Not recorded'}).length,1679);
}else{
  for(const key of ['specialCircumstances','replacementTree']){
    const sum=['Yes','No','Not recorded'].reduce((s,v)=>s+M.filter(D.permits,{records:'all',[key]:v}).length,0);
    assert.equal(sum,allSummary.permits,key);
  }
}
const range=M.periodRange(30,new Date('2026-11-03T16:00:00Z'));
assert.deepEqual(range,{start:'2026-10-05',end:'2026-11-03'});
assert.deepEqual(M.periodRange(30,new Date('2024-03-01T02:00:00Z')),{start:'2024-01-31',end:'2024-02-29'});
const fixture=['2026-10-04','2026-10-05','2026-11-03','2026-11-04'].map((date,i)=>({...large,id:String(i),date,specialCircumstances:'Yes',replacementTree:i===1?'':'No',reason:'Other',description:'Oak near HOUSE'}));
assert.deepEqual(M.filter(fixture,{...range,specialCircumstances:'Yes',reason:'Other',description:' house '}).map(p=>p.id),['1','2']);
assert.deepEqual(M.filter(fixture,{...range,replacementTree:'Not recorded'}).map(p=>p.id),['1']);
assert.deepEqual(M.filter(fixture,{...range,replacementTree:'No'}).map(p=>p.id),['2']);
assert.equal(M.filter(fixture,{...range,specialCircumstances:'No'}).length,0);
assert.ok(M.csv(M.filter(fixture,range)).includes('"special_circumstances","reason_for_removal","replacement_tree","reason_description","applicant_name","removal_company_name","planting_company_name"'));
assert.ok(M.csv(M.filter(fixture,range)).includes('"tree_row","species","species_raw","dbh_inches"'));
// Applicant and contractor fields present in trees.json and CSV export.
assert.ok(D.permits.every(p=>typeof p.applicant==='string'&&typeof p.removalCompany==='string'&&typeof p.plantingCompany==='string'));
if(isBaseline){
  assert.equal(D.permits.filter(p=>p.applicant).length,2245);
  assert.equal(D.permits.filter(p=>p.removalCompany).length,2254);
  assert.equal(D.permits.filter(p=>p.plantingCompany).length,191);
}else{
  assert.ok(D.permits.filter(p=>p.applicant).length>=2245);
  assert.ok(D.permits.filter(p=>p.removalCompany).length>=2254);
  assert.ok(D.permits.filter(p=>p.plantingCompany).length>=191);
}
const withPlanting=M.filter(D.permits,{records:'all',search:'1235874'});
assert.equal(withPlanting.length,1);
assert.ok(M.csv(withPlanting).includes('"Trumbull Barrett","Barrett Tree Service East","JR Landscaping"'));
// Transparent species normalization regressions: canonical list, raw preservation, no tag/case noise.
if(isBaseline){
  assert.equal(D.summary.distinct_species,160);
  assert.equal(D.summary.distinct_species_raw,391);
  assert.equal(D.summary.normalized_species_rows,879);
  assert.deepEqual(D.summary.unmapped_species,[]);
}
const itemizedTrees=D.permits.flatMap(p=>p.trees.filter(t=>t.itemized));
assert.ok(itemizedTrees.every(t=>typeof t.species_raw==='string'&&typeof t.species==='string'&&t.species.length>0));
if(isBaseline)assert.ok(itemizedTrees.every(t=>t.species_raw.length>0));
const distinctSpecies=[...new Set(itemizedTrees.map(t=>t.species))];
assert.equal(distinctSpecies.length,D.summary.distinct_species);
assert.equal(new Set(distinctSpecies.map(s=>s.toLowerCase())).size,distinctSpecies.length);
assert.ok(distinctSpecies.every(s=>!/^\d+\s*-|\d+\/\d+$|\(at\s+|^Tree\s+[A-Z],/i.test(s)));
for(const typo of ['Japanese Mape','Gingko','Alegheny Serviceberry','Unkown','Tree Of Heaven','Mulberry Sp'])assert.ok(!distinctSpecies.includes(typo),typo);
for(const [raw,expected] of [['1598 - Cornus florida - Flowering Dogwood','Flowering Dogwood'],['Japanese Mape','Japanese Maple'],['Adh','Ash (unspecified)'],['Bradford Pear','Callery Pear'],['Zelkova','Zelkova (unspecified)'],['Catalpa','Catalpa (unspecified)'],['Hackberry','Hackberry (unspecified)'],['Ash-Green Fraxinus pennsylvanica 1071/346','Green Ash']]){
  const match=itemizedTrees.find(t=>t.species_raw===raw);
  assert.ok(match,`missing raw species ${raw}`);
  assert.equal(match.species,expected,raw);
}
const bradfordSearch=M.entries(M.filter(D.permits,{search:'Bradford Pear'}));
if(isBaseline)assert.equal(bradfordSearch.length,2);
else assert.ok(bradfordSearch.length>=2);
assert.ok(bradfordSearch.every(e=>e.tree.species==='Callery Pear'&&e.tree.species_raw==='Bradford Pear'));
assert.ok(M.csv(M.filter(D.permits,{search:'Bradford Pear'})).includes('"Callery Pear","Bradford Pear"'));
// Mitigation rename and scientific-name backfill/search parity regressions.
if(isBaseline){
  assert.equal(M.filter(D.permits,{records:'all',category:'Mitigation'}).length,321);
  assert.equal(M.entries(M.filter(D.permits,{search:'Tree of Heaven'})).length,69);
  assert.equal(M.entries(M.filter(D.permits,{search:'Ailanthus altissima'})).length,69);
  assert.equal(M.entries(M.filter(D.permits,{search:'Ailanthus'})).length,69);
}else{
  const tohCount=M.entries(M.filter(D.permits,{search:'Tree of Heaven'})).length;
  assert.ok(tohCount>=69);
  assert.equal(M.entries(M.filter(D.permits,{search:'Ailanthus altissima'})).length,tohCount);
  assert.equal(M.entries(M.filter(D.permits,{search:'Ailanthus'})).length,tohCount);
}
assert.equal(M.filter(D.permits,{records:'all',category:'Standard mitigation'}).length,0);
assert.ok(itemizedTrees.filter(t=>t.species==='Yoshino Cherry').every(t=>t.scientific==='Prunus x yedoensis'));
assert.ok(itemizedTrees.filter(t=>t.species==='London Planetree').every(t=>t.scientific==='Platanus acerifolia'));
assert.ok(itemizedTrees.filter(t=>t.species==='Arborvitae').every(t=>t.scientific==='Thuja spp.'));
assert.ok(itemizedTrees.filter(t=>t.species==='Zelkova (unspecified)').every(t=>t.scientific==='Zelkova spp.'));
assert.ok(itemizedTrees.filter(t=>t.species==='Cedar (unspecified)'||t.species==='Locust (unspecified)').every(t=>t.scientific===''));
assert.ok(itemizedTrees.every(t=>!(t.scientific||'').includes('\ufffd')));
// GA4 tag regression: approved stream loads once and strips query/fragment from location and referrer.
const vm=require('node:vm');
const indexHtml=fs.readFileSync(path.join(__dirname,'../index.html'),'utf8');
assert.equal((indexHtml.match(/googletagmanager\.com\/gtag\/js/g)||[]).length,1);
assert.match(indexHtml,/<script async src="https:\/\/www\.googletagmanager\.com\/gtag\/js\?id=G-81F2NCLW2S"><\/script>/);
const gaSnippet=indexHtml.match(/<script>\s*([\s\S]*?)<\/script>/)[1];
for(const url of ['https://cambridgeitd.github.io/tree-removal-explorer/?q=private#frag','https://tree-removal-explorer.data.cambridgema.gov/?q=private#frag']){
  const ctx={location:new URL(url),document:{referrer:'https://example.org/page?secret=1#hash'}};
  ctx.window=ctx;
  vm.createContext(ctx);
  vm.runInContext(gaSnippet,ctx);
  const queued=JSON.parse(JSON.stringify(ctx.dataLayer.map(entry=>Array.from(entry))));
  assert.equal(queued.length,2);
  assert.equal(queued[0][0],'js');
  assert.deepEqual(queued[1],['config','G-81F2NCLW2S',{page_location:new URL(url).origin+new URL(url).pathname,page_referrer:'https://example.org/page'}]);
}
console.log('PASS: source-field counts, blank vs No, combined permit filters, inclusive last-30-day range, Cambridge timezone/leap day, transparent species normalization, Mitigation label, scientific-name parity, exported filter fields, and GA4 tag.');
