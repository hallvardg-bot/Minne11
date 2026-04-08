
const STORAGE_KEY = 'memorytrail_v11_state';
const $ = (sel) => document.querySelector(sel);
const $$ = (sel) => [...document.querySelectorAll(sel)];
function uid(prefix='id'){ return `${prefix}_${Math.random().toString(36).slice(2,10)}`; }
const defaultState = { routes: [], reminders: [], scores: [], moments: [] };
function loadState(){ try{ const raw=localStorage.getItem(STORAGE_KEY); return raw ? { ...defaultState, ...JSON.parse(raw) } : structuredClone(defaultState);}catch{ return structuredClone(defaultState);} }
const state = loadState();
if(!state.reminders.length){
  const y = new Date().getFullYear();
  state.reminders = [
    { id: uid('rem'), title: 'Valentinsdag', date: `${y}-02-14`, note: 'Lag en liten romantisk løype.' },
    { id: uid('rem'), title: 'Morsdag', date: `${y}-02-08`, note: 'Husk gave eller opplevelse.' }
  ];
}
let builderMap, playMap, builderMarkers = [], playMarkers = [], builderLine = null, playLine = null;
let timerHandle = null;
let currentPlay = { routeId:null, startedAt:null, index:-1, revealedHint:false, score:0, teamName:'' };

