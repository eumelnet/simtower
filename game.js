import {TowerSim, TILE_COSTS as cost, TILE_WIDTHS as width, getTileStarRequirement as stars, GROUND_Y as ground} from './sim.js';

const $ = selector => document.querySelector(selector);
const canvas = $('canvas'), ctx = canvas.getContext('2d');
const images = {}, sounds = {};
const labels = {
  inspect:'Info / Miete', pan:'Verschieben', remove:'Abriss', lobby:'Lobby', floor:'Boden',
  office:'Büro', condo:'Wohnung', fastFood:'Imbiss', stairs:'Treppe', elevator:'Aufzug',
  hotelSingle:'Einzelzimmer', hotelTwin:'Doppelzimmer', hotelSuite:'Suite', security:'Sicherheit',
  housekeeping:'Reinigung', elevatorService:'Service-Lift', escalator:'Rolltreppe', restaurant:'Restaurant',
  retail:'Laden', parking:'Parkplatz', parkingRamp:'Parkrampe', medical:'Klinik', recyclingCenter:'Recycling',
  cinema:'Kino', partyHall:'Festsaal', elevatorExpress:'Expresslift', metro:'U-Bahn', cathedral:'Kathedrale'
};
const messages = {
  'Insufficient funds':'Nicht genug Geld.', 'Cell already occupied':'Der Platz ist belegt.',
  'No support':'Es fehlt eine tragende Etage. Baue zuerst die Lobby im EG.',
  'Cell is empty':'Hier steht nichts.', 'Out of bounds':'Außerhalb des Baugrundstücks.',
  'Cell already has an overlay':'An dieser Stelle gibt es schon eine Verbindung.',
  'This tile cannot be placed underground':'Das geht nur oberirdisch.',
  'Stairs require a base tile on the floor above':'Baue erst die Etage darüber.',
  'Stairs require a base tile':'Die Treppe braucht acht zusammenhängende Felder.',
  'Elevator requires a base tile or support':'Beginne den Aufzug auf einer vorhandenen Etage.'
};
const cash = value => '$' + value.toLocaleString('de-DE');
const floorName = y => y === ground ? 'EG' : y > ground ? `B${y-ground}` : `${ground-y}. OG`;
const say = text => $('output').textContent = text;
const elevator = key => key.startsWith('elevator');
const slot = 'simtower.web.v1';
let sim, cells, tool, pointer, drag, zoom = 1.6, cx = 187, cy = ground-3;
let paused = false, muted = false, day, tick, dirty, playing = false;

function sound(id) {
  if (muted || !sounds[id]) return;
  const effect = new Audio(sounds[id]);
  effect.volume = 0.4;
  effect.play().catch(() => {});
}

async function init(data) {
  if (!data.images?.['8100'] || !data.images.lobby || !data.sounds) throw Error('Ungültige Ressourcendatei');
  await Promise.all(Object.entries(data.images).map(async ([id, url]) => {
    if (!url.startsWith('data:image/png;base64,')) throw Error('PNG erwartet');
    const image = new Image();
    image.src = url;
    await image.decode();
    images[id] = image;
  }));
  for (const [id,url] of Object.entries(data.sounds)) if (url.startsWith('data:audio/wav;base64,')) sounds[id] = url;
  $('#title').src = images['8100'].src;
  $('#title').hidden = $('#start').hidden = false;
  $('#file').hidden = true;
  $('#status').textContent = 'Wähle einen leeren Bauplatz oder erkunde einen kleinen Turm mit Mietern.';
  try { $('#continue').hidden = !localStorage.getItem(slot); } catch { $('#continue').hidden = true; }
}

function manual(error) {
  $('#status').textContent = `${error.message} · Bitte die mit import_game.py erstellte simtower.json wählen.`;
  $('#file').hidden = false;
}
$('#file').onchange = async e => {
  try { await init(JSON.parse(await e.target.files[0].text())); } catch (error) { manual(error); }
};
fetch('data/simtower.json').then(r => {
  if (!r.ok) throw Error('Keine CD-Daten auf dem Server');
  return r.json();
}).then(init).catch(manual);

