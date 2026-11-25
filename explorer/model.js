(function(root) {
  'use strict';
  const fieldValue=(p,key)=>String(p[key]??'').trim()||'Not recorded';
  function periodRange(days, now=new Date()) {
    const parts=new Intl.DateTimeFormat('en-CA',{timeZone:'America/New_York',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(now);
    const value=type=>parts.find(p=>p.type===type).value;
    const end=`${value('year')}-${value('month')}-${value('day')}`;
    const start=new Date(end+'T12:00:00Z');start.setUTCDate(start.getUTCDate()-Number(days)+1);
    return {start:start.toISOString().slice(0,10),end};
  }
  function filter(permits, state, {ignoreYear = false, ignoreArea = false} = {}) {
    const query = (state.search || '').trim().toLocaleLowerCase();
    return permits.flatMap(p => {
      if ((!ignoreYear && state.year && !p.date.startsWith(state.year)) ||
          (state.neighborhood && p.neighborhood !== state.neighborhood) ||
          (state.category && p.category !== state.category) ||
          (state.status && p.status !== state.status) ||
          (state.specialCircumstances && fieldValue(p,'specialCircumstances') !== state.specialCircumstances) ||
          (state.reason && fieldValue(p,'reason') !== state.reason) ||
          (state.replacementTree && fieldValue(p,'replacementTree') !== state.replacementTree) ||
          (state.description && !String(p.description||'').toLocaleLowerCase().includes(state.description.trim().toLocaleLowerCase())) ||
          (state.start && p.date < state.start) || (state.end && p.date > state.end) ||
          (!ignoreArea && state.area && p.areas[state.area.geography] !== state.area.id)) return [];
      const matches = p.trees.filter(t => (state.records === 'all' || t.itemized) &&
          (!state.species || t.species === state.species) &&
          (!state.dbh || (t.dbh !== null && t.dbh >= Number(state.dbh))) &&
          (!query || [p.address, p.id, p.category, p.reason, t.species, t.species_raw, t.scientific, t.location].join(' ').toLocaleLowerCase().includes(query)));
      if (!matches.length) return [];
      return [{...p, matches, selectedTrees: matches.reduce((s,t)=>s+(t.count ?? 0),0),
        selectedUnknown: matches.some(t=>t.count === null)}];
    });
  }
  // Stable identity is the permit plus source removal-row ID, never CSV row order.
  function entries(permits) {
    return permits.flatMap(p=>p.matches.map(tree=>({...p,tree,key:`${p.id}:${tree.row}`})));
  }
  function summarize(permits) {
    return {permits:permits.length, trees:permits.reduce((s,p)=>s+p.selectedTrees,0),
      unknown:permits.filter(p=>p.selectedUnknown).length,
      mapped:permits.filter(p=>Number.isFinite(p.lat)&&Number.isFinite(p.lng)).length};
  }
  function aggregate(permits, features, geography, measure, scale) {
    const areas = new Map(features.map(f=>[f.properties.id,{feature:f,permits:0,trees:0,unknown:0,value:0}]));
    for(const p of permits){const a=areas.get(p.areas[geography]);if(a){a.permits++;a.trees+=p.selectedTrees;a.unknown+=Number(p.selectedUnknown);}}
    for(const a of areas.values()) {const n=measure==='trees'?a.trees:a.permits;a.value=scale==='density'?(a.feature.properties.acres>0?n/a.feature.properties.acres*100:null):n;}
    return areas;
  }
  function csv(permits) {
    const rows = [['permit_id','issue_date','address','neighborhood','category','special_circumstances','reason_for_removal','replacement_tree','reason_description','applicant_name','removal_company_name','planting_company_name','status','tree_row','species','species_raw','dbh_inches','recorded_removals','count_known','itemized','latitude','longitude']];
    for(const p of permits)for(const t of p.matches)rows.push([p.id,p.date,p.address,p.neighborhood,p.category,p.specialCircumstances,p.reason,p.replacementTree,p.description,p.applicant??'',p.removalCompany??'',p.plantingCompany??'',p.status,t.row,t.species,t.species_raw??'',t.dbh,t.count,t.count!==null,t.itemized,p.lat,p.lng]);
    const cell=v=>{let s=v==null?'':String(v);if(typeof v==='string'&&/^[=+@\-\t\r]/.test(s))s="'"+s;return '"'+s.replaceAll('"','""')+'"';};
    return '\ufeff'+rows.map(row=>row.map(cell).join(',')).join('\r\n');
  }
  const api={filter,summarize,aggregate,csv,entries,fieldValue,periodRange};
  if(typeof module!=='undefined'&&module.exports)module.exports=api;else root.TreeModel=api;
})(typeof window!=='undefined'?window:globalThis);