function saveState(){ localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); renderAll(); }
function escapeHtml(str=''){ return String(str).replace(/[&<>"]/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c])); }
function switchView(view){ $$('.view').forEach(v=>v.classList.remove('active')); $(`#view-${view}`).classList.add('active'); $$('.nav-btn').forEach(b=>b.classList.toggle('active', b.dataset.view===view)); if(view==='builder') setTimeout(()=>builderMap?.invalidateSize(),80); if(view==='play') setTimeout(()=>playMap?.invalidateSize(),80); }
function formatDate(dateStr){ if(!dateStr) return 'Uten dato'; const d=new Date(dateStr+'T00:00:00'); return d.toLocaleDateString('nb-NO',{day:'numeric',month:'short',year:'numeric'}); }
function diffDays(dateStr){ const today=new Date(); today.setHours(0,0,0,0); const d=new Date(dateStr+'T00:00:00'); return Math.round((d-today)/86400000); }
function secondsToClock(sec){ const h = String(Math.floor(sec/3600)).padStart(2,'0'); const m = String(Math.floor((sec%3600)/60)).padStart(2,'0'); const s = String(Math.floor(sec%60)).padStart(2,'0'); return `${h}:${m}:${s}`; }
function categoryGradient(category){ return ({'Date':'linear-gradient(135deg, rgba(245,133,179,.55), rgba(231,198,127,.35))','Bursdag':'linear-gradient(135deg, rgba(140,200,255,.50), rgba(158,255,194,.24))','Pub-til-pub':'linear-gradient(135deg, rgba(248,198,95,.45), rgba(179,114,52,.45))','Eventyr':'linear-gradient(135deg, rgba(124,190,168,.45), rgba(88,113,212,.40))'})[category] || 'linear-gradient(135deg, rgba(124,190,168,.45), rgba(88,113,212,.40))'; }
function download(name, text){ const blob = new Blob([text], {type:'application/json'}); const a=document.createElement('a'); a.href=URL.createObjectURL(blob); a.download=name; a.click(); URL.revokeObjectURL(a.href); }
function copyText(text, msg='Kopiert'){ navigator.clipboard?.writeText(text).then(()=>alert(msg)).catch(()=>{ $('#shareCodeArea').value=text; alert('Klarte ikke kopiere automatisk. Koden er lagt i tekstfeltet.'); }); }
function encodeData(obj){ return btoa(unescape(encodeURIComponent(JSON.stringify(obj)))); }
function decodeData(code){ return JSON.parse(decodeURIComponent(escape(atob(code.trim())))); }

function makeTemplate(kind){
  const templates = {
    date: { title:'Date night trail', category:'Date', description:'Små stopp med minner, hint og en fin avslutning.', city:'Bergen', difficulty:'Lett', duration:'2 timer', mood:'Romantisk', steps:[{title:'Første stopp',task:'Finn stedet der vi starter',description:'Start med et hyggelig sted.',hint:'Tenk kaffe eller utsikt.',points:100},{title:'Midtstopp',task:'Del et minne',description:'Fortell om noe du husker.',hint:'Velg noe varmt og ekte.',points:150},{title:'Finale',task:'Siste overraskelse',description:'Avslutt med mat, gave eller utsikt.',hint:'Det beste til slutt.',points:200}] },
    birthday: { title:'Bursdagsløype', category:'Bursdag', description:'Feiring med flere små oppgaver og poeng.', city:'Oslo', difficulty:'Middels', duration:'3 timer', mood:'Feiring', steps:[{title:'Start',task:'Åpne første ledetråd',description:'Gi en enkel start.',hint:'Ikke overkompliser første stopp.',points:100},{title:'Morsomt stopp',task:'Løs en utfordring',description:'Foto, quiz eller gavehint.',hint:'Noe personlig fungerer best.',points:150},{title:'Kake / gave',task:'Finn finalen',description:'Avslutt med noe celebratory.',hint:'Der folk samles.',points:250}] },
    pub: { title:'Pub til pub', category:'Pub-til-pub', description:'En runde med stopp, lag og poeng.', city:'Asker', difficulty:'Middels', duration:'4 timer', mood:'Sosialt', steps:[{title:'Pub 1',task:'Start laget',description:'Ta lagbilde.',hint:'Der ølen er billigst.',points:100},{title:'Pub 2',task:'Mini challenge',description:'Svar på quiz eller gjør en liten oppgave.',hint:'Andre stopp.',points:150},{title:'Pub 3',task:'Finale',description:'Siste poengjakt.',hint:'Nær sentrum.',points:200}] }
  };
  const t = structuredClone(templates[kind]);
  t.id = uid('route');
  t.cover = ''; t.steps = t.steps.map((s,i)=>({id:uid('step'),order:i+1,lat:'',lng:'',image:'',video:'',hint:s.hint,...s}));
  return t;
}

function renderStats(){
  const stats = [
    ['Løyper', state.routes.length],
    ['Stopp totalt', state.routes.reduce((a,r)=>a+r.steps.length,0)],
    ['Minner', state.moments.length],
    ['Scores', state.scores.length]
  ];
  $('#quickStats').innerHTML = stats.map(([label,val])=>`<div class="stat-card"><small class="muted">${label}</small><strong>${val}</strong></div>`).join('');
}

function renderUpcomingReminders(){
  const list = [...state.reminders].sort((a,b)=>new Date(a.date)-new Date(b.date)).slice(0,4);
  $('#upcomingReminders').innerHTML = list.length ? list.map(r=>`<div class="reminder-item"><strong>${escapeHtml(r.title)}</strong><div class="muted">${formatDate(r.date)} · ${diffDays(r.date)} dager</div><div class="muted">${escapeHtml(r.note||'')}</div></div>`).join('') : '<div class="note">Ingen påminnelser enda.</div>';
  $('#remindersList').innerHTML = [...state.reminders].sort((a,b)=>new Date(a.date)-new Date(b.date)).map(r=>`<div class="reminder-item"><strong>${escapeHtml(r.title)}</strong><div class="muted">${formatDate(r.date)}</div><div class="muted">${escapeHtml(r.note||'')}</div></div>`).join('') || '<div class="note">Ingen påminnelser enda.</div>';
}
function renderMoments(){
  const latest = [...state.moments].slice(-4).reverse();
  $('#latestMoments').innerHTML = latest.length ? latest.map(m=>`<div class="moment-item"><strong>${escapeHtml(m.title)}</strong><div class="muted">${escapeHtml(m.person||'')} ${m.place ? '· '+escapeHtml(m.place):''}</div><div class="muted">${escapeHtml((m.story||'').slice(0,110))}</div></div>`).join('') : '<div class="note">Legg inn noen minner først.</div>';
  $('#momentsList').innerHTML = state.moments.length ? [...state.moments].reverse().map(m=>`<div class="moment-item"><strong>${escapeHtml(m.title)}</strong><div class="muted">${formatDate(m.date)} ${m.person ? '· '+escapeHtml(m.person):''}</div><div class="muted">${escapeHtml(m.place||'')}</div><div class="muted">${escapeHtml(m.story||'')}</div></div>`).join('') : '<div class="note">Memory bank er tom.</div>';
}
function filteredRoutes(){
  const q = ($('#routeSearch')?.value || '').toLowerCase().trim();
  const cat = $('#routeFilterCategory')?.value || 'Alle';
  return state.routes.filter(r => (cat==='Alle' || r.category===cat) && (!q || [r.title,r.city,r.category,r.description].join(' ').toLowerCase().includes(q)));
}
function renderRoutes(){
  const routes = filteredRoutes();
  $('#routesList').innerHTML = routes.length ? routes.map(r=>`<article class="route-card"><div class="route-cover" style="background:${r.cover ? `url('${r.cover}') center/cover no-repeat` : categoryGradient(r.category)}"></div><div class="route-body"><div class="route-meta"><span class="badge">${escapeHtml(r.category)}</span><span class="badge">${r.steps.length} stopp</span><span class="badge">${escapeHtml(r.city||'Ukjent')}</span></div><h3>${escapeHtml(r.title)}</h3><div class="muted">${escapeHtml(r.duration||'Ikke satt')} · ${escapeHtml(r.mood||'')}</div><div class="muted">${escapeHtml(r.description||'')}</div><div class="actions-row wrap"><button class="secondary" onclick="editRoute('${r.id}')">Rediger</button><button class="ghost" onclick="selectPlayRoute('${r.id}')">Spill av</button><button class="ghost" onclick="duplicateRoute('${r.id}')">Dupliser</button><button class="danger" onclick="deleteRoute('${r.id}')">Slett</button></div></div></article>`).join('') : '<div class="note">Ingen løyper matcher søket.</div>';
  const options = state.routes.map(r=>`<option value="${r.id}">${escapeHtml(r.title)}</option>`).join('');
  $('#playRouteSelect').innerHTML = options || '<option value="">Ingen løyper</option>';
}
window.editRoute = function(id){
  const route = state.routes.find(r=>r.id===id); if(!route) return; switchView('builder');
  $('#routeId').value = route.id; $('#routeTitle').value=route.title||''; $('#routeCategory').value=route.category||'Date'; $('#routeDescription').value=route.description||''; $('#routeCity').value=route.city||''; $('#routeDifficulty').value=route.difficulty||'Lett'; $('#routeDuration').value=route.duration||''; $('#routeCover').value=route.cover||''; $('#routeMood').value=route.mood||''; $('#stepsContainer').innerHTML=''; route.steps.forEach(addStepCard); previewBuilderMap();
}
window.deleteRoute = function(id){ if(confirm('Slette løypen?')){ state.routes = state.routes.filter(r=>r.id!==id); state.scores = state.scores.filter(s=>s.routeId!==id); saveState(); } }
window.duplicateRoute = function(id){ const r = state.routes.find(x=>x.id===id); if(!r) return; const copy = structuredClone(r); copy.id = uid('route'); copy.title = `${copy.title} (kopi)`; copy.steps = copy.steps.map((s,i)=>({...s,id:uid('step'),order:i+1})); state.routes.unshift(copy); saveState(); }

function addStepCard(step={}){
  const frag = $('#stepTemplate').content.cloneNode(true); $('#stepsContainer').appendChild(frag); const card = $('#stepsContainer').lastElementChild;
  card.querySelector('.step-number').textContent = $('#stepsContainer').children.length;
  card.querySelector('.step-title').value = step.title || ''; card.querySelector('.step-task').value = step.task || ''; card.querySelector('.step-description').value = step.description || ''; card.querySelector('.step-hint').value = step.hint || ''; card.querySelector('.step-lat').value = step.lat ?? ''; card.querySelector('.step-lng').value = step.lng ?? ''; card.querySelector('.step-points').value = step.points ?? 100; card.querySelector('.step-image').value = step.image || ''; card.querySelector('.step-video').value = step.video || '';
  card.dataset.id = step.id || uid('step');
  card.querySelector('.remove-step').onclick = () => { card.remove(); renumberSteps(); previewBuilderMap(); };
  card.querySelector('.step-file').addEventListener('change', e => handleLocalImage(e, card));
  card.addEventListener('input', previewBuilderMap); card.addEventListener('change', previewBuilderMap);
  if(step.image) showStepPreview(card, step.image);
}
function renumberSteps(){ [...$('#stepsContainer').children].forEach((c,i)=>c.querySelector('.step-number').textContent=i+1); }
function showStepPreview(card, src){ card.querySelector('.step-preview').innerHTML = `<img src="${src}" alt="preview">`; }
function handleLocalImage(e, card){ const file=e.target.files?.[0]; if(!file) return; const reader=new FileReader(); reader.onload = ()=>{ card.querySelector('.step-image').value = reader.result; showStepPreview(card, reader.result); previewBuilderMap(); }; reader.readAsDataURL(file); }
function collectRouteForm(){
  const steps = [...$('#stepsContainer').children].map((card,i)=>({ id: card.dataset.id || uid('step'), order:i+1, title: card.querySelector('.step-title').value.trim(), task: card.querySelector('.step-task').value.trim(), description: card.querySelector('.step-description').value.trim(), hint: card.querySelector('.step-hint').value.trim(), lat: parseFloat(card.querySelector('.step-lat').value), lng: parseFloat(card.querySelector('.step-lng').value), points: parseInt(card.querySelector('.step-points').value || '0',10), image: card.querySelector('.step-image').value.trim(), video: card.querySelector('.step-video').value.trim() })).filter(s=>s.title || (!Number.isNaN(s.lat) && !Number.isNaN(s.lng)));
  return { id: $('#routeId').value || uid('route'), title: $('#routeTitle').value.trim(), category: $('#routeCategory').value, description: $('#routeDescription').value.trim(), city: $('#routeCity').value.trim(), difficulty: $('#routeDifficulty').value, duration: $('#routeDuration').value.trim(), cover: $('#routeCover').value.trim(), mood: $('#routeMood').value.trim(), steps };
}
function clearBuilder(){ $('#routeForm').reset(); $('#routeId').value=''; $('#stepsContainer').innerHTML=''; addStepCard(); previewBuilderMap(); }
function previewBuilderMap(){ if(!builderMap) return; const route = collectRouteForm(); builderMarkers.forEach(m=>m.remove()); builderMarkers=[]; if(builderLine) builderLine.remove(); const coords=[]; route.steps.forEach((s,i)=>{ if(!Number.isNaN(s.lat) && !Number.isNaN(s.lng)){ coords.push([s.lat,s.lng]); const mk = L.marker([s.lat,s.lng]).addTo(builderMap).bindPopup(`<strong>${escapeHtml(s.title || 'Stopp '+(i+1))}</strong><br>${escapeHtml(s.task || '')}`); builderMarkers.push(mk);} }); if(coords.length){ builderLine = L.polyline(coords).addTo(builderMap); builderMap.fitBounds(builderLine.getBounds(), {padding:[30,30]}); } }
function assignCoordsToFocusedStep(latlng){ const active = document.activeElement?.closest('.step-card') || $('#stepsContainer .step-card:last-child'); if(!active) return; active.querySelector('.step-lat').value = latlng.lat.toFixed(6); active.querySelector('.step-lng').value = latlng.lng.toFixed(6); previewBuilderMap(); }

function getCurrentRoute(){ const id = currentPlay.routeId || $('#playRouteSelect').value; return state.routes.find(r=>r.id===id); }
function startRoute(){ const route = state.routes.find(r=>r.id===$('#playRouteSelect').value); if(!route) return alert('Velg en løype først.'); currentPlay = { routeId: route.id, startedAt: Date.now(), index:0, revealedHint:false, score:0, teamName: $('#teamNameInput').value.trim() }; startTimer(); renderCurrentStep(); updatePlayMap(true); }
function nextStep(){ const route = getCurrentRoute(); if(!route || currentPlay.index<0) return; currentPlay.score += route.steps[currentPlay.index]?.points || 0; $('#scoreDisplay').textContent = currentPlay.score; if(currentPlay.index < route.steps.length-1){ currentPlay.index += 1; currentPlay.revealedHint = false; renderCurrentStep(); updatePlayMap(true); } else { renderCompletion(); stopTimer(); }}
function revealHint(){ currentPlay.revealedHint = true; renderCurrentStep(); }
function renderCurrentStep(){ const route = getCurrentRoute(); const card = $('#currentStepCard'); if(!route || currentPlay.index<0){ card.className='feature-card empty'; card.innerHTML='Velg en løype og trykk start.'; return; } const step = route.steps[currentPlay.index]; $('#progressDisplay').textContent = `${Math.min(currentPlay.index+1, route.steps.length)} / ${route.steps.length}`; $('#scoreDisplay').textContent = currentPlay.score; card.className='feature-card'; card.innerHTML = `<div class="badge">Stopp ${currentPlay.index+1}</div><h3>${escapeHtml(step.title || 'Uten navn')}</h3><div class="muted">${escapeHtml(step.task || '')}</div><div>${escapeHtml(step.description || '')}</div>${step.image ? `<img src="${step.image}" alt="${escapeHtml(step.title||'stopp')}">` : ''}${currentPlay.revealedHint ? `<div class="note"><strong>Hint:</strong> ${escapeHtml(step.hint || 'Ingen hint lagt inn.')}</div>` : ''}${step.video ? `<a class="ghost" href="${step.video}" target="_blank" rel="noreferrer">Åpne video</a>` : ''}`; }
function renderCompletion(){ const route = getCurrentRoute(); if(!route) return; const secs = Math.floor((Date.now()-currentPlay.startedAt)/1000); $('#currentStepCard').innerHTML = `<div class="badge">Fullført</div><h3>${escapeHtml(route.title)}</h3><div class="muted">Tid: ${secondsToClock(secs)}</div><div class="muted">Poeng: ${currentPlay.score}</div><div class="note">Trykk "Fullfør og lagre score" for å legge resultatet på tavlen.</div>`; }
function completeRoute(){ const route = getCurrentRoute(); if(!route || currentPlay.startedAt===null) return alert('Start en løype først.'); const secs = Math.floor((Date.now()-currentPlay.startedAt)/1000); state.scores.unshift({ id:uid('score'), routeId:route.id, routeTitle:route.title, teamName: currentPlay.teamName || 'Uten navn', seconds:secs, score: currentPlay.score, createdAt: new Date().toISOString() }); saveState(); stopTimer(); alert('Score lagret.'); }
function startTimer(){ stopTimer(); timerHandle = setInterval(()=>{ if(currentPlay.startedAt){ $('#timerDisplay').textContent = secondsToClock((Date.now()-currentPlay.startedAt)/1000); }}, 250); }
function stopTimer(){ clearInterval(timerHandle); timerHandle=null; }
function resetPlay(){ stopTimer(); currentPlay = { routeId: $('#playRouteSelect').value || null, startedAt:null, index:-1, revealedHint:false, score:0, teamName:'' }; $('#timerDisplay').textContent='00:00:00'; $('#progressDisplay').textContent='0 / 0'; $('#scoreDisplay').textContent='0'; $('#currentStepCard').className='feature-card empty'; $('#currentStepCard').innerHTML='Velg en løype og trykk start.'; updatePlayMap(false); }
window.selectPlayRoute = function(id){ $('#playRouteSelect').value=id; switchView('play'); currentPlay.routeId=id; updatePlayMap(false); }
function updatePlayMap(focusActive){ if(!playMap) return; playMarkers.forEach(m=>m.remove()); playMarkers=[]; if(playLine) playLine.remove(); const route = state.routes.find(r=>r.id===($('#playRouteSelect').value || currentPlay.routeId)); if(!route) return; const coords = route.steps.filter(s=>!Number.isNaN(s.lat)&&!Number.isNaN(s.lng)).map(s=>[s.lat,s.lng]); route.steps.forEach((s,i)=>{ if(!Number.isNaN(s.lat)&&!Number.isNaN(s.lng)){ const icon = i===currentPlay.index && currentPlay.startedAt ? L.divIcon({className:'', html:'<div style="background:#e7c67f;border:2px solid #111;width:16px;height:16px;border-radius:999px"></div>'}) : undefined; const marker = icon ? L.marker([s.lat,s.lng],{icon}) : L.marker([s.lat,s.lng]); marker.addTo(playMap).bindPopup(`<strong>${escapeHtml(s.title||'Stopp')}</strong>`); playMarkers.push(marker); } }); if(coords.length){ playLine = L.polyline(coords, {color:'#8ec5ff'}).addTo(playMap); playMap.fitBounds(playLine.getBounds(), {padding:[30,30]}); if(focusActive && playMarkers[currentPlay.index]) playMarkers[currentPlay.index].openPopup(); } }
function renderScores(){ $('#scoresList').innerHTML = state.scores.length ? [...state.scores].sort((a,b)=>b.score-a.score || a.seconds-b.seconds).map(s=>`<div class="score-item"><strong>${escapeHtml(s.teamName)}</strong><div class="muted">${escapeHtml(s.routeTitle)}</div><div class="muted">Poeng: ${s.score} · Tid: ${secondsToClock(s.seconds)}</div></div>`).join('') : '<div class="note">Ingen score enda.</div>'; }

function initMaps(){
  builderMap = L.map('builderMap').setView([60.39299,5.32415],12);
  playMap = L.map('playMap').setView([60.39299,5.32415],12);
  [builderMap, playMap].forEach(map=>L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png',{attribution:'&copy; OpenStreetMap contributors'}).addTo(map));
  builderMap.on('click', e=>assignCoordsToFocusedStep(e.latlng));
}

function bindEvents(){
  $$('.nav-btn').forEach(btn=>btn.addEventListener('click', ()=>switchView(btn.dataset.view)));
  $$('[data-goto]').forEach(btn=>btn.addEventListener('click', ()=>switchView(btn.dataset.goto)));
  $('#routeSearch').addEventListener('input', renderRoutes); $('#routeFilterCategory').addEventListener('change', renderRoutes);
  $('#addStepBtn').onclick = ()=>addStepCard(); $('#newRouteBtn').onclick = clearBuilder; $('#previewBuilderBtn').onclick = previewBuilderMap;
  $('#routeForm').addEventListener('submit', e=>{ e.preventDefault(); const route = collectRouteForm(); if(!route.title) return alert('Skriv tittel.'); if(!route.steps.length) return alert('Legg til minst ett stopp.'); const i = state.routes.findIndex(r=>r.id===route.id); if(i>=0) state.routes[i]=route; else state.routes.unshift(route); saveState(); switchView('routes'); });
  $('#fillTemplateBtn').onclick = ()=>{ const key = prompt('Skriv: date, birthday eller pub', 'date'); if(!key) return; const normalized = key.toLowerCase().startsWith('birth') ? 'birthday' : key.toLowerCase(); const t = makeTemplate(normalized); if(!t) return alert('Ukjent template.'); clearBuilder(); $('#routeId').value=t.id; $('#routeTitle').value=t.title; $('#routeCategory').value=t.category; $('#routeDescription').value=t.description; $('#routeCity').value=t.city; $('#routeDifficulty').value=t.difficulty; $('#routeDuration').value=t.duration; $('#routeMood').value=t.mood; $('#stepsContainer').innerHTML=''; t.steps.forEach(addStepCard); previewBuilderMap(); };
  $('#templateDateBtn').onclick = ()=>loadTemplateToBuilder('date'); $('#templateBirthdayBtn').onclick = ()=>loadTemplateToBuilder('birthday'); $('#templatePubBtn').onclick = ()=>loadTemplateToBuilder('pub');
  $('#randomPromptBtn').onclick = ()=>{ const prompts = ['Lag en løype rundt tre steder dere har vært før.','Start med kaffe, legg inn et minne i midten og avslutt med utsikt.','Bygg bursdagsløype med én gave, én quiz og én finale.','Lag en pub-runde med lagbilde på hvert stopp.']; $('#promptCard').textContent = prompts[Math.floor(Math.random()*prompts.length)]; };
  $('#startRouteBtn').onclick = startRoute; $('#nextStepBtn').onclick = nextStep; $('#revealHintBtn').onclick = revealHint; $('#completeRouteBtn').onclick = completeRoute; $('#resetPlayBtn').onclick = resetPlay; $('#playRouteSelect').addEventListener('change', ()=>{ currentPlay.routeId=$('#playRouteSelect').value; updatePlayMap(false); });
  $('#momentForm').addEventListener('submit', e=>{ e.preventDefault(); const moment = { id: $('#momentId').value || uid('moment'), title: $('#momentTitle').value.trim(), date: $('#momentDate').value, person: $('#momentPerson').value.trim(), place: $('#momentPlace').value.trim(), story: $('#momentStory').value.trim() }; if(!moment.title) return alert('Skriv tittel på minnet.'); const i=state.moments.findIndex(m=>m.id===moment.id); if(i>=0) state.moments[i]=moment; else state.moments.push(moment); $('#momentForm').reset(); $('#momentId').value=''; saveState(); });
  $('#useMomentInBuilderBtn').onclick = ()=>{ const last = state.moments.at(-1); if(!last) return alert('Legg inn et minne først.'); switchView('builder'); $('#routeTitle').value = last.title; $('#routeDescription').value = last.story; $('#routeCity').value = last.place; $('#routeMood').value = 'Nostalgisk'; };
  $('#reminderForm').addEventListener('submit', e=>{ e.preventDefault(); const reminder = { id: $('#reminderId').value || uid('rem'), title: $('#reminderTitle').value.trim(), date: $('#reminderDate').value, note: $('#reminderNote').value.trim() }; if(!reminder.title || !reminder.date) return alert('Skriv tittel og dato.'); const i=state.reminders.findIndex(r=>r.id===reminder.id); if(i>=0) state.reminders[i]=reminder; else state.reminders.push(reminder); $('#reminderForm').reset(); $('#reminderId').value=''; saveState(); });
  $('#exportAllBtn').onclick = ()=>download('memorytrail_v11_data.json', JSON.stringify(state,null,2));
  $('#copyAllStateBtn').onclick = ()=>copyText(encodeData({type:'full_state', payload: state}), 'All app-data kopiert som kode.');
  $('#exportSingleRouteBtn').onclick = ()=>{ const route = collectRouteForm(); if(!route.title) return alert('Bygg eller åpne en løype først.'); copyText(encodeData({type:'single_route', payload: route}), 'Løypekode kopiert.'); };
  $('#importShareCodeBtn').onclick = ()=>{ try { const data = decodeData($('#shareCodeArea').value); if(data.type==='single_route'){ state.routes.unshift({ ...data.payload, id: uid('route'), steps:(data.payload.steps||[]).map((s,i)=>({...s,id:uid('step'),order:i+1})) }); } else if(data.type==='full_state'){ Object.assign(state, data.payload); } else { throw new Error('Ukjent kode'); } saveState(); alert('Importert.'); } catch { alert('Kunne ikke lese koden.'); } };
  $('#importFile').addEventListener('change', e=>{ const file=e.target.files?.[0]; if(!file) return; const reader=new FileReader(); reader.onload = ()=>{ try { const data=JSON.parse(reader.result); Object.assign(state, {...defaultState, ...data}); saveState(); alert('JSON importert.'); } catch { alert('Ugyldig JSON-fil.'); } }; reader.readAsText(file); });
}
function loadTemplateToBuilder(kind){ const t = makeTemplate(kind); switchView('builder'); clearBuilder(); $('#routeId').value=t.id; $('#routeTitle').value=t.title; $('#routeCategory').value=t.category; $('#routeDescription').value=t.description; $('#routeCity').value=t.city; $('#routeDifficulty').value=t.difficulty; $('#routeDuration').value=t.duration; $('#routeMood').value=t.mood; $('#stepsContainer').innerHTML=''; t.steps.forEach(addStepCard); previewBuilderMap(); }
function renderAll(){ renderStats(); renderUpcomingReminders(); renderMoments(); renderRoutes(); renderScores(); updatePlayMap(false); }

initMaps(); bindEvents(); clearBuilder(); renderAll();