function choose(id) {
  tool = id;
  for (const button of $('#tools').children) button.ariaPressed = String(button.dataset.tool === id);
  canvas.style.cursor = id === 'pan' ? 'grab' : 'crosshair';
  const tips = {lobby:'Ziehe im markierten EG eine breite Lobby auf. Ein Büro braucht 9 Felder.',
    floor:'Ziehe waagerecht über einer bestehenden Etage. Räume ersetzen den Boden.',
    stairs:'Baue Treppen auf der unteren der beiden verbundenen Etagen.',
    inspect:'Klicke auf einen Raum oder Aufzug, um ihn zu verwalten.',
    remove:'Klicke zum Abreißen. Verkehrswege werden zuerst entfernt.', pan:'Zum Verschieben ziehen. Mit dem Mausrad zoomen.'};
  say(tips[id] || (elevator(id) ? 'Ziehe vom EG senkrecht nach oben. Zum Verlängern direkt am Schacht ansetzen.' : `${labels[id]} · ${width[id]} Felder · ${cash(cost[id])}`));
}

function tools() {
  $('#tools').replaceChildren();
  for (const [id,label] of Object.entries(labels)) {
    const button = document.createElement('button');
    button.dataset.tool = id;
    button.disabled = stars(id) > sim.starCount;
    button.textContent = label;
    const price = document.createElement('span');
    price.textContent = button.disabled ? `${stars(id)} ★` : cost[id] ? (cost[id] >= 1000 ? `${cost[id]/1000}k` : cost[id]) : '';
    button.append(price);
    button.onclick = () => choose(id);
    $('#tools').append(button);
  }
}

function place(tileType,x,y) { return sim.submitCommand({type:'place_tile',tileType,x,y}); }
function example() {
  for (let x=157;x<217;x++) place('lobby',x,ground);
  for (let y=108;y>=106;y--) {
    for (let x=157;x<217;x++) place('floor',x,y);
    for (const x of [157,166,175,199,208]) place('office',x,y);
  }
  place('fastFood',157,105);
  place('condo',173,105);
  place('condo',189,105);
  place('office',205,105);
  for (let y=109;y>=105;y--) place('elevator',188,y);
  for (let y=109;y>=107;y--) place('stairs',192,y);
  for (let i=0;i<380;i++) sim.step();
}

function start(mode) {
  try {
    if (mode === 'load') {
      const saved = localStorage.getItem(slot);
      if (!saved) throw Error('Kein Spielstand gefunden.');
      sim = TowerSim.fromSnapshot(JSON.parse(saved));
    } else {
      sim = TowerSim.create('local','SimTower','perfect-parity');
      if (mode === 'sample') example();
    }
    ({dayCounter:day,dayTick:tick} = sim.saveState().time);
    cells = sim.cellsToArray().filter(c=>c.isAnchor);
    playing = true;
    dirty = false;
    $('#launch').hidden = true;
    $('#play').hidden = false;
    setPause(false);
    tools();
    choose(mode === 'new' ? 'lobby' : 'inspect');
    center();
    resize();
    updateStats();
  } catch (e) { alert(e.message); }
}
function save() {
  try {
    localStorage.setItem(slot, JSON.stringify(sim.saveState()));
    dirty = false;
    $('#continue').hidden = false;
    say('Turm in diesem Browser gespeichert.');
  } catch { say('Speichern fehlgeschlagen. Prüfe den verfügbaren Browserspeicher.'); }
}
$('#save').onclick = save;
$('#load').onclick = () => { if (!dirty || confirm('Aktuellen Turm durch Spielstand ersetzen?')) start('load'); };
$('#continue').onclick = () => start('load');
$('#new').onclick = () => start('new');
$('#sample').onclick = () => start('sample');
$('#home').onclick = () => {
  if (dirty && !confirm('Ohne weiteres Speichern zum Startmenü?')) return;
  playing = false;
  $('#play').hidden = true;
  $('#launch').hidden = false;
  $('#stats').hidden = true;
};
// Keep a deliberate manual save intact when trying a different layout.
window.addEventListener('beforeunload', e => {
  if (playing && dirty) { e.preventDefault(); e.returnValue = ''; }
});
function setPause(value) { paused=value; $('#pause').textContent=paused?'Weiter':'Pause'; }
$('#pause').onclick = () => setPause(!paused);
$('#sound').onclick = () => { muted=!muted; $('#sound').textContent=muted?'Ton an':'Ton aus'; };
$('#full').onclick = () => document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen();
$('#full').hidden = !document.fullscreenEnabled;

