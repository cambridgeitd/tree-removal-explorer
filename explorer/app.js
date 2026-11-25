(async function () {
  'use strict';
  const $ = id => document.getElementById(id);
  const fmt = n => new Intl.NumberFormat('en-US', {maximumFractionDigits: 0}).format(n);
  const decimal = n => new Intl.NumberFormat('en-US', {maximumFractionDigits: 1}).format(n);
  const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const date = s => s ? new Date(s+'T12:00:00').toLocaleDateString('en-US',{month:'short',day:'numeric',year:'numeric'}) : 'Date not recorded';
  const colors = {'Dead or dangerous':'#2873ad','Standard mitigation':'#ca7547','Healthier canopy':'#529376','Structure impact':'#8c6baa','Emergency':'#c74d60','City parks project':'#4f8e8c','Utility infrastructure':'#ac8e40','Not recorded':'#8b929b'};
  const areaColors = ['#d8e5f3','#a7c5e1','#6f9fca','#3c70a7','#213a7f'];
  const geoLabels = {neighborhoods:'Neighborhoods',tracts:'Census tracts',blockgroups:'Census block groups',blocks:'Census blocks'};
  const model=window.TreeModel;
  const fieldLabels = {search:'Search',neighborhood:'Neighborhood',year:'Year',category:'Category',specialCircumstances:'Special circumstances',reason:'Reason for removal',replacementTree:'Replacement tree',description:'Reason description',species:'Species',status:'Status',dbh:'Minimum DBH',start:'From',end:'Through'};
  const initial = {search:'',neighborhood:'',year:'',category:'',specialCircumstances:'',reason:'',replacementTree:'',description:'',species:'',status:'',dbh:'',period:'30',...model.periodRange(30),records:'individual',mode:'points',geography:'neighborhoods',measure:'trees',scale:'total',sort:'new',area:null};
  const state = {...initial};
  let data, geography, shown=[], entries=[], map, currentLayer, outline, pageSize=16, tileFailures=0;
  try {
    const responses=await Promise.all([fetch('data/trees.json'),fetch('data/geography.json')]);
    if(responses.some(r=>!r.ok))throw new Error('Dataset could not be loaded');
    [data,geography]=await Promise.all(responses.map(r=>r.json()));
  } catch(error) {
    $('cards').innerHTML='<div class="empty">The dataset could not load. Open this viewer through the local web server, then reload.</div>';
    $('coverage').textContent=error.message; return;
  }
  const unique = key => [...new Set(data.permits.map(p=>p[key]))].sort();
  function options(id,values){for(const value of values){const option=document.createElement('option');option.value=value;option.textContent=value;$(id).append(option);}}
  options('neighborhood',unique('neighborhood'));options('category',unique('category'));
  options('category-more',unique('category'));
  options('reason',[...new Set(data.permits.map(p=>model.fieldValue(p,'reason')))].sort());
  options('year',[...new Set(data.permits.map(p=>p.date.slice(0,4)))].filter(Boolean).sort().reverse());
  options('species',[...new Set(data.permits.flatMap(p=>p.trees.filter(t=>t.itemized).map(t=>t.species)))].sort());
  $('snapshot-date').textContent=data.snapshot?`Data as of ${date(data.snapshot)}`:'';
  $('source-summary').textContent=`The currently loaded dataset contains ${fmt(data.summary.raw_rows)} rows, ${fmt(data.summary.permits)} issued permits, and ${fmt(data.summary.itemized_trees)} individually recorded removed trees. ${fmt(data.summary.unknown_count_permits)} permits have no known removal count. ${fmt(data.summary.unmapped_permits)} permits lack usable coordinates and remain available in the list.`;
  $('source-links').innerHTML=Object.entries(data.geography_sources).map(([key,url])=>`<li><a href="${esc(url)}" target="_blank" rel="noopener">Cambridge GIS · ${geoLabels[key]}</a></li>`).join('');
  map=L.map('map',{zoomControl:true,preferCanvas:true,minZoom:11,maxZoom:20,zoomSnap:.25,zoomDelta:.5}).setView([42.377,-71.113],13);
  const tiles=L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png',{maxNativeZoom:19,maxZoom:20,attribution:'&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'}).addTo(map);
  tiles.on('tileerror',()=>{if(++tileFailures>=5)$('tile-warning').hidden=false;});
  tiles.on('tileload',()=>{tileFailures=0;$('tile-warning').hidden=true;});
  outline=L.geoJSON(geography.neighborhoods,{style:{color:'#8495ad',weight:1,fill:false,opacity:.6},interactive:false}).addTo(map);
  L.control.scale({imperial:true,metric:false,position:'topright'}).addTo(map);
  function validPoint(p){return Number.isFinite(p.lat)&&Number.isFinite(p.lng);}
  function metricLabel(){return state.records==='all'?'Recorded removals':'Individual trees';}
  function chip(key,label){return `<button class="chip" data-clear="${key}">${esc(label)} <span aria-hidden="true">×</span><span class="sr-only"> — remove filter</span></button>`;}
  function apply(){pageSize=16;render();}
  function setPeriod(value){
    state.period=value;
    if(value==='all'){state.start='';state.end='';}
    else if(value!=='custom')Object.assign(state,model.periodRange(Number(value)));
    state.year='';
  }
  function selectYear(value){setPeriod('all');state.year=value;apply();}
  function render(){
    for(const key of Object.keys(fieldLabels))if(document.activeElement!==$(key))$(key).value=state[key];
    $('period').value=state.period;
    $('category-more').value=state.category;
    shown=model.filter(data.permits,state);
    entries=model.entries(shown);
    const summary=model.summarize(shown);
    $('permit-count').textContent=fmt(summary.permits);$('tree-count').textContent=fmt(summary.trees);
    $('tree-count-label').textContent=state.records==='all'?'recorded removals':'individual trees';
    $('coverage').textContent=state.records==='individual'?'Individually recorded trees only; details begin in May 2021. Grouped and unknown-count records are excluded.':`${fmt(entries.filter(e=>e.tree.itemized).length)} individual trees + ${fmt(entries.filter(e=>!e.tree.itemized).reduce((s,e)=>s+(e.tree.count??0),0))} removals in grouped records. ${fmt(summary.unknown)} additional records have unknown counts.`;
    if(!shown.length)$('coverage').textContent='Try fewer filters or a broader search.';
    $('scope').textContent=state.start||state.end?`${state.start?date(state.start):'Any date'} – ${state.end?date(state.end):'Any date'}`:state.year||'All dates';
    const chips=Object.keys(fieldLabels).filter(k=>state[k]&&k!=='start'&&k!=='end').map(k=>chip(k,`${fieldLabels[k]}: ${state[k]}${k==='dbh'?' inches':''}`));
    if(state.start||state.end)chips.push(chip('period',`Issued: ${state.start||'any date'} through ${state.end||'any date'}`));
    if(state.area)chips.push(chip('area',state.area.name));
    if(state.records==='all')chips.push(chip('records','Includes grouped records'));
    $('chips').innerHTML=chips.join('');$('chips').hidden=!chips.length;$('reset').hidden=!chips.length;
    const n=['specialCircumstances','reason','replacementTree','description','species','status','dbh'].filter(k=>state[k]).length;$('filter-badge').textContent=n||'';
    $('clear-year').hidden=!state.year;
    renderTimeline();renderCards();renderMap();
  }
  function renderTimeline(){
    const allYears=model.filter(data.permits,state,{ignoreYear:true});
    const years=[...new Set(data.permits.map(p=>p.date.slice(0,4)))].filter(Boolean).sort();
    const counts=Object.fromEntries(years.map(y=>[y,0]));for(const p of allYears)counts[p.date.slice(0,4)]+=p.selectedTrees;
    const availableYears=new Set(data.permits.filter(p=>p.trees.some(t=>t.itemized)).map(p=>p.date.slice(0,4)));
    const max=Math.max(1,...Object.values(counts));
    $('timeline-title').textContent=state.records==='all'?'Recorded removals by year':'Individual trees by year';
    $('timeline').innerHTML=years.map(y=>{const unavailable=state.records==='individual'&&!availableYears.has(y);const label=unavailable?'No individual tree data':`${fmt(counts[y])} trees`;return `<button class="year-bar ${state.year===y?'selected':''}" data-year="${y}" aria-pressed="${state.year===y}" title="${y}: ${label}${y==='2026'?' (partial year)':''}" aria-label="${y}: ${label}. ${state.year===y?'Clear year filter':'Filter to this year'}"><span class="bar-value">${unavailable?'—':fmt(counts[y])}</span><span class="bar" style="height:${counts[y]/max*65}px;${unavailable?'background:transparent;':''}"></span><span class="year-label">${y}</span></button>`;}).join('');
  }
  function renderCards(){
    const sorted=[...entries].sort((a,b)=>state.sort==='dbh'?((b.tree.dbh??-1)-(a.tree.dbh??-1)||b.date.localeCompare(a.date)):state.sort==='old'?a.date.localeCompare(b.date):b.date.localeCompare(a.date));
    $('results-title').textContent=`${state.records==='all'?'Removal records':'Individual trees'} · ${fmt(entries.length)}`;
    $('cards').innerHTML=sorted.length?sorted.slice(0,pageSize).map(p=>{
      const t=p.tree;
      const title=t.itemized?t.species:t.count===null?'Unknown number of removals':`${fmt(t.count)} removal${t.count===1?'':'s'} · not itemized`;
      const detail=t.itemized?`${t.dbh===null?'Diameter not recorded':decimal(t.dbh)+'″ diameter'}${t.height===null?'':' · '+decimal(t.height)+' ft tall'}`:'Grouped permit record';
      return `<button class="permit-card ${t.itemized?'':'grouped-card'}" data-tree="${esc(p.key)}"><div class="card-top"><i class="dot" style="background:${colors[p.category]||'#8b929b'}"></i><span>${esc(p.category)}</span><span class="issued">${date(p.date)}</span></div><h3>${esc(title)}</h3><p class="card-sub">${esc(p.address.replace(/, Cambridge, MA.*$/,''))}${t.location?' · '+esc(t.location):''}</p><div class="card-bottom"><span class="count">${detail}</span>${p.status==='Active'?'<span class="badge">Active</span>':''}<span class="arrow" aria-hidden="true">↗</span></div></button>`;
    }).join(''):'<div class="empty"><strong>No matching trees</strong><p>Try fewer filters. Older records without individual tree details are available under “Include grouped records.”</p></div>';
    $('more').hidden=sorted.length<=pageSize;$('more').textContent=`Show ${Math.min(16,Math.max(0,sorted.length-pageSize))} more ${state.records==='all'?'records':'trees'}`;
    $('export').disabled=!shown.length;
  }
  function renderMap(){
    if(currentLayer){map.removeLayer(currentLayer);currentLayer=null;}
    for(const button of document.querySelectorAll('[data-mode]'))button.setAttribute('aria-pressed',String(button.dataset.mode===state.mode));
    $('geography-wrap').hidden=state.mode!=='areas';$('scale-wrap').hidden=state.mode!=='areas';
    const points=entries.filter(validPoint);
    $('map-count').textContent=`${fmt(points.length)} ${state.records==='all'?'records':'trees'} mapped · ${fmt(entries.length-points.length)} unmapped`;
    $('map-empty').hidden=points.length>0;
    if(state.mode==='points'){
      const group=L.markerClusterGroup({maxClusterRadius:27,showCoverageOnHover:false,spiderfyOnMaxZoom:true,zoomToBoundsOnClick:true,
        iconCreateFunction:cluster=>{const markers=cluster.getAllChildMarkers();const count=markers.reduce((s,m)=>s+(m.options.treeCount??0),0);const unknown=markers.some(m=>m.options.treeCount===null);return L.divIcon({html:`<span title="${fmt(count)} known trees${unknown?', plus unknown-count records':''}">${fmt(count)}${unknown?'+?':''}</span>`,className:'cluster',iconSize:L.point(unknown?44:34,34)});}});
      for(const p of points){
        const color=colors[p.category]||'#8b929b';
        const t=p.tree;const title=t.itemized?t.species:t.count===null?'Unknown-count removal record':`${fmt(t.count)} removals · not itemized`;
        const symbol=t.itemized?'<circle cx="9" cy="9" r="6"':'<rect x="3" y="3" width="12" height="12"';
        const marker=L.marker([p.lat,p.lng],{treeCount:t.count,icon:L.divIcon({className:'permit-pin',html:`<svg width="18" height="18" viewBox="0 0 18 18">${symbol} fill="${color}" stroke="white" stroke-width="1.5"/></svg>`,iconSize:[18,18],iconAnchor:[9,9]}),title:`${title} · ${p.address}`,alt:`${title} at ${p.address}`});
        marker.bindTooltip(`<div class="map-tip-title">${esc(title)}</div><div>${esc(p.address.replace(/, Cambridge, MA.*$/,''))}</div><div class="map-tip-sub">${t.dbh===null?'Diameter not recorded':decimal(t.dbh)+'″ diameter'} · ${date(p.date)}</div>`);
        marker.on('click',()=>openTree(p.key));group.addLayer(marker);
      }
      currentLayer=group.addTo(map);
      const cats=[...new Set(shown.map(p=>p.category))];
      $('legend').innerHTML='<div class="legend-title">Removal category</div><div class="legend-items">'+cats.map(c=>`<span class="legend-item"><i style="background:${colors[c]||'#8b929b'}"></i>${esc(c)}</span>`).join('')+'</div>';
      $('legend').hidden=!shown.length;
      $('map-note').textContent=`Each circle is one tree at its permit location. Clusters count trees; click to separate.${state.records==='all'?' Squares are grouped records; +? indicates unknown counts.':''}`;
    }else if(state.mode==='heat'){
      const weighted=points.map(p=>[p.lat,p.lng,p.tree.count??0]).filter(p=>p[2]>0);
      currentLayer=L.heatLayer(weighted,{radius:25,blur:20,maxZoom:16,max:state.measure==='trees'?8:3,minOpacity:.25,gradient:{.2:'#cbdff1',.4:'#2f78b7',.6:'#6b4ea0',.8:'#d16442',1:'#f1b948'}}).addTo(map);
      $('legend').innerHTML=`<div class="legend-title">${metricLabel()} · relative concentration</div><div class="gradient"></div><div class="gradient-labels"><span>Lower</span><span>Higher</span></div>`;$('legend').hidden=false;
      $('map-note').textContent=`Heat shows tree concentration, not exact totals.${state.records==='all'?' Unknown counts contribute no weight.':''} Use Areas to compare tree counts.`;
      $('map-empty').hidden=weighted.length>0;$('map-empty').textContent=points.length&&!weighted.length?'No known tree counts to weight in this selection.':'No mapped trees match these filters.';
    }else{
      const areas=model.aggregate(shown,geography[state.geography].features,state.geography,state.measure,state.scale);
      const positive=[...areas.values()].map(a=>a.value).filter(v=>v>0).sort((a,b)=>a-b);
      const breaks=[...new Set([.2,.4,.6,.8,1].map(q=>positive[Math.max(0,Math.ceil(q*positive.length)-1)]).filter(v=>v!==undefined))];
      const shades=breaks.map((_,i)=>areaColors[Math.round(i*4/Math.max(1,breaks.length-1))]);
      const color=v=>v===null?'#bbc0c7':v===0?'#f0f2f5':shades[breaks.findIndex(b=>v<=b)];
      const style=feature=>{const a=areas.get(feature.properties.id);return {fillColor:color(a.value),fillOpacity:.79,color:state.area?.id===feature.properties.id?'#c65a20':'#8796af',weight:state.area?.id===feature.properties.id?3:state.geography==='blocks'?.6:1.1};};
      currentLayer=L.geoJSON(geography[state.geography],{style,renderer:L.svg(),onEachFeature:(feature,layer)=>{
        const a=areas.get(feature.properties.id);
        const value=a.value===null?'No land-area denominator':`${state.scale==='density'?decimal(a.value):fmt(a.value)} ${metricLabel().toLowerCase()}${state.scale==='density'?' per 100 acres':''}`;
        layer.bindTooltip(`<div class="map-tip-title">${esc(feature.properties.name)}</div><strong>${value}</strong><div class="map-tip-sub">${fmt(a.trees)} trees · ${fmt(a.permits)} associated permits${a.unknown?'<br>'+fmt(a.unknown)+' additional records with unknown counts':''}</div><div class="map-tip-sub">Click to explore this area</div>`,{sticky:true});
        layer.on({mouseover:()=>layer.setStyle({weight:2,color:'#213a7f',fillOpacity:.9}),mouseout:()=>layer.setStyle(style(feature)),click:()=>selectArea(feature)});
        layer.on('add',()=>{const el=layer.getElement();if(!el)return;el.setAttribute('tabindex','0');el.setAttribute('role','button');el.setAttribute('aria-label',`${feature.properties.name}: ${value}. Filter to this area`);el.addEventListener('keydown',event=>{if(event.key==='Enter'||event.key===' '){event.preventDefault();selectArea(feature);}});});
      }}).addTo(map);
      const ranges=breaks.map((upper,i)=>{const lower=i?breaks[i-1]:0;const label=state.scale==='density'?`${i?'> '+decimal(lower):'> 0'}–${decimal(upper)}`:lower+1===upper?fmt(upper):`${fmt(lower+1)}–${fmt(upper)}`;return `<span class="legend-item"><i style="background:${shades[i]}"></i>${label}</span>`;}).join('');
      const noLand=[...areas.values()].some(a=>a.value===null)?'<span class="legend-item"><i style="background:#bbc0c7"></i>No land area</span>':'';
      $('legend').innerHTML=`<div class="legend-title">${metricLabel()}${state.scale==='density'?' per 100 acres':''}</div><div class="legend-items"><span class="legend-item"><i style="background:#f0f2f5;border:1px solid #c6cedc"></i>0</span>${ranges}${noLand}</div><div class="small-muted">${geoLabels[state.geography]}${state.geography==='neighborhoods'?'':' · 2020 boundaries'} · click an area to filter</div>`;$('legend').hidden=false;
      const unassigned=entries.filter(p=>!p.areas[state.geography]).length;
      $('map-note').textContent=`${geoLabels[state.geography]}. ${state.scale==='density'?(state.geography==='neighborhoods'?'Density uses full neighborhood area. ':'Density uses Census land area. '):''}${state.records==='all'?'Unknown counts are excluded. ':''}${unassigned?fmt(unassigned)+' records not assigned to an area.':'All matching trees assigned to an area.'}`;
    }
    if(state.mode!=='heat')$('map-empty').textContent='No mapped trees match these filters.';
    requestAnimationFrame(()=>map.invalidateSize());
  }
  function selectArea(feature){state.area={geography:state.geography,id:feature.properties.id,name:feature.properties.name};apply();map.fitBounds(L.geoJSON(feature).getBounds(),{padding:[30,30],maxZoom:17});}
  function fit(){const points=shown.filter(validPoint);if(points.length)map.fitBounds(L.latLngBounds(points.map(p=>[p.lat,p.lng])),{padding:[40,40],maxZoom:16});else map.fitBounds(outline.getBounds(),{padding:[20,20]});}
  function openTree(key){
    const p=entries.find(p=>p.key===key);if(!p)return;
    const t=p.tree;
    const title=t.itemized?t.species:t.count===null?'Unknown number of removals':`${fmt(t.count)} removals · not itemized`;
    const measurements=t.itemized?`<div><strong>${t.dbh===null?'—':decimal(t.dbh)+'″'}</strong><span>trunk diameter (DBH)</span></div><div><strong>${t.height===null?'—':decimal(t.height)+' ft'}</strong><span>tree height</span></div>`:`<div><strong>${t.count===null?'Unknown':fmt(t.count)}</strong><span>removals in this grouped record</span></div><div><strong>Not itemized</strong><span>individual tree details unavailable</span></div>`;
    const rawNote=t.itemized&&t.species_raw&&t.species_raw!==t.species?`<p class="small-muted">Recorded in permit as: ${esc(t.species_raw)}</p>`:'';
    $('detail').innerHTML=`<div class="detail-body"><div class="eyebrow">${t.itemized?'Individual tree · entry ID '+esc(t.row):'Grouped removal record'}</div><h2 id="detail-title">${esc(title)}</h2>${t.scientific?'<p><em>'+esc(t.scientific)+'</em></p>':''}${rawNote}<div class="detail-meta">${esc(p.address)}<br>${esc(p.neighborhood)} · Permit issued ${date(p.date)}</div><div class="detail-summary">${measurements}</div>${t.location?'<h3>Tree location</h3><p>'+esc(t.location)+'</p>':''}${!t.itemized?'<p>These removals have no separate tree entries in the source dataset. This record remains a group rather than inventing individual trees.</p>':''}<h3>${esc(p.category)}</h3>${p.condition?'<p>Permit classification: '+esc(p.condition)+'</p>':''}<details class="permit-context"><summary>Permit ${esc(p.id)} · ${esc(p.status)}</summary><p><strong>Applicant:</strong> ${esc(model.fieldValue(p,'applicant'))}</p><p><strong>Removal contractor:</strong> ${esc(model.fieldValue(p,'removalCompany'))}</p>${p.plantingCompany?'<p><strong>Planting contractor:</strong> '+esc(p.plantingCompany)+'</p>':''}<p><strong>Special circumstances:</strong> ${esc(model.fieldValue(p,'specialCircumstances'))}</p><p><strong>Reason for removal:</strong> ${esc(model.fieldValue(p,'reason'))}</p><p><strong>Replacement tree (permit answer):</strong> ${esc(model.fieldValue(p,'replacementTree'))}</p>${p.description?'<p><strong>Reason description:</strong> '+esc(p.description)+'</p>':''}${p.mitigation?'<p>Mitigation: '+esc(p.mitigation)+'</p>':''}<p>Whole permit: ${p.known===null?'unknown':fmt(p.known)} recorded removals; ${p.replacements===null?'unknown':fmt(p.replacements)} replacement trees. These totals are not added to this tree.</p></details><p class="small-muted">Map location comes from the permit, not a surveyed tree position. DBH is diameter at breast height.</p><div class="detail-links">${validPoint(p)?'<button class="primary" id="locate-tree">Show on map</button>':'<span>No coordinates recorded</span>'}</div></div>`;
    $('detail-dialog').showModal();
    if($('locate-tree'))$('locate-tree').onclick=()=>{$('detail-dialog').close();state.mode='points';renderMap();map.setView([p.lat,p.lng],20);document.querySelector('.map-panel').scrollIntoView({behavior:'smooth',block:'start'});};
  }
  let timer;
  $('search').addEventListener('input',()=>{clearTimeout(timer);timer=setTimeout(()=>{state.search=$('search').value;apply();},160);});
  for(const id of ['neighborhood','year','category','specialCircumstances','reason','replacementTree','species','status','dbh','start','end'])$(id).addEventListener('change',()=>{
    if((id==='start'||id==='end')&&$('start').value&&$('end').value&&$('start').value>$('end').value){$('date-error').hidden=false;return;}
    $('date-error').hidden=true;
    if(id==='year'){selectYear($('year').value);return;}
    state[id]=$(id).value;
    if(id==='start'||id==='end'){state.start=$('start').value;state.end=$('end').value;state.period=state.start||state.end?'custom':'all';state.year='';}
    if(id==='neighborhood')state.area=null;
    apply();
  });
  $('description').addEventListener('input',()=>{clearTimeout(timer);timer=setTimeout(()=>{state.description=$('description').value;apply();},160);});
  $('period').onchange=()=>{setPeriod($('period').value);apply();if(state.period==='custom')$('filters-dialog').showModal();};
  for(const id of ['geography','scale'])$(id).addEventListener('change',()=>{state[id]=$(id).value;if(id==='geography')state.area=null;apply();});
  $('record-scope').onchange=()=>{state.records=$('record-scope').value;apply();};
  $('sort').onchange=()=>{state.sort=$('sort').value;renderCards();};
  $('category-more').onchange=()=>{state.category=$('category-more').value;$('category').value=state.category;apply();};
  document.querySelectorAll('[data-mode]').forEach(b=>b.onclick=()=>{state.mode=b.dataset.mode;renderMap();});
  $('timeline').onclick=event=>{const b=event.target.closest('[data-year]');if(b)selectYear(state.year===b.dataset.year?'':b.dataset.year);};
  $('clear-year').onclick=()=>{state.year='';$('year').value='';apply();};
  $('chips').onclick=event=>{const b=event.target.closest('[data-clear]');if(!b)return;const key=b.dataset.clear;if(key==='period')setPeriod('all');else state[key]=key==='area'?null:key==='records'?'individual':'';if($(key)&&key!=='period')$(key).value='';$('record-scope').value=state.records;apply();};
  $('reset').onclick=()=>{clearTimeout(timer);for(const key of Object.keys(fieldLabels))state[key]=initial[key];setPeriod('30');state.area=null;state.records='individual';$('record-scope').value=state.records;$('date-error').hidden=true;apply();};
  $('cards').onclick=event=>{const card=event.target.closest('[data-tree]');if(card)openTree(card.dataset.tree);};
  $('more').onclick=()=>{pageSize+=16;renderCards();};$('fit').onclick=fit;
  $('filters-button').onclick=()=>$('filters-dialog').showModal();$('about-button').onclick=()=>$('about-dialog').showModal();
  $('filters-dialog').addEventListener('close',()=>{$('start').value=state.start;$('end').value=state.end;$('date-error').hidden=true;});
  for(const dialog of document.querySelectorAll('dialog'))dialog.addEventListener('click',event=>{if(event.target===dialog){const r=dialog.getBoundingClientRect();if(event.clientX<r.left||event.clientX>r.right||event.clientY<r.top||event.clientY>r.bottom)dialog.close();}});
  $('export').onclick=()=>{const blob=new Blob([model.csv(shown)],{type:'text/csv;charset=utf-8;'});const url=URL.createObjectURL(blob);const a=document.createElement('a');a.href=url;a.download='cambridge-tree-records-filtered.csv';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);};
  render();requestAnimationFrame(()=>{map.invalidateSize();fit();});
})();
