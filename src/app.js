(function(){
'use strict';
var S = BSSolver, V = BSVin;
var STORE_KEY = 'onsitepass.bsmTarget.vehicles.v1';   // key kept so earlier saved vehicles still load
var UNIT_KEY = 'onsitepass.bsmTarget.unit';
var SCHEMA = 'onsitepass.bsm-target.v2';
var DEF_LEN = 4900, DEF_WID = 1850;                    // generic sedan size for the drawing
var SLIDER = { a:{min:1,max:89,step:0.1}, hypMm:{min:0,max:6000} };
var FIELDS = [
  {k:'a',    nm:'Angle from SI', sub:'at A, from centerline', len:false, c:'#777'},
  {k:'hyp',  nm:'Distance to Target', sub:'A\u2192D, tape check', len:true, c:'var(--hyp)'},
  {k:'rear', nm:'Centerline leg', sub:'A\u2192E, along centerline (X)', len:true, c:'var(--rear)'},
  {k:'side', nm:'Side leg', sub:'E\u2192D, square out (Y)', len:true, c:'var(--side)'},
  {k:'b',    nm:'Other angle', sub:'at D (90\u00b0 \u2212 a)', len:false, c:'#999'}
];
var SL_KEYS=['a','hyp'];
var state = { unit:'mm', mode:'rear', given:[], entered:{}, vehId:'', result:null, drag:null, decoded:null, fromVeh:false,
  split:false, R:{given:[], entered:{}, result:null} };   // split: "Different left / right"; R: right side (left lives on state)   // fromVeh: angle/distance came from a saved vehicle and are unedited
var vehicles = [];
var CAR_URL = '';

function $(id){return document.getElementById(id);}
function esc(s){return String(s==null?'':s).replace(/[&<>"']/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c];});}
function toast(t){var e=$('toast');e.textContent=t;e.style.display='block';clearTimeout(toast.t);toast.t=setTimeout(function(){e.style.display='none';},3200);}
function num(v){ if(v===''||v==null) return undefined; var n=Number(v); return isFinite(n)?n:undefined; }
function showMsg(el, kind, text){ el.className = text? 'msg '+kind : 'msg'; el.textContent = text||''; }

/* ---------- vehicle records (SMS-style snake_case; see docs/sms-integration.md) ---------- */
function normalize(v){
  if(!v||typeof v!=='object') return null;
  var o={
    id: v.id, vin: v.vin? V.validate(v.vin).vin : '',
    vehicle_year: num(v.vehicle_year!=null?v.vehicle_year:v.year) || (v.vehicle_year||''),
    vehicle_make: v.vehicle_make||v.make||'', vehicle_model: v.vehicle_model||v.model||'',
    trim: v.trim||'', body_class: v.body_class||'', drive_type: v.drive_type||'', engine: v.engine||'', fuel: v.fuel||'',
    decode_source: v.decode_source||'',
    procedure: v.procedure||v.system||'',
    setup_location: v.setup_location==='front'?'front':'rear',
    angle_deg: num(v.angle_deg!=null?v.angle_deg:v.angleDeg),
    distance_mm: num(v.distance_mm!=null?v.distance_mm:v.hypMm),
    side_mode: v.side_mode==='per_side'?'per_side':'mirrored',   // older saves have no side_mode: mirrored
    angle_right_deg: undefined, distance_right_mm: undefined,
    reflector_height_mm: num(v.reflector_height_mm!=null?v.reflector_height_mm:v.reflectorHeightMm),
    reference_point: v.reference_point||v.referencePoint||'',
    vehicle_length_mm: num(v.vehicle_length_mm!=null?v.vehicle_length_mm:v.vehicleLengthMm),
    vehicle_width_mm: num(v.vehicle_width_mm!=null?v.vehicle_width_mm:v.vehicleWidthMm),
    inspection_area: null, notes: v.notes||'', name: v.name||'',
    created_at: v.created_at||'', updated_at: v.updated_at||''
  };
  if(o.side_mode==='per_side'){ o.angle_right_deg=num(v.angle_right_deg); o.distance_right_mm=num(v.distance_right_mm); }
  var ia=v.inspection_area||v.inspectionArea;
  if(ia){ var w=num(ia.width_mm!=null?ia.width_mm:ia.widthMm), inn=num(ia.into_vehicle_mm!=null?ia.into_vehicle_mm:ia.forwardOfBumperMm), aw=num(ia.away_mm!=null?ia.away_mm:ia.rearOfBumperMm);
    if(w&&aw) o.inspection_area={width_mm:w, into_vehicle_mm:inn||0, away_mm:aw}; }
  if(!o.name) o.name=ymm(o)||o.vin||'Vehicle';
  return o;
}
/* Same as the SMS job list (src/components/Jobs.jsx, JobHistorySearch.jsx): [year, make, model].filter(Boolean).join(' '), make via cleanVehicleMake */
function smsYmm(v){ return [v.vehicle_year,v.vehicle_make,v.vehicle_model].filter(Boolean).join(' '); }
function ymm(v){ return [v.vehicle_year,v.vehicle_make,v.vehicle_model,v.trim].filter(function(x){return x!==''&&x!=null;}).join(' '); }
function validVehicle(v){
  if(!v) return 'not an object';
  if(!(v.angle_deg>0&&v.angle_deg<90)) return 'angle must be between 0 and 90\u00b0';
  if(!(v.distance_mm>0)) return 'Distance to Target must be more than 0 mm';
  if(v.side_mode==='per_side'){
    if(!(v.angle_right_deg>0&&v.angle_right_deg<90)) return 'right side angle must be between 0 and 90\u00b0';
    if(!(v.distance_right_mm>0)) return 'right side Distance to Target must be more than 0 mm';
  }
  if(!ymm(v)&&!v.vin&&!v.name) return 'enter a VIN or the Year / Make / Model';
  return null;
}
function loadStored(){ try{ var j=JSON.parse(localStorage.getItem(STORE_KEY)||'null'); return ((j&&j.vehicles)||[]).map(normalize).filter(Boolean); }catch(e){ return []; } }
function saveStored(list){ try{ localStorage.setItem(STORE_KEY, JSON.stringify({schema:SCHEMA, vehicles:list})); return true; }catch(e){ toast('Could not save in this browser (storage blocked). Use Export JSON.'); return false; } }
function mergeVehicles(){
  var map={}, order=[];
  (BUILTIN_DATA.vehicles||[]).map(normalize).forEach(function(v){ map[v.id]=v; order.push(v.id); });
  loadStored().forEach(function(v){ if(!v.id) return; if(!map[v.id]) order.push(v.id); map[v.id]=v; });
  vehicles=order.map(function(id){return map[id];}).filter(function(v){return v&&!v.deleted;});
}
function curVeh(){ for(var i=0;i<vehicles.length;i++) if(vehicles[i].id===state.vehId) return vehicles[i]; return null; }
function fillVehSel(){
  var s=$('vehSel'); s.innerHTML='<option value="">\u2014 No saved vehicle \u2014</option>';
  vehicles.forEach(function(v){ var o=document.createElement('option'); o.value=v.id; o.textContent=v.name+(v.vin?' \u00b7 '+v.vin.slice(-8):''); s.appendChild(o); });
  s.value=state.vehId||''; $('btnEdit').disabled=!state.vehId; $('btnPreset').disabled=!state.vehId;
}
function newId(v){ var base=(v.vin||ymm(v)||'vehicle').toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'').slice(0,60)||'vehicle', id=base, n=2; while(vehicles.some(function(x){return x.id===id;})) id=base+'-'+(n++); return id; }

/* ---------- formatting ---------- */
function fmtLen(mm, unit){
  if(unit==='mm') return (Math.round(mm*10)/10).toFixed(Math.abs(mm-Math.round(mm))<0.05?0:1);
  if(unit==='m') return (mm/1000).toFixed(3);
  if(unit==='in') return (mm/25.4).toFixed(2);
  return S.fmtFtIn(mm);
}
function fmtAng(d){ return (Math.round(d*100)/100).toFixed(2).replace(/\.?0+$/,'').replace(/^$/,'0'); }
function unitLabel(u){ return {mm:'mm',in:'in',m:'m',ftin:''}[u]; }
function lenTxt(mm){ return fmtLen(mm,state.unit)+(state.unit==='ftin'?'':' '+unitLabel(state.unit)); }
function both(mm){ return Math.round(mm)+' mm ('+S.fmtFtIn(mm)+')'; }
function W(){ var f=state.mode==='front'; return { front:f, bumper:f?'front':'rear', other:f?'rear':'front', dir:f?'forward':'back', beyond:f?'in front of':'behind' }; }

/* ---------- fields: one set mirrored to both sides, or LEFT + RIGHT when "Different left / right" is on ---------- */
function SD(s){ return s==='R'? state.R : state; }            // side data; the left (or mirrored) side lives on state itself
function PX(s){ return s==='R'? 'inR' : 'in'; }
function RID(s,k){ return (s==='R'?'rowR_':'row_')+k; }
function TID(s,k){ return (s==='R'?'tagR_':'tag_')+k; }
function SIDES(){ return state.split? ['L','R'] : ['L']; }
function sideName(s){ return state.split? (s==='R'?'Right ':'Left ') : ''; }
function fieldDef(k){ return FIELDS.filter(function(x){return x.k===k;})[0]; }
function sliderHtml(s,k){ var px=PX(s); return '<div class="slrow"><span>'+(k==='a'?'1\u00b0':'0')+'</span><input type="range" class="sl" id="'+px+'_sl_'+k+'" aria-label="'+sideName(s)+fieldDef(k).nm+' slider"><span id="'+px+'_slmax_'+k+'">'+(k==='a'?'89\u00b0':'')+'</span></div>'; }
function buildFields(){
  var row=function(f,s){ var px=PX(s); return '<div class="fld" id="'+RID(s,f.k)+'"><div class="nm"><span class="sw" style="background:'+f.c+'"></span>'+f.nm+'<i>'+f.sub+'</i></div><div class="ins" id="'+px+'_ins_'+f.k+'"></div><div class="tag" id="'+TID(s,f.k)+'"></div>'+(SL_KEYS.indexOf(f.k)>=0?sliderHtml(s,f.k):'')+'</div>'; };
  var isOE=function(f){ return SL_KEYS.indexOf(f.k)>=0; }, isCalc=function(f){ return !isOE(f); };
  var block=function(pick, idp){
    if(!state.split) return FIELDS.filter(pick).map(function(f){ return row(f,'L'); }).join('');
    return '<div class="sides">'+['L','R'].map(function(s){ return '<div class="sidecard" id="'+idp+s+'"><div class="sidettl">'+(s==='L'?'Left':'Right')+'</div>'+FIELDS.filter(pick).map(function(f){ return row(f,s); }).join('')+'</div>'; }).join('')+'</div>';
  };
  var h='<div class="primary" id="primary"><div class="phead"><div class="ptitle">From the OE procedure</div>'+
    '<label class="splitchk" title="Use when the OE procedure gives a different angle or distance for each side"><input type="checkbox" id="splitChk"'+(state.split?' checked':'')+'>Different left / right</label></div>'+block(isOE,'oe')+'</div>';
  h+='<div class="calcblk" id="calcBlock"><div class="ptitle">Calculated Values</div>'+block(isCalc,'calc')+'</div>';
  $('fields').innerHTML=h;
  var mn=document.querySelector('main'); if(mn) mn.classList.toggle('split', state.split);
  SIDES().forEach(function(s){ FIELDS.forEach(function(f){ renderInput(f,s); }); SL_KEYS.forEach(function(k){ bindSlider(s,k); }); });
  $('splitChk').addEventListener('change', function(){ setSplit(this.checked); });
  setSliderRanges();
}
function renderInput(f,s){
  var px=PX(s), box=$(px+'_ins_'+f.k), u=state.unit, id=px+'_'+f.k, nm=sideName(s)+f.nm;
  if(f.len && u==='ftin'){
    box.innerHTML='<input class="ft" id="'+id+'_ft" inputmode="numeric" aria-label="'+nm+' feet"><span class="u">ft</span><input class="ftin" id="'+id+'_in" inputmode="decimal" aria-label="'+nm+' inches"><span class="u">in</span>';
  } else {
    box.innerHTML='<input id="'+id+'" inputmode="decimal" aria-label="'+nm+'"><span class="u">'+(f.len?unitLabel(u):'\u00b0')+'</span>';
  }
  box.querySelectorAll('input').forEach(function(inp){
    inp.addEventListener('input', function(){ onEdit(f,s); });
    inp.addEventListener('focus', function(){ inp.select(); });
  });
}
function readField(f,s){
  var u=state.unit, id=PX(s)+'_'+f.k;
  if(f.len && u==='ftin'){
    var fs=$(id+'_ft').value.trim(), is=$(id+'_in').value.trim();
    if(fs===''&&is==='') return {empty:true};
    var ft = fs===''?0:S.parseNum(fs), inch=S.parseInches(is);
    if(!isFinite(ft)||!isFinite(inch)||ft<0) return {bad:true};
    return {mm:(ft*12+inch)*25.4};
  }
  var t=$(id).value.trim();
  if(t==='') return {empty:true};
  var v;
  if(f.len && u==='in') v=S.parseInches(t); else v=S.parseNum(t);
  if(!isFinite(v)) return {bad:true};
  return {mm: f.len? S.toMm(v,u) : v};
}
function writeField(f, val, s){
  var u=state.unit, id=PX(s)+'_'+f.k;
  if(f.len && u==='ftin'){
    var ftEl=$(id+'_ft'), inEl=$(id+'_in');
    if(val==null){ ftEl.value=''; inEl.value=''; return; }
    var t=S.fmtFtIn(val); var m=t.match(/^(-?\d+)' (.*)"$/);
    ftEl.value=m[1]; inEl.value=m[2].replace('-',' ');
    return;
  }
  var el=$(id);
  if(val==null){ el.value=''; return; }
  el.value = f.len? fmtLen(val,u) : fmtAng(val);
}
var badField=null;   // {s, k} of a box holding text that isn't a number
function addGiven(d,k){ if(d.given.indexOf(k)<0){ d.given.push(k); if(d.given.length>2){ delete d.entered[d.given.shift()]; } } }
function onEdit(f,s){
  state.fromVeh=false;
  var d=SD(s), r=readField(f,s);
  badField=null;
  if(r.empty){ d.given=d.given.filter(function(k){return k!==f.k;}); delete d.entered[f.k]; }
  else if(r.bad){ badField={s:s,k:f.k}; addGiven(d,f.k); d.entered[f.k]=NaN; }
  else { addGiven(d,f.k); d.entered[f.k]=r.mm; }
  compute({s:s,k:f.k});
}
/* Left/right split on or off. On: the right side starts as a copy. Off: back to one mirrored set (the left side), after a confirm if they differ. */
function sidesDiffer(){
  var a=state.result&&state.result.ok?state.result.values:null, b=state.R.result&&state.R.result.ok?state.R.result.values:null;
  if(a&&b) return Math.abs(a.a-b.a)>1e-6 || Math.abs(a.hyp-b.hyp)>1e-3;
  return JSON.stringify([state.given,state.entered])!==JSON.stringify([state.R.given,state.R.entered]) && state.R.given.length>0;
}
function setSplit(on){
  on=!!on; if(on===state.split) return;
  if(on) state.R={given:state.given.slice(), entered:Object.assign({},state.entered), result:null};
  else if(sidesDiffer() && !confirm('Left and right values are different. Use the LEFT side values for both sides?')){ $('splitChk').checked=true; return; }
  if(!on) state.R={given:[], entered:{}, result:null};
  state.split=on; badField=null; buildFields(); compute(null);
}

/* ---------- sliders ---------- */
function setSliderRanges(){
  var u=state.unit;
  SIDES().forEach(function(s){
    var px=PX(s), a=$(px+'_sl_a'), h=$(px+'_sl_hyp');
    a.min=SLIDER.a.min; a.max=SLIDER.a.max; a.step=SLIDER.a.step;
    h.min=0; h.max=S.fromMm(SLIDER.hypMm.max,u==='ftin'?'in':u);
    h.step = u==='mm'?1 : u==='m'?0.001 : 0.0625;
    $(px+'_slmax_hyp').textContent = u==='mm'?'6000': u==='m'?'6 m' : u==='in'?'236"':'19\' 8"';
  });
  syncSliders(null);
}
function syncSliders(skipEl){
  SIDES().forEach(function(s){
    var d=SD(s), res=d.result, x=res&&res.ok?res.values:null;
    var a = x? x.a : (isFinite(d.entered.a)?d.entered.a:null);
    var h = x? x.hyp : (isFinite(d.entered.hyp)?d.entered.hyp:null);
    var ea=$(PX(s)+'_sl_a'), eh=$(PX(s)+'_sl_hyp');
    if(ea&&ea!==skipEl) ea.value = a==null? 45 : Math.min(89,Math.max(1,a));
    if(eh&&eh!==skipEl) eh.value = h==null? 0 : S.fromMm(Math.min(SLIDER.hypMm.max,h), state.unit==='ftin'?'in':state.unit);
    if(ea) ea.style.opacity = a==null? .55 : 1; if(eh) eh.style.opacity = h==null? .55 : 1;
  });
}
var rafPending=false, slideEl=null;
function bindSlider(s,k){
  var el=$(PX(s)+'_sl_'+k);
  el.addEventListener('input', function(){ onSlide(s, k, el); });
  el.addEventListener('pointerdown', function(){ state.drag=k; });
  var end=function(){ if(state.drag){ state.drag=null; renderOutputs(false); } };
  el.addEventListener('change', end); el.addEventListener('pointerup', end); el.addEventListener('blur', end);
}
function onSlide(s, k, el){
  state.fromVeh=false;
  var d=SD(s), px=PX(s), res=d.result, x=res&&res.ok?res.values:null, unitL=state.unit==='ftin'?'in':state.unit;
  var a = x? x.a : (isFinite(d.entered.a)?d.entered.a:Number($(px+'_sl_a').value));
  var h = x? x.hyp : (isFinite(d.entered.hyp)?d.entered.hyp:S.toMm(Number($(px+'_sl_hyp').value), unitL));
  if(k==='a') a=Number(el.value); else h=S.toMm(Number(el.value), unitL);
  d.given=['a','hyp']; d.entered={a:a, hyp:h}; badField=null; slideEl=el;
  if(!rafPending){ rafPending=true; requestAnimationFrame(function(){ rafPending=false; compute(null,slideEl); }); }
}

/* ---------- compute + render (each side solved on its own) ---------- */
function compute(edit, slider){
  var msgs=[], kind='';
  if(!state.split) state.R.result=null;
  SIDES().forEach(function(s){
    var d=SD(s), g={}; d.given.forEach(function(k){ g[k]=d.entered[k]; });
    var res;
    if(badField && badField.s===s) res={ok:false,error:'That value isn\'t a number I can read. For inches use 6.5 or 6 1/2.'};
    else if(!d.given.length) res={ok:false,blank:true,error:''};
    else res=S.solve(g);
    d.result=res;
    FIELDS.forEach(function(f){
      var isG=d.given.indexOf(f.k)>=0, cls=isG?'given':'calc';
      $(RID(s,f.k)).className='fld '+cls;
      $(TID(s,f.k)).textContent = cls;
      if(edit && edit.s===s && edit.k===f.k) return;
      var val;
      if(isG){ if(badField && badField.s===s && badField.k===f.k) return; val=isFinite(d.entered[f.k])?d.entered[f.k]:null; }
      else val=res.ok? res.values[f.k] : null;
      writeField(f, val, s);
    });
    var pre=state.split? (s==='L'?'Left: ':'Right: ') : '';
    if(!res.ok && res.error){ msgs.push(pre+res.error); kind='err'; }
    else if(res.ok && res.warnings.length){ msgs.push(pre+res.warnings.join(' ')); if(!kind) kind='warn'; }
  });
  syncSliders(slider||null);
  showMsg($('msg'), msgs.length?kind:'', msgs.join(' '));
  renderOutputs(!!(slider||state.drag));
  saveHash();
}
function sideVals(){
  var xl=state.result&&state.result.ok? state.result.values : null;
  var xr=state.split? (state.R.result&&state.R.result.ok? state.R.result.values : null) : xl;
  return {L:xl, R:xr, split:state.split};
}
function renderOutputs(light){
  var v=curVeh(), xs=sideVals();
  $('diagram').innerHTML=diagramSvg(xs, v, false);
  layoutLabels();   // measure + fit + place the value cards on every redraw, drag included (same frame)
  if(light) return;   // while a slider is dragging, only the drawing (and the boxes) update
  $('printSheet').innerHTML=printHtml(xs, v);
}
function resultTable(x, v){
  var rows='<thead><tr><th></th><th>mm</th><th>inches</th><th>ft-in</th><th>m</th></tr></thead><tbody>';
  function lr(n,mm){ return '<tr><td>'+n+'</td><td>'+(mm==null?'\u2013':Math.round(mm))+'</td><td>'+(mm==null?'\u2013':S.fmtIn16(mm))+'</td><td>'+(mm==null?'\u2013':S.fmtFtIn(mm))+'</td><td>'+(mm==null?'\u2013':(mm/1000).toFixed(3))+'</td></tr>'; }
  rows+=lr('X along centerline (A\u2192E)', x&&x.rear)+lr('Y side leg (E\u2192D)', x&&x.side)+lr('Distance to Target (A\u2192D)', x&&x.hyp);
  if(v&&v.reflector_height_mm) rows+=lr('Reflector center height', v.reflector_height_mm);
  rows+='<tr><td>Angle from SI (at A)</td><td colspan="4">'+(x?fmtAng(x.a)+'\u00b0':'\u2013')+'</td></tr>';
  rows+='<tr><td>Angle at D</td><td colspan="4">'+(x?fmtAng(x.b)+'\u00b0':'\u2013')+'</td></tr>';
  return rows+'</tbody>';
}
/* Left / right table for the print sheet when the sides differ */
function resultTable2(xs, v){
  var L=xs.L, R=xs.R;
  var rows='<thead><tr><th></th><th>Left mm</th><th>Left ft-in</th><th>Right mm</th><th>Right ft-in</th></tr></thead><tbody>';
  function c(mm){ return '<td>'+(mm==null?'\u2013':Math.round(mm))+'</td><td>'+(mm==null?'\u2013':S.fmtFtIn(mm))+'</td>'; }
  function a(d){ return '<td colspan="2">'+(d==null?'\u2013':fmtAng(d)+'\u00b0')+'</td>'; }
  rows+='<tr><td>X along centerline (A\u2192E)</td>'+c(L&&L.rear)+c(R&&R.rear)+'</tr>';
  rows+='<tr><td>Y side leg (E\u2192D)</td>'+c(L&&L.side)+c(R&&R.side)+'</tr>';
  rows+='<tr><td>Distance to Target (A\u2192D)</td>'+c(L&&L.hyp)+c(R&&R.hyp)+'</tr>';
  if(v&&v.reflector_height_mm) rows+='<tr><td>Reflector center height</td>'+c(v.reflector_height_mm)+c(v.reflector_height_mm)+'</tr>';
  rows+='<tr><td>Angle from SI (at A)</td>'+a(L&&L.a)+a(R&&R.a)+'</tr>';
  rows+='<tr><td>Angle at D</td>'+a(L&&L.b)+a(R&&R.b)+'</tr>';
  return rows+'</tbody>';
}
/* Value text in a small raised card (light tint, gradient, soft shadow) so it reads over lines.
   html is already escaped (it may hold a subscript tspan); estLen is its character count for the first estimate. */
function cardLabel(cx, baseline, html, estLen, color, F, tint, data){
  var w=estLen*F*0.57+F*1.3, h=F*1.9, top=baseline-F*1.31;
  var da=''; for(var k in (data||{})) da+=' data-'+k+'="'+data[k]+'"';
  return '<g class="lblcard" filter="url(#lcShadow'+UID+')" data-f="'+F+'"'+da+'><rect x="'+(cx-w/2)+'" y="'+top+'" width="'+w+'" height="'+h+'" rx="'+(F*0.42)+'" fill="url(#lc_'+tint+UID+')" stroke="'+color+'" stroke-opacity="0.35" stroke-width="'+(F*0.06)+'"/>'+
    '<path d="M'+(cx-w/2+F*0.42)+' '+(top+F*0.07)+'H'+(cx+w/2-F*0.42)+'" stroke="#fff" stroke-opacity="0.9" stroke-width="'+(F*0.07)+'"/>'+
    '<text class="t" style="stroke:none" fill="'+color+'" x="'+cx+'" y="'+baseline+'" text-anchor="middle">'+html+'</text></g>';
}
/* letter with a small L / R subscript (only when the sides differ) */
function subL(letter, s){ return s? esc(letter)+'<tspan dy="0.3em" font-size="68%">'+s+'</tspan><tspan dy="-0.3em"></tspan>' : esc(letter); }
/* Live layout of the X / Y value cards in the on-screen drawing. Runs synchronously right after every redraw
   (typing, release AND each slider frame): measures the real text with getBBox, sizes each card to it, then
   picks, per side, the row that keeps the Y card clear of E, its label and the target at D. */
function layoutLabels(){
  var svg=document.querySelector('#diagram svg'); if(!svg) return;
  var gs=[].slice.call(svg.querySelectorAll('g.lblcard')); if(!gs.length) return;
  var F=Number(gs[0].getAttribute('data-f')), split=svg.getAttribute('data-split')==='1';
  var padX=F*0.65, padV=F*0.3, clearD=F*1.1;
  var bySg=function(role,sg){ return gs.filter(function(g){ return g.getAttribute('data-role')===role && Number(g.getAttribute('data-sg'))===sg; })[0]; };
  var eLbls=[].slice.call(svg.querySelectorAll('text.elbl'));
  var gapFor=function(sg){
    var lb=eLbls.filter(function(t){ var z=Number(t.getAttribute('data-sg')); return z===sg || (!split && sg>0); })[0];
    if(sg>0) return (lb? lb.getBBox().x+lb.getBBox().width : F*1.3)+F*0.35;
    return (lb? -lb.getBBox().x : F*0.35)+F*0.35;
  };
  var fit={}, wY={};
  [-1,1].forEach(function(sg){
    var g=bySg('y',sg); if(!g) return;
    var side=Number(g.getAttribute('data-side')), gap=gapFor(sg);
    wY[sg]=g.querySelector('text').getBBox().width+2*padX;
    fit[sg]={ok: wY[sg] <= side-gap-clearD, gap:gap, side:side};
  });
  var rowOf={};
  [-1,1].forEach(function(sg){ if(fit[sg]) rowOf[sg] = fit[sg].ok? 1 : 2; });
  if(!split && fit[-1] && fit[1]){ var r=(fit[-1].ok&&fit[1].ok)?1:2; rowOf[-1]=r; rowOf[1]=r; }
  [-1,1].forEach(function(sg){
    var g=bySg('y',sg); if(!g) return;
    var f=fit[sg], room=f.side-f.gap-clearD, row=rowOf[sg];
    var cx=sg*(row===1? f.gap+room/2 : Math.max(f.side/2, wY[sg]/2+f.gap));
    var t=g.querySelector('text'); t.setAttribute('x',cx); t.setAttribute('y',g.getAttribute('data-b'+row));
  });
  gs.filter(function(g){ return g.getAttribute('data-role')==='x'; }).forEach(function(g){
    var sg=Number(g.getAttribute('data-sg')), row=sg? (rowOf[sg]||1) : (rowOf[1]||rowOf[-1]||1), t=g.querySelector('text');
    t.setAttribute('y', g.getAttribute('data-b'+row));
    if(sg){ var w=t.getBBox().width; t.setAttribute('x', sg*(F*0.55+padX+w/2)); }   // split: each X card beside the centerline, on its own side
  });
  var fitRect=function(g){
    var t=g.querySelector('text'), bb=t.getBBox(), r=g.querySelector('rect'), p=g.querySelector('path');
    var x0=bb.x-padX, y0=bb.y-padV, w=bb.width+2*padX, h=bb.height+2*padV, rx=Number(r.getAttribute('rx'));
    r.setAttribute('x',x0); r.setAttribute('y',y0); r.setAttribute('width',w); r.setAttribute('height',h);
    p.setAttribute('d','M'+(x0+rx)+' '+(y0+F*0.07)+'H'+(x0+w-rx));
    return {x:x0, y:y0, w:w, h:h};
  };
  gs.forEach(fitRect);
  // a "line C" label that a card covers slides further out along its line until it is clear
  var cards=function(){ return gs.map(function(g){ var r=g.querySelector('rect'); return {x:+r.getAttribute('x'), y:+r.getAttribute('y'), w:+r.getAttribute('width'), h:+r.getAttribute('height')}; }); };
  var over=function(a,b){ return !(a.x+a.w<=b.x || b.x+b.w<=a.x || a.y+a.h<=b.y || b.y+b.h<=a.y); };
  var cr=cards();
  [].slice.call(svg.querySelectorAll('text.clbl')).forEach(function(t){
    var ux=Number(t.getAttribute('data-ux')), uy=Number(t.getAttribute('data-uy')), x=Number(t.getAttribute('x')), y=Number(t.getAttribute('y'));
    for(var n=0; n<12; n++){
      var b=t.getBBox(); if(!cr.some(function(c){ return over({x:b.x,y:b.y,w:b.width,h:b.height}, c); })) break;
      x+=ux*F*0.9; y+=uy*F*0.9; t.setAttribute('x',x); t.setAttribute('y',y);
    }
  });
  // split only: an X card sits beside the centerline; if it runs into that side's line C / D label or target, step it outward
  if(split){
    var boxOf=function(e){ var b=e.getBBox(); return {x:b.x, y:b.y, w:b.width, h:b.height}; };
    var hit=function(a,b){ return !(a.x+a.w<=b.x || b.x+b.w<=a.x || a.y+a.h<=b.y || b.y+b.h<=a.y); };
    var avoid=[].slice.call(svg.querySelectorAll('text.clbl, text.dlbl')).map(boxOf).concat([].slice.call(svg.querySelectorAll('g.refl')).map(function(gr){
      var m=/translate\(([-\d.e]+) ([-\d.e]+)\)/.exec(gr.getAttribute('transform')); return {x:+m[1]-F, y:+m[2]-F, w:2*F, h:2*F}; }));
    gs.filter(function(g){ return g.getAttribute('data-role')==='x'; }).forEach(function(g){
      var t=g.querySelector('text'), step=(Number(g.getAttribute('data-b2'))-Number(g.getAttribute('data-b1')))*2, y=Number(t.getAttribute('y'));
      var others=gs.filter(function(o){ return o!==g; }).map(function(o){ var r=o.querySelector('rect'); return {x:+r.getAttribute('x'), y:+r.getAttribute('y'), w:+r.getAttribute('width'), h:+r.getAttribute('height')}; });
      for(var n=0; n<3; n++){
        var rb=fitRect(g);
        if(!avoid.concat(others).some(function(a){ return hit(rb,a); })) break;
        y+=step; t.setAttribute('y', y);
      }
      fitRect(g);
    });
  }
}
/* ---------- diagram (world mm; x right; y down on screen; car nose up, rear bumper at y=0, front at y=-Lc) ----------
   Rear mode: A at (0,0), targets behind (y>0). Front mode: everything is mirrored to the front: A at (0,-Lc), targets y<-Lc.
   Geometry is written in "rear" coordinates u (distance outward from A) and mapped with Y().
   xs = {L, R, split}: each side's solved values (the same object on both sides when mirrored). */
var UID='';   // id suffix: the print copy gets its own filter/gradient ids (the screen copy is hidden when printing)
function diagramSvg(xs, v, forPrint){
  UID=forPrint?'P':'';
  var w=W(), front=w.front, split=!!xs.split;
  var Lc=(v&&v.vehicle_length_mm)||DEF_LEN, Wc=(v&&v.vehicle_width_mm)||DEF_WID;
  var ia=v&&v.inspection_area;
  var Y=function(u){ return front? -Lc-u : u; };
  var SID=[{sg:-1,s:'L',x:xs.L},{sg:1,s:'R',x:xs.R}].filter(function(o){ return o.x; });
  var any=SID.length>0;
  var sideMax=0, rearMax=0; SID.forEach(function(o){ sideMax=Math.max(sideMax,o.x.side); rearMax=Math.max(rearMax,o.x.rear); });
  var iaW=ia?ia.width_mm:0, iaIn=ia?ia.into_vehicle_mm:0, iaAw=ia?ia.away_mm:0;
  var xm=Math.max(iaW, sideMax*1.32+600, Wc/2+3000, 4000)+700;
  var uMin=-Lc-650, uMax=Math.max(iaAw, rearMax*1.32+600, 3500)+700;
  var y0=Math.min(Y(uMin),Y(uMax)), y1=Math.max(Y(uMin),Y(uMax));
  var Wd=2*xm, H=y1-y0, F=Math.max(Wd,H*0.8)/52;
  // text baseline in u-space with an offset, mirrored correctly in front mode
  var TY=function(u,off){ return front? Y(u)-off+0.72*F : u+off; };
  var sweep=function(s){ return front? 1-s : s; };
  var o=[];
  o.push('<svg xmlns="http://www.w3.org/2000/svg" data-split="'+(split?1:0)+'" viewBox="'+(-xm)+' '+y0+' '+Wd+' '+H+'" font-family="-apple-system,Segoe UI,Roboto,Arial,sans-serif">');
  o.push('<defs><style>.t{font-size:'+F+'px;font-weight:650;paint-order:stroke;stroke:#fff;stroke-width:'+(F*0.28)+'px;stroke-linejoin:round}.s{font-size:'+(F*0.78)+'px;font-weight:500;fill:#555;paint-order:stroke;stroke:#fff;stroke-width:'+(F*0.25)+'px}</style>'+
    '<filter id="lcShadow'+UID+'" x="-10%" y="-30%" width="120%" height="170%"><feDropShadow dx="0" dy="'+(F*0.14)+'" stdDeviation="'+(F*0.14)+'" flood-color="#1b2a38" flood-opacity="0.28"/></filter>'+
    '<linearGradient id="lc_y'+UID+'" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fffaf4"/><stop offset="1" stop-color="#fde6d2"/></linearGradient>'+
    '<linearGradient id="lc_x'+UID+'" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#f6fcf7"/><stop offset="1" stop-color="#d9f0de"/></linearGradient></defs>');
  o.push('<rect x="'+(-xm)+'" y="'+y0+'" width="'+Wd+'" height="'+H+'" fill="#fbfcfd"/>');
  var g='';
  for(var gx=Math.ceil(-xm/1000)*1000; gx<=xm; gx+=1000) g+='M'+gx+' '+y0+'V'+y1;
  var gyStart = front? Math.ceil((y0+Lc)/1000)*1000-Lc : Math.ceil(y0/1000)*1000;   // grid lines measured from A
  for(var gy=gyStart; gy<=y1; gy+=1000) g+='M'+(-xm)+' '+gy+'H'+xm;
  o.push('<path d="'+g+'" stroke="#e7ebef" stroke-width="'+(F*0.06)+'"/>');
  if(ia){
    [-1,1].forEach(function(sg){
      var rx=sg<0?-iaW:0, ya=Y(-iaIn), yb=Y(iaAw);
      o.push('<rect x="'+rx+'" y="'+Math.min(ya,yb)+'" width="'+iaW+'" height="'+Math.abs(yb-ya)+'" fill="rgba(240,160,0,.10)" stroke="rgba(210,130,0,.7)" stroke-width="'+(F*0.09)+'" stroke-dasharray="'+(F*0.6)+' '+(F*0.4)+'"/>');
      o.push('<text class="s" x="'+(sg*iaW/2)+'" y="'+TY(iaAw,-F*0.6)+'" text-anchor="middle">Inspection area '+(iaW/1000)+' \u00d7 '+((iaIn+iaAw)/1000)+' m &#8211; keep clear</text>');
    });
  }
  [-1,1].forEach(function(sg){
    o.push('<text class="t" x="'+(sg*(xm-F*0.6))+'" y="'+(y0+F*1.6)+'" text-anchor="'+(sg<0?'start':'end')+'" fill="#334">'+(sg<0?'LEFT side':'RIGHT side')+'</text>');
  });
  var bl=Math.max(iaW, sideMax*1.1, Wc/2+3400);
  o.push('<line x1="'+(-bl)+'" y1="'+Y(0)+'" x2="'+bl+'" y2="'+Y(0)+'" stroke="#8a96a3" stroke-width="'+(F*0.07)+'" stroke-dasharray="'+(F*0.3)+' '+(F*0.3)+'"/>');
  o.push('<text class="s" x="'+(bl-F*0.3)+'" y="'+TY(0,-F*0.4)+'" text-anchor="end">'+w.bumper+' bumper line</text>');
  var c=CAR_CAL, sx=Wc/(2*c.halfWidthPx), sy=Lc/(c.rearPx-c.frontPx);
  o.push('<image href="'+CAR_URL+'" x="'+(-c.centerPx*sx)+'" y="'+(-c.rearPx*sy)+'" width="'+(c.w*sx)+'" height="'+(c.h*sy)+'" preserveAspectRatio="none"/>');
  o.push('<rect x="'+(-Wc/2)+'" y="'+(-Lc)+'" width="'+Wc+'" height="'+Lc+'" fill="none" stroke="#7d8b99" stroke-width="'+(F*0.05)+'" stroke-dasharray="'+(F*0.25)+' '+(F*0.25)+'"/>');
  o.push('<text class="s" x="'+(Wc/2+F*0.4)+'" y="'+(-Lc/2)+'">'+Math.round(Lc)+' \u00d7 '+Math.round(Wc)+' mm</text>');
  // centerline from the far end of the car out past the targets
  o.push('<line x1="0" y1="'+Y(uMin+F*0.5)+'" x2="0" y2="'+Y(uMax-F*0.4)+'" stroke="#333" stroke-width="'+(F*0.09)+'" stroke-dasharray="'+(F*1.2)+' '+(F*0.35)+' '+(F*0.2)+' '+(F*0.35)+'"/>');
  o.push('<text class="s" x="'+(F*0.4)+'" y="'+TY(uMax,-F*0.8)+'">centerline</text>');
  o.push('<circle cx="0" cy="'+Y(-Lc)+'" r="'+(F*0.32)+'" fill="#111"/><text class="t" x="'+(F*0.5)+'" y="'+TY(-Lc,-F*0.4)+'">B</text>');
  if(any){
    var foot=[];   // E points drawn after the legs so they sit on top
    SID.forEach(function(o2){
      var sg=o2.sg, x=o2.x, side=x.side, rear=x.rear, sl=split? o2.s : '';
      // Y card sits just under the side leg if it fits between E and D, otherwise one row lower (clear of the target)
      var yTxt='Y'+(sl?sl:'')+' '+lenTxt(side), yW=yTxt.length*F*0.57+F*1.3, yFits=yW<=side-F*2.8, yOff=yFits?1.5:2.45;
      var Dx=sg*side, Du=rear, ext=1.32;
      o.push('<line x1="0" y1="'+Y(0)+'" x2="'+(Dx*ext)+'" y2="'+Y(Du*ext)+'" stroke="#777" stroke-width="'+(F*0.07)+'" stroke-dasharray="'+(F*0.5)+' '+(F*0.3)+'"/>');
      var cl=Math.hypot(Dx, Y(Du)-Y(0))||1;
      o.push('<text class="s clbl" data-sg="'+sg+'" data-ux="'+(Dx/cl)+'" data-uy="'+((Y(Du)-Y(0))/cl)+'" x="'+(Dx*ext+sg*F*0.4)+'" y="'+TY(Du*ext,F*0.3)+'" text-anchor="'+(sg<0?'end':'start')+'">line C</text>');
      o.push('<line class="hypl" data-sg="'+sg+'" x1="0" y1="'+Y(0)+'" x2="'+Dx+'" y2="'+Y(Du)+'" stroke="var(--hyp,#0b5cad)" stroke-width="'+(F*0.16)+'"/>');
      o.push('<line x1="0" y1="'+Y(rear)+'" x2="'+Dx+'" y2="'+Y(Du)+'" stroke="var(--side,#d0621b)" stroke-width="'+(F*0.16)+'"/>');
      o.push('<line x1="0" y1="'+Y(0)+'" x2="0" y2="'+Y(rear)+'" stroke="var(--rear,#1d8a3b)" stroke-width="'+(F*0.2)+'"/>');
      var q=Math.min(F*1.0, side*0.18, rear*0.18);
      o.push('<path d="M'+(sg*q)+' '+Y(rear)+'V'+Y(rear-q)+'H0" fill="none" stroke="#111" stroke-width="'+(F*0.07)+'"/>');
      var r=Math.min(F*2.3, x.hyp*0.3), ar=x.a*Math.PI/180;
      o.push('<path d="M0 '+Y(r)+'A'+r+' '+r+' 0 0 '+sweep(sg>0?0:1)+' '+(sg*r*Math.sin(ar))+' '+Y(r*Math.cos(ar))+'" fill="none" stroke="#111" stroke-width="'+(F*0.07)+'"/>');
      o.push('<text class="t" x="'+(sg*F*0.45)+'" y="'+TY(r,F*1.25)+'" text-anchor="'+(sg<0?'end':'start')+'">SI '+fmtAng(x.a)+'\u00b0</text>');
      // angle at D (computed in u-space, then mapped)
      var rb=Math.min(F*2.6, x.hyp*0.35), dirA=Math.atan2(-Du,-Dx), dirE=(sg>0?Math.PI:0); if(sg>0&&dirA<0) dirA+=2*Math.PI;
      var p1=[Dx+rb*Math.cos(dirA), Du+rb*Math.sin(dirA)], p2=[Dx+rb*Math.cos(dirE), Du+rb*Math.sin(dirE)];
      o.push('<path d="M'+p1[0]+' '+Y(p1[1])+'A'+rb+' '+rb+' 0 0 '+sweep(sg>0?0:1)+' '+p2[0]+' '+Y(p2[1])+'" fill="none" stroke="#555" stroke-width="'+(F*0.06)+'"/>');
      var mid=(dirA+dirE)/2, lb=rb+F*1.3;
      o.push('<text class="s" x="'+(Dx+lb*Math.cos(mid))+'" y="'+TY(Du+lb*Math.sin(mid),F*0.3)+'" text-anchor="middle">'+fmtAng(x.b)+'\u00b0</text>');
      o.push('<text class="t" fill="#0b5cad" x="'+(Dx*0.55+sg*F*0.4)+'" y="'+TY(Du*0.55,-F*0.8)+'" text-anchor="'+(sg<0?'end':'start')+'">Distance to Target '+lenTxt(x.hyp)+'</text>');
      var yGap=sg>0?F*1.7:F*0.7, yRoom=side-yGap-F*1.1;   // between E (and its label) and the target at D
      o.push(cardLabel(sg*(yFits? yGap+yRoom/2 : Math.max(side/2, yW/2+yGap)), TY(rear,F*yOff), subL('Y',sl)+' '+esc(lenTxt(side)), yTxt.length, '#b4500f', F, 'y', {role:'y', sg:sg, side:side, b1:TY(rear,F*1.5), b2:TY(rear,F*2.45)}));
      var ang=Math.atan2(Y(0)-Y(Du),-Dx)*180/Math.PI, z=F*0.75;
      o.push('<g class="refl" data-sg="'+sg+'" transform="translate('+Dx+' '+Y(Du)+') rotate('+ang+')"><path d="M'+(z*0.9)+' 0L'+(-z*0.7)+' '+(-z)+'L'+(-z*0.7)+' '+z+'z" fill="#d11" stroke="#600" stroke-width="'+(F*0.06)+'"/></g>');
      o.push('<circle cx="'+Dx+'" cy="'+Y(Du)+'" r="'+(F*0.18)+'" fill="#fff" stroke="#111" stroke-width="'+(F*0.05)+'"/>');
      o.push('<text class="t dlbl" data-sg="'+sg+'" x="'+(Dx+sg*F*1.2)+'" y="'+TY(Du,F*0.35)+'" text-anchor="'+(sg<0?'end':'start')+'">'+subL('D',sl)+'</text>');
      var hgt=v&&v.reflector_height_mm;
      if(hgt) o.push('<text class="s" x="'+(Dx+sg*F*1.2)+'" y="'+TY(Du,F*1.35)+'" text-anchor="'+(sg<0?'end':'start')+'">target '+Math.round(hgt)+' mm high</text>');
      if(split || sg>0 || SID.length===1) foot.push({sg:split?sg:1, rear:rear, sl:sl, yOff:yOff, x:x});
    });
    foot.forEach(function(e){
      o.push('<circle class="efoot" data-sg="'+e.sg+'" cx="0" cy="'+Y(e.rear)+'" r="'+(F*0.3)+'" fill="#1d8a3b"/>');
      o.push('<text class="t elbl" data-sg="'+e.sg+'" x="'+(e.sg*F*0.5)+'" y="'+TY(e.rear,F*1.5)+'" text-anchor="'+(e.sg<0?'end':'start')+'">'+subL('E',e.sl)+'</text>');
      var xt=(e.sl?'X'+e.sl+' ':'X (A\u2192E) ')+lenTxt(e.rear)+' '+w.dir;   // split: shorter "XL 2257 mm back" so both fit beside the centerline
      var xh=(e.sl? subL('X',e.sl)+' ' : 'X (A\u2192E) ')+esc(lenTxt(e.rear)+' '+w.dir);
      var xw=xt.length*F*0.57+F*1.3, cx=split? e.sg*(F*0.55+xw/2) : 0;
      o.push(cardLabel(cx, TY(e.rear,F*(e.yOff+2.3)), xh, xt.length, '#166b2e', F, 'x', {role:'x', sg:split?e.sg:0, b1:TY(e.rear,F*3.8), b2:TY(e.rear,F*4.75)}));
    });
  } else {
    o.push('<text class="t" fill="#5d6b78" x="0" y="'+TY(Math.min(uMax*0.45,2500),0)+'" text-anchor="middle">Enter the Angle from SI and Distance to Target</text>');
    o.push('<text class="s" x="0" y="'+TY(Math.min(uMax*0.45,2500),F*1.3)+'" text-anchor="middle">(from the OE procedure) or drag the sliders</text>');
  }
  o.push('<circle cx="0" cy="'+Y(0)+'" r="'+(F*0.34)+'" fill="#111" stroke="#fff" stroke-width="'+(F*0.08)+'"/><text class="t" x="'+(F*0.55)+'" y="'+TY(0,-F*0.45)+'">A</text>');
  if(forPrint && any){
    var lines = split? [['#334','Angle from SI / Distance to Target']].concat(SID.map(function(o2){ return ['#0b5cad',(o2.s==='L'?'Left':'Right')+': '+fmtAng(o2.x.a)+'\u00b0 \u00b7 '+Math.round(o2.x.hyp)+' mm ('+S.fmtFtIn(o2.x.hyp)+')']; }))
      : [['#111','Angle from SI: '+fmtAng(xs.L.a)+'\u00b0'],['#0b5cad','Distance to Target: '+Math.round(xs.L.hyp)+' mm ('+S.fmtFtIn(xs.L.hyp)+')']];
    var bw=F*17.5, bh=F*(0.65+1.4*lines.length), bx=Math.max(-Wc/2-350-bw,-xm+F*0.5), by=front? -Lc+(ia?iaIn:1000)+250 : -(ia?iaIn:1000)-250-bh;
    o.push('<rect x="'+bx+'" y="'+by+'" width="'+bw+'" height="'+bh+'" rx="'+(F*0.3)+'" fill="#fff" stroke="#9aa7b4" stroke-width="'+(F*0.06)+'"/>');
    lines.forEach(function(l,i){ o.push('<text class="t" fill="'+l[0]+'" x="'+(bx+F*0.5)+'" y="'+(by+F*(1.35+1.4*i))+'"'+(split?' font-size="'+(F*0.86)+'"':'')+'>'+esc(l[1])+'</text>'); });
  }
  var sbx=-xm+F*0.8, sby=y1-F*1.0;
  o.push('<path d="M'+sbx+' '+sby+'h1000" stroke="#111" stroke-width="'+(F*0.15)+'"/><text class="s" x="'+(sbx+500)+'" y="'+(sby-F*0.4)+'" text-anchor="middle">1 m</text>');
  o.push('<text class="s" x="'+(-xm+F*0.8)+'" y="'+(y0+F*3.2)+'">\u2191 front of vehicle</text>');
  o.push('</svg>');
  return o.join('');
}
function printHtml(xs, v){
  var d=new Date(), w=W(), split=xs.split, x=xs.L;
  var h='<h1>Target Layout &mdash; '+esc(v?v.name:'Values entered by hand')+'</h1>';
  h+='<div class="sub">'+(v&&v.vin?'VIN '+esc(v.vin)+' &middot; ':'')+(v&&v.procedure?esc(v.procedure)+' &middot; ':'')+'Targets at the '+w.bumper+' &middot; '+(split?'Different left / right &middot; ':'')+'Printed '+d.toLocaleDateString()+' &middot; OnsitePASS</div>';
  h+='<div class="pdiag'+(split?' split':'')+'">'+diagramSvg(xs,v,true)+'</div>';
  h+='<div class="pcols"><div>';
  if(!split){
    if(x) h+='<div class="big"><div><span>X straight '+w.dir+' from A</span><b>'+S.fmtFtIn(x.rear)+'</b><em>'+Math.round(x.rear)+' mm</em></div><div><span>Y straight out from E</span><b>'+S.fmtFtIn(x.side)+'</b><em>'+Math.round(x.side)+' mm</em></div></div>';
    h+='<table class="res">'+resultTable(x, v)+'</table></div><div>';
  } else {
    var bx=function(lbl,mm){ return '<div><span>'+lbl+'</span><b>'+(mm==null?'\u2013':S.fmtFtIn(mm))+'</b><em>'+(mm==null?'':Math.round(mm)+' mm')+'</em></div>'; };
    h+='<div class="big big4">'+bx('LEFT X '+w.dir+' from A', xs.L&&xs.L.rear)+bx('LEFT Y out from E<sub>L</sub>', xs.L&&xs.L.side)+bx('RIGHT X '+w.dir+' from A', xs.R&&xs.R.rear)+bx('RIGHT Y out from E<sub>R</sub>', xs.R&&xs.R.side)+'</div>';
    h+='<table class="res">'+resultTable2(xs, v)+'</table></div><div>';
  }
  var anyX = split? (xs.L||xs.R) : x;
  if(anyX){
    h+='<p><b>Layout:</b> A = center of the '+w.bumper+' bumper. Measure X '+w.dir+' along the centerline to E, square off at E, measure Y out to D'+(split?'. Left and right have their own X and Y: mark E<sub>L</sub> and E<sub>R</sub> separately.':' on each side.')+' Check A&rarr;D = Distance to Target.</p>';
    var sq=function(xx){ var m=S.squareCheck(xx.rear,xx.side,true), im=S.squareCheck(xx.rear,xx.side,false); return Math.round(m.along)+' / '+Math.round(m.out)+' / '+Math.round(m.diag)+' mm, or '+S.fmtFtIn(im.along)+' / '+S.fmtFtIn(im.out)+' / '+S.fmtFtIn(im.diag); };
    if(!split) h+='<p><b>Square check at E (3-4-5):</b> '+sq(x)+'.</p>';
    else h+='<p><b>Square check (3-4-5):</b> '+(xs.L?'left at E<sub>L</sub> '+sq(xs.L)+'. ':'')+(xs.R?'Right at E<sub>R</sub> '+sq(xs.R)+'.':'')+'</p>';
  }
  h+='<div class="sig"><div>RO / VIN</div><div>Tech</div><div>Date</div></div></div></div>';
  h+='<div class="foot">Converted from the OE angle and distance entered by the technician. Always follow the current OE procedure. Drawing to scale, 1 m grid.</div>';
  return h;
}
/* ---------- mode ---------- */
function setMode(m, persist){
  state.mode = m==='front'?'front':'rear';
  $('modeRear').className = state.mode==='rear'?'on':''; $('modeFront').className = state.mode==='front'?'on':'';
  $('modeRear').setAttribute('aria-pressed', state.mode==='rear'); $('modeFront').setAttribute('aria-pressed', state.mode==='front');
  $('modeLbl').textContent = state.mode==='rear'?'Targets behind the rear bumper':'Targets in front of the front bumper';
  if(persist && state.vehId){
    var stored=loadStored(), v=curVeh();
    if(v){ v.setup_location=state.mode; v.updated_at=new Date().toISOString(); stored=stored.filter(function(x){return x.id!==v.id;}); stored.push(v); saveStored(stored); }
  }
  renderOutputs(false); saveHash();
}

/* ---------- VIN ---------- */
function online(){ return typeof navigator==='undefined' || navigator.onLine!==false; }
function vinFetch(){ return (window.__bsFetch||window.fetch).apply(window, arguments); }   // __bsFetch lets the tests mock vPIC
function checkVinInput(inp, msgEl){
  var val=V.validate(inp.value);
  if(!inp.value.trim()){ inp.classList.remove('bad'); showMsg(msgEl,'',''); return val; }
  inp.classList.toggle('bad', !val.ok);
  if(!val.ok) showMsg(msgEl,'err',val.errors.join(' '));
  else if(val.warnings.length) showMsg(msgEl,'warn',val.warnings.join(' '));
  else showMsg(msgEl,'','');
  return val;
}
function decodeVin(vin, msgEl){
  var val=V.validate(vin);
  if(!val.ok){ showMsg(msgEl,'err',val.errors.join(' ')); return Promise.resolve(null); }
  showMsg(msgEl,'warn','Decoding\u2026');
  return V.decode(val.vin, vinFetch, {offline:!online()}).then(function(r){
    var warn=val.warnings.join(' ');
    if(r.source==='vpic') showMsg(msgEl, warn?'warn':'', warn); else showMsg(msgEl,'warn',r.message+(warn?' '+warn:''));
    r.vin=val.vin; return r;
  }, function(e){ showMsg(msgEl,'err',e.message); return null; });
}
/* YMM beside the Vehicle & setup heading, in the SMS format. Shown only while the VIN box holds the decoded (or saved) VIN. */
function renderYmm(){
  var el=$('vinYmm'), btn=$('btnSaveVin'), d=state.decoded, sv=curVeh(), cur=$('vinIn').value.trim().toUpperCase(), txt='', canSave=false;
  if(d && cur===d.vin){ txt=smsYmm(d.vehicle)||'VIN decoded'; canSave=true; }
  else if(sv && cur===String(sv.vin||'').toUpperCase()){ txt=smsYmm(sv); }   // saved vehicle: its VIN (or none) in the box
  if(d && cur!==d.vin) state.decoded=null;   // VIN cleared or changed: drop the old decode
  el.textContent=txt; el.title=txt; el.hidden=!txt; btn.hidden=!canSave;
  $('btnVinClear').hidden = !(cur || state.decoded || state.vehId);
}
/* The X in the VIN box: clear all vehicle info. Angle/distance are kept unless they came from the saved vehicle. */
function clearVehicle(){
  var wasVeh = state.fromVeh && !!state.vehId;
  state.decoded=null; state.vehId=''; state.fromVeh=false;
  $('vinIn').value=''; $('vinIn').classList.remove('bad'); showMsg($('vinMsg'),'','');
  if(wasVeh){ state.given=[]; state.entered={}; state.R={given:[],entered:{},result:null}; badField=null; if(state.split){ state.split=false; buildFields(); } }
  setModeQuiet('rear'); $('modeRear').setAttribute('aria-pressed',true); $('modeFront').setAttribute('aria-pressed',false);
  fillVehSel(); compute(null); renderYmm(); $('vinIn').focus();
}
function prefillFromCurrent(){
  var d=state.decoded, x=state.result&&state.result.ok?state.result.values:null, v=d?d.vehicle:{};
  var xr=state.split&&state.R.result&&state.R.result.ok? state.R.result.values : null;
  return { vin: d?d.vin:'', vehicle_year:v.vehicle_year||'', vehicle_make:v.vehicle_make||'', vehicle_model:v.vehicle_model||'', trim:v.trim||'', body_class:v.body_class||'', drive_type:v.drive_type||'',
    engine:v.engine||'', fuel:v.fuel||'', decode_source:d?d.source:'', angle_deg:x?Math.round(x.a*100)/100:'', distance_mm:x?Math.round(x.hyp*10)/10:'', setup_location:state.mode,
    side_mode: state.split?'per_side':'mirrored', angle_right_deg:xr?Math.round(xr.a*100)/100:'', distance_right_mm:xr?Math.round(xr.hyp*10)/10:'' };
}

/* ---------- presets ---------- */
function applyVehicle(){
  var v=curVeh();
  if(!v){ renderYmm(); fillVehSel(); compute(null); return; }
  if(v.setup_location) setModeQuiet(v.setup_location);
  state.given=['a','hyp']; state.entered={a:v.angle_deg, hyp:v.distance_mm}; badField=null; state.fromVeh=true;
  var per=v.side_mode==='per_side' && v.angle_right_deg>0 && v.distance_right_mm>0;
  state.R = per? {given:['a','hyp'], entered:{a:v.angle_right_deg, hyp:v.distance_right_mm}, result:null} : {given:[],entered:{},result:null};
  if(per!==state.split || !$('splitChk')){ state.split=per; buildFields(); }
  $('vinIn').value=v.vin||''; $('vinIn').classList.remove('bad'); showMsg($('vinMsg'),'','');   // the VIN box follows the loaded vehicle
  fillVehSel(); compute(null); renderYmm();
}
function setModeQuiet(m){ state.mode=m==='front'?'front':'rear'; $('modeRear').className=state.mode==='rear'?'on':''; $('modeFront').className=state.mode==='front'?'on':''; $('modeLbl').textContent=state.mode==='rear'?'Targets behind the rear bumper':'Targets in front of the front bumper'; }

/* ---------- vehicle form ---------- */
var editingId=null, formDecodeSource='';
var FORM_KEYS=['vin','vehicle_year','vehicle_make','vehicle_model','trim','body_class','drive_type','angle_deg','distance_mm','angle_right_deg','distance_right_mm','setup_location','reflector_height_mm','procedure','reference_point','vehicle_length_mm','vehicle_width_mm','notes'];
function openForm(v, isNew){
  editingId = isNew? null : v.id; formDecodeSource=v.decode_source||'';
  var f=$('vehForm'); f._extra={engine:v.engine||'',fuel:v.fuel||''};
  $('formTitle').textContent = isNew? 'Save vehicle' : 'Edit vehicle';
  FORM_KEYS.forEach(function(k){ f.elements[k].value = v[k]!=null? v[k] : (k==='setup_location'?state.mode:''); });
  f.elements.side_split.checked = v.side_mode==='per_side'; formSplitUi();
  var ia=v.inspection_area||{};
  f.elements.ia_width_mm.value=ia.width_mm||''; f.elements.ia_into_vehicle_mm.value=ia.into_vehicle_mm!=null?ia.into_vehicle_mm:''; f.elements.ia_away_mm.value=ia.away_mm||'';
  showMsg($('formErr'),'',''); showMsg($('formVinMsg'),'','');
  $('btnDel').style.display = isNew? 'none':'';
  $('modal').classList.add('on'); f.elements[v.vin?'angle_deg':'vin'].focus();
}
function formSplitUi(){ var f=$('vehForm'), on=f.elements.side_split.checked; f.classList.toggle('split', on); }
function closeForm(){ $('modal').classList.remove('on'); }
function formDecode(){
  var f=$('vehForm');
  decodeVin(f.elements.vin.value, $('formVinMsg')).then(function(r){
    if(!r) return;
    var v=r.vehicle; formDecodeSource=r.source; f.elements.vin.value=r.vin; f._extra={engine:v.engine,fuel:v.fuel};
    ['vehicle_year','vehicle_make','vehicle_model','trim','body_class','drive_type'].forEach(function(k){ f.elements[k].value = v[k]!=null? v[k] : ''; });   // a new decode replaces old YMM
    if(r.source==='vpic') showMsg($('formVinMsg'),'', ''), toast('VIN decoded: '+ymm(v));
  });
}
function submitForm(e){
  e.preventDefault();
  var f=$('vehForm'), now=new Date().toISOString(), base=editingId? Object.assign({}, curVeh()) : {created_at:now};
  var rec={}; FORM_KEYS.forEach(function(k){ rec[k]=f.elements[k].value.trim(); });
  var vinVal=rec.vin? V.validate(rec.vin) : null;
  if(vinVal && !vinVal.ok){ showMsg($('formErr'),'err','VIN: '+vinVal.errors.join(' ')); return; }
  var iaW=num(f.elements.ia_width_mm.value), iaIn=num(f.elements.ia_into_vehicle_mm.value), iaAw=num(f.elements.ia_away_mm.value);
  rec.inspection_area = iaW&&iaAw? {width_mm:iaW, into_vehicle_mm:iaIn||0, away_mm:iaAw} : null;
  rec.side_mode=f.elements.side_split.checked?'per_side':'mirrored';
  if(rec.side_mode!=='per_side'){ rec.angle_right_deg=''; rec.distance_right_mm=''; }
  rec.engine=(f._extra||{}).engine||base.engine||''; rec.fuel=(f._extra||{}).fuel||base.fuel||'';
  rec.decode_source = formDecodeSource || (ymm(rec)?'manual':'');
  var v=normalize(Object.assign(base, rec, {name:'', updated_at:now}));
  var err=validVehicle(v); if(err){ showMsg($('formErr'),'err','Check the form: '+err+'.'); return; }
  if(!editingId) v.id=newId(v);
  var stored=loadStored().filter(function(x){return x.id!==v.id;}); stored.push(v);
  saveStored(stored); mergeVehicles(); state.vehId=v.id; closeForm(); applyVehicle(); setMode(v.setup_location,false); toast('Saved '+v.name+' on this computer');
}
function deleteVeh(){
  var id=editingId; if(!id) return;
  if(!confirm('Delete this saved vehicle?')) return;
  saveStored(loadStored().filter(function(x){return x.id!==id;}));
  state.vehId=''; mergeVehicles(); fillVehSel(); closeForm(); renderOutputs(false); toast('Deleted');
}
function exportJson(){
  var data={schema:SCHEMA, exported:new Date().toISOString(), vehicles:vehicles};
  var blob=new Blob([JSON.stringify(data,null,2)],{type:'application/json'});
  var a=document.createElement('a'); a.href=URL.createObjectURL(blob); a.download='bsm-target-vehicles.json'; document.body.appendChild(a); a.click();
  setTimeout(function(){URL.revokeObjectURL(a.href); a.remove();},500);
}
function importJson(file){
  var rd=new FileReader();
  rd.onload=function(){
    try{
      var j=JSON.parse(rd.result), list=Array.isArray(j)? j : (j.vehicles||[j]);
      var stored=loadStored(), added=0, skipped=[];
      list.forEach(function(raw,i){
        var v=normalize(raw), err=validVehicle(v); if(err){ skipped.push(((raw&&raw.name)||('#'+(i+1)))+': '+err); return; }
        if(!v.id) v.id=newId(v);
        stored=stored.filter(function(x){return x.id!==v.id;}); stored.push(v); added++;
      });
      saveStored(stored); mergeVehicles(); fillVehSel(); renderOutputs(false);
      toast('Imported '+added+' vehicle(s)'+(skipped.length?'; skipped '+skipped.length+' ('+skipped.join('; ')+')':''));
    }catch(e){ toast('That file isn\'t valid JSON.'); }
  };
  rd.readAsText(file);
}

/* ---------- hash state ---------- */
function saveHash(){
  var p=['unit='+state.unit,'mode='+state.mode];
  if(state.vehId) p.push('veh='+encodeURIComponent(state.vehId));
  state.given.forEach(function(k){ if(isFinite(state.entered[k])) p.push(k+'='+(Math.round(state.entered[k]*10000)/10000)); });
  if(state.split){ p.push('split=1'); state.R.given.forEach(function(k){ if(isFinite(state.R.entered[k])) p.push('r'+k+'='+(Math.round(state.R.entered[k]*10000)/10000)); }); }
  try{ history.replaceState(null,'','#'+p.join('&')); }catch(e){}
}
function readHash(){
  var h=location.hash.replace(/^#/,''); if(!h) return {};
  var o={}; h.split('&').forEach(function(kv){ var i=kv.indexOf('='); if(i>0) o[kv.slice(0,i)]=decodeURIComponent(kv.slice(i+1)); });
  return o;
}

/* ---------- init ---------- */
function setUnit(u){
  state.unit=u; try{localStorage.setItem(UNIT_KEY,u);}catch(e){}
  document.querySelectorAll('input[name=unit]').forEach(function(r){r.checked=(r.value===u);});
  SIDES().forEach(function(sd){ FIELDS.forEach(function(f){ if(f.len) renderInput(f,sd); }); });
  setSliderRanges(); badField=null; compute(null);
}
function makeCarUrl(){
  try{ var bin=atob(CAR_IMG_B64), arr=new Uint8Array(bin.length); for(var i=0;i<bin.length;i++) arr[i]=bin.charCodeAt(i);
    var blob=new Blob([arr],{type:'image/webp'}); return URL.createObjectURL(blob); }catch(e){ return 'data:image/webp;base64,'+CAR_IMG_B64; }
}
function init(){
  CAR_URL=makeCarUrl();
  mergeVehicles();
  var hs=readHash();
  state.vehId = (hs.veh && vehicles.some(function(v){return v.id===hs.veh;}))? hs.veh : '';
  var u=hs.unit; if(!u){ try{u=localStorage.getItem(UNIT_KEY);}catch(e){} }
  if(['mm','in','ftin','m'].indexOf(u)<0) u='mm';
  state.unit=u;
  document.querySelectorAll('input[name=unit]').forEach(function(r){ r.checked=(r.value===u); r.addEventListener('change',function(){ if(r.checked) setUnit(r.value); }); });
  fillVehSel();
  state.split = hs.split==='1';
  if(state.split){ var gr=Object.keys(hs).filter(function(k){ return k.charAt(0)==='r' && S.KEYS.indexOf(k.slice(1))>=0 && hs[k]!==''; }).slice(-2);
    state.R={given:gr.map(function(k){return k.slice(1);}), entered:{}, result:null}; gr.forEach(function(k){ state.R.entered[k.slice(1)]=Number(hs[k]); }); }
  buildFields();
  setModeQuiet(hs.mode==='front'?'front':(curVeh()&&curVeh().setup_location)||'rear');
  var g=Object.keys(hs).filter(function(k){ return S.KEYS.indexOf(k)>=0 && hs[k]!==''; });
  if(g.length){ state.given=g.slice(-2); state.entered={}; state.given.forEach(function(k){ state.entered[k]=Number(hs[k]); });
    if(state.split && !state.R.given.length){ state.R.given=state.given.slice(); state.R.entered=Object.assign({},state.entered); }
    compute(null); }
  else if(state.vehId) applyVehicle();
  else compute(null);
  $('vehSel').addEventListener('change',function(){ state.vehId=this.value; if(!state.vehId){ state.given=[]; state.entered={}; state.R={given:[],entered:{},result:null}; if(state.split){ state.split=false; buildFields(); } } applyVehicle(); });
  $('btnPreset').addEventListener('click',applyVehicle);
  $('btnEdit').addEventListener('click',function(){ if(curVeh()) openForm(curVeh(),false); });
  $('btnAdd').addEventListener('click',function(){ openForm(prefillFromCurrent(),true); });
  $('btnCancel').addEventListener('click',closeForm);
  $('btnDel').addEventListener('click',deleteVeh);
  $('vehForm').addEventListener('submit',submitForm);
  $('vehForm').elements.side_split.addEventListener('change',formSplitUi);
  $('btnFormDecode').addEventListener('click',formDecode);
  $('vehForm').elements.vin.addEventListener('input',function(){ checkVinInput(this,$('formVinMsg')); });
  $('modal').addEventListener('click',function(e){ if(e.target===this) closeForm(); });
  document.addEventListener('keydown',function(e){ if(e.key==='Escape') closeForm(); });
  $('btnExport').addEventListener('click',exportJson);
  $('btnImport').addEventListener('click',function(){ $('fileIn').click(); });
  $('fileIn').addEventListener('change',function(){ if(this.files[0]) importJson(this.files[0]); this.value=''; });
  $('btnPrint').addEventListener('click',function(){ renderOutputs(false); window.print(); });
  $('modeRear').addEventListener('click',function(){ setMode('rear',true); });
  $('modeFront').addEventListener('click',function(){ setMode('front',true); });
  $('vinIn').addEventListener('input',function(){ checkVinInput(this,$('vinMsg')); renderYmm(); });
  $('btnVinClear').addEventListener('click', clearVehicle);
  $('btnSaveVin').addEventListener('click', function(){ openForm(prefillFromCurrent(), true); });
  $('vinIn').addEventListener('keydown',function(e){ if(e.key==='Enter') $('btnDecode').click(); });
  $('btnDecode').addEventListener('click',function(){
    decodeVin($('vinIn').value,$('vinMsg')).then(function(r){ if(!r) return; state.decoded=r; $('vinIn').value=r.vin; renderYmm(); });
  });
  window.addEventListener('beforeprint',function(){ renderOutputs(false); });
}
init();
window.__bs = { state: state, compute: compute, setUnit: setUnit, setMode: setMode, setSplit: setSplit };
})();