function dialog(title, details, actions=[]) {
  $('#heading').textContent = title;
  $('#details').textContent = details;
  $('#actions').replaceChildren();
  for (const [label, action] of actions) {
    const button = document.createElement('button');
    button.textContent = label;
    button.onclick = () => { $('dialog').close(); action(); };
    $('#actions').append(button);
  }
  $('dialog').showModal();
}
$('#close').onclick = () => $('dialog').close();
$('#help').onclick = () => dialog('Der erste Turm',`1. Im EG mit der Maus 40 bis 60 Felder Lobby ziehen.\n2. Büros oder Wohnungen direkt darüber setzen. Freie Flächen mit Boden schließen.\n3. Mit dem Aufzug vom EG bis zur obersten Etage ziehen. Treppen verbinden jeweils zwei Etagen.\n4. Mit „Info / Miete“ Preise und Aufzugshalte einstellen.\n\nNeue Sterne schalten Werkzeuge frei. Ab 300 Personen gibt es den zweiten Stern. Für den dritten brauchst du 1.000 Personen und Sicherheit.\n\nPfeiltasten: verschieben · Esc: Info · Leertaste: Pause · Strg+S: speichern`);

function refresh() {
  cells = sim.cellsToArray().filter(c=>c.isAnchor);
  dirty = true;
  updateStats();
}
function inspect(x,y) {
  const {tileType,objectInfo:o,carrierInfo:c} = sim.queryCell(x,y);
  const actions=[];
  const send = cmd => {
    const r = sim.submitCommand({x,y,...cmd});
    say(r.accepted ? 'Einstellung übernommen.' : messages[r.reason] || r.reason);
    refresh();
  };
  let text = floorName(y);
  if (c) {
    text += ` · ${c.carCount} von ${c.maxCars} Kabinen\nHaltestellen: ${c.servedFloors.map(f=>floorName(sim.height-1-f)).join(', ')}`;
    actions.push(['Kabine hinzufügen',()=>send({type:'add_elevator_car',x:c.column})],['Kabine entfernen',()=>send({type:'remove_elevator_car',x:c.column})],['Halt umschalten',()=>send({type:'toggle_elevator_floor_stop',x:c.column,floor:sim.height-1-y})]);
  } else if (o) {
    text += ` · ${o.evalScore>=0?'Bewertung: '+o.evalScore:'Noch keine Bewertung'}`;
    if (['office','condo','retail','restaurant','fastFood','hotelSingle','hotelTwin','hotelSuite'].includes(tileType)) {
      text += `\nPreisstufe ${o.rentLevel+1} von 4`;
      for (let i=0;i<4;i++) actions.push([`Stufe ${i+1}`,()=>send({type:'set_rent_level',rentLevel:i})]);
    }
    if (tileType === 'cinema') for (const pool of ['classic','new']) actions.push([pool==='new'?'Premiere':'Klassiker',()=>send({type:'set_cinema_movie_pool',pool})]);
  }
  if (tileType==='empty' && !c) { say(`${text} · Freie Fläche`); return; }
  sound({office:'85a8',condo:'8628',fastFood:'8569',restaurant:'8568'}[tileType]);
  dialog(c?'Aufzug':labels[tileType] || tileType,text,actions);
}

function updateStats() {
  $('#stats').hidden = false;
  $('#cash').textContent=cash(sim.cash);
  $('#pop').textContent=`${sim.currentPopulation} Personen`;
  $('#stars').textContent=sim.starCount===6?'TOWER':'★'.repeat(sim.starCount);
  const hours=[7,12,12.5,13,17,21,25,31], part=Math.floor(tick/400);
  const minutes=Math.floor((hours[part]+(hours[part+1]-hours[part])*(tick%400)/(part===6?200:400))*60);
  $('time').textContent=`Tag ${day+1} · ${String(Math.floor(minutes/60)%24).padStart(2,'0')}:${String(minutes%60).padStart(2,'0')}`;
}

function advance() {
  if (!playing || paused || document.hidden || $('dialog').open) return;
  try {
    let changed=false;
    for (let i=0;i<Number($('#speed').value);i++) {
      const result = sim.step();
      tick=(tick+1)%2600;
      if (tick===2300) day=(day+1)%11988;
      if (result.cellPatches.length) changed=true;
      for (const n of result.notifications) {
        if (n.kind==='star_advanced') { tools(); choose('inspect'); sound('a710'); say(`Glückwunsch! Dein Turm hat ${sim.starCount} Sterne.`); }
        else if (n.message) say(n.message);
      }
      if (result.prompts.length) {
        for (const p of result.prompts) sim.submitCommand({type:'prompt_response',promptId:p.promptId,accepted:confirm(p.message + (p.cost?' · '+cash(p.cost):''))});
        changed=true;
        break;
      }
    }
    dirty=true;
    if(changed) refresh(); else updateStats();
  } catch(e) { setPause(true); say(`Simulation angehalten: ${e.message}`); console.error(e); }
}
setInterval(advance, 50);

// World coordinates are in 8 × 36 pixel cells, y increases downwards.
const px = x => (x-cx)*8*zoom+canvas.width/2;
const py = y => (y-cy)*36*zoom+canvas.height/2;
function center() { cx=187; cy=ground-3; zoom=Math.max(.65,Math.min(2,canvas.clientWidth/630,canvas.clientHeight/320)); }
function resize() { canvas.width=canvas.clientWidth;canvas.height=canvas.clientHeight;ctx.imageSmoothingEnabled=false; }
new ResizeObserver(resize).observe(canvas);
function pan(dx,dy) { cx=Math.max(0,Math.min(sim.width,cx+dx));cy=Math.max(0,Math.min(sim.height,cy+dy)); }
function scale(factor) { zoom=Math.max(.35,Math.min(4,zoom*factor)); }
$('#center').onclick=center;
$('#plus').onclick=()=>scale(1.25);
$('#minus').onclick=()=>scale(.8);
canvas.onwheel=e=>{e.preventDefault();scale(e.deltaY<0?1.15:1/1.15);};
canvas.oncontextmenu=e=>e.preventDefault();
function cell(e) {
  const rect=canvas.getBoundingClientRect();
  return {x:Math.floor((e.clientX-rect.left-px(0))/(8*zoom)),y:Math.floor((e.clientY-rect.top-py(0))/(36*zoom))};
}
function selection() {
  const p=drag?.start || pointer;
  if (tool==='lobby'||tool==='floor') return {x:Math.min(p.x,pointer.x),y:p.y,w:1+Math.abs(p.x-pointer.x),h:1};
  if (elevator(tool)) return {x:p.x,y:Math.min(p.y,pointer.y),w:width[tool],h:1+Math.abs(p.y-pointer.y)};
  return {...pointer,w:width[tool]||1,h:1};
}
canvas.onpointerdown=e=>{
  canvas.setPointerCapture(e.pointerId);
  pointer=cell(e);
  drag={start:pointer,pan:tool==='pan'||e.button!==0};
};
canvas.onpointermove=e=>{
  if (drag?.pan) pan(-e.movementX/(8*zoom),-e.movementY/(36*zoom));
  pointer=cell(e);
};
canvas.onpointerleave=()=>{if(!drag)pointer=null;};
canvas.onpointercancel=()=>{drag=pointer=null;};
canvas.onpointerup=e=>{
  if (!drag) return;
  pointer=cell(e);
  const {x,y,w,h}=selection(), gesture=drag;
  drag=null;
  if (gesture.pan) return;
  if (tool==='inspect') return inspect(x,y);
  const before=sim.cash;
  let placed=0, reason='';
  const length=elevator(tool)?h:['floor','lobby'].includes(tool)?w:1;
  for (let i=0;i<length;i++) {
    const col=elevator(tool)?x:x+i;
    const row=elevator(tool)?gesture.start.y+Math.sign(pointer.y-gesture.start.y)*i:y;
    const result=tool==='remove'?sim.submitCommand({type:'remove_tile',x,y}):place(tool,col,row);
    if (result.accepted) placed++; else reason=result.reason;
  }
  refresh();
  sound(!placed?'9b5a':tool==='remove'?'9b5b':length>1?'9b59':'9b58');
  const explanation=reason.startsWith('Lobby only')?'Lobby nur im EG und auf ausgewählten höheren Etagen.':messages[reason]||reason;
  say((placed ? `${labels[tool]} · ${floorName(y)} · Kosten ${cash(before-sim.cash)}. `:'')+explanation);
};
window.onkeydown=e=>{
  if(!playing||$('dialog').open||e.target.tagName==='SELECT')return;
  const actions={ArrowUp:()=>pan(0,-1),ArrowDown:()=>pan(0,1),ArrowLeft:()=>pan(-4,0),ArrowRight:()=>pan(4,0),Escape:()=>choose('inspect'),Space:()=>setPause(!paused)};
  const run=e.ctrlKey&&e.code==='KeyS'?save:actions[e.code];
  if(run){e.preventDefault();run();}
};

function drawCell(c,night,phase) {
  const {x,y,tileType:t}=c, left=8*x, top=36*y, w=(width[t]||1)*8;
  const pic=(id,sx=0,sw=w,dy=12,h=24)=>ctx.drawImage(images[id],sx,0,sw,h,left,top+dy,w,h);
  if(t==='lobby') {pic('lobby',x%32*8,8,0,36);return;}
  if(elevator(t)){pic('87e8',0,32,0,36);return;}
  if(t==='stairs'||t==='escalator') {
    const frame=(phase%(t==='stairs'?7:8))*64;
    ctx.drawImage(images[t==='stairs'?'8968':'8aa8'],frame,0,64,24,left,top-24,64,24);
    pic(t==='stairs'?'89a8':'8ae8',frame,64,0,36);return;
  }
  ctx.fillStyle='#787d82';ctx.fillRect(left,top,w,36);
  ctx.fillStyle='#d2cabb';ctx.fillRect(left,top+4,w,31);
  if (t==='floor') return;
  if (t==='office') pic(c.evalActiveFlag? (x%2?'85a9':'85aa'):'85ab',night?72:0);
  else if(t==='condo') pic(!c.evalActiveFlag?'862b':night?'862a':'8628');
  else if(t==='fastFood'||t==='restaurant') pic(t==='fastFood'?'86e8':'8568',night?0:w);
  else if(t==='retail') pic('8668',c.evalActiveFlag?96:0);
  else if(t==='parking') pic('86a8');
  else if(t==='recyclingCenter'||t.startsWith('recyclingCenter')) pic('88e8',0,200,0,36);
  else if(t==='cathedral'||t==='metro'||t==='cinema'||t==='partyHall') {
    const rows={cathedral:['8de8','8da8','8d68','8d28','8ce8'],metro:['8ba9','8be9','8c29'],cinema:['8868','88a8'],partyHall:['8b28','8b68']}[t];
    rows.forEach((key,i)=>ctx.drawImage(images[key],0,0,w,images[key].height,left,top+36*i,w,36));
  }
  else {
    const id={hotelSingle:'84a8',hotelTwin:'84e8',hotelSuite:'8528',security:'8768',housekeeping:'87a8',medical:'8728',parkingRamp:'8ee8'}[t];
    if(id)pic(id);else{ctx.fillStyle='#394452';ctx.fillText(labels[t]||t,left+2,top+22);}
  }
}
function draw() {
  if (!playing) return;
  const W=canvas.width,H=canvas.height,night=tick>=2000;
  const sky=ctx.createLinearGradient(0,0,0,H);
  sky.addColorStop(0,night?'#182744':'#76b9e2');sky.addColorStop(1,night?'#636888':'#e5f4fa');
  ctx.fillStyle=sky;ctx.fillRect(0,0,W,H);
  const street=py(ground+1);
  ctx.globalAlpha=night?.26:.52;
  for(let x=-((cx*3*zoom)%(96*zoom));x<W;x+=96*zoom)ctx.drawImage(images['8389'],x,street-55*zoom,96*zoom,55*zoom);
  ctx.globalAlpha=1;
  ctx.fillStyle='#604d41';ctx.fillRect(0,street,W,H+Math.abs(street));
  ctx.fillStyle='#ffc364';ctx.fillRect(0,street,W,3);
  ctx.fillStyle='#ffffff28';ctx.fillRect(px(0),py(ground),sim.width*8*zoom,36*zoom);
  for(let y=0;y<sim.height;y++) {
    const top=py(y); if(top<-36*zoom||top>H)continue;
    ctx.fillStyle='#25496833';ctx.fillRect(0,top,W,1);
    ctx.fillStyle=y===ground?'#94481e':'#1e344ad9';ctx.fillRect(0,top,36,36*zoom-1);
    ctx.fillStyle='white';ctx.font='12px monospace';ctx.fillText(y===ground?'EG':ground-y,5,top+18*zoom+4);
  }
  ctx.save();ctx.translate(px(0),py(0));ctx.scale(zoom,zoom);
  const phase=Math.floor(sim.simTime/4);
  for(const c of cells) if(py(c.y)>-180*zoom && py(c.y)<H+30*zoom && px(c.x)<W && px(c.x)>-260*zoom)drawCell(c,night,phase);
  for(const car of sim.carriersToArray())if(car.active)ctx.drawImage(images['8428'],8*car.column,36*(sim.height-1-car.currentFloor));
  const lobby=cells.find(c=>c.y===ground&&c.tileType==='lobby');
  if(lobby){
    const length=cells.filter(c=>c.tileType==='lobby'&&c.y===ground).length*8;
    if(length>=112)ctx.drawImage(images['83e9'],8*lobby.x,36*ground);
    for(let i=0;i<Math.min(22,sim.currentPopulation/4);i++){
      const pos=(i*49+phase*(1+i%3))%(2*length);
      ctx.drawImage(images['82bc'],(phase+i)%6*8,0,8,24,lobby.x*8+Math.abs(length-pos),36*ground+12,8,24);
    }
  }
  if(pointer && !drag?.pan && tool!=='pan'){
    const {x,y,w,h}=selection();
    ctx.fillStyle=tool==='remove'?'#ef574b88':'#ffe15a77';ctx.fillRect(8*x,36*y,8*w,36*h);
    ctx.strokeStyle='#fff';ctx.lineWidth=1/zoom;ctx.strokeRect(8*x,36*y,8*w,36*h);
    $('#coords').textContent=`${floorName(y)} · ${labels[tool]} · ${w} × ${h}`;
  }else $('#coords').textContent='';
  ctx.restore();
}
setInterval(draw, 1000/25);
