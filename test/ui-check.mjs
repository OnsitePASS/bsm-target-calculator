// Headless UI check + screenshots. Run: node test/ui-check.mjs  (needs google-chrome)
import { spawn } from 'node:child_process';
import { writeFileSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import { readFileSync } from 'node:fs';
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const url = 'file://' + encodeURI(path.join(root, 'index.html'));
const shots = path.join(root, 'shots'); mkdirSync(shots, { recursive: true });
const chrome = spawn('google-chrome', ['--headless=new', '--no-sandbox', '--disable-gpu', '--hide-scrollbars', '--remote-debugging-port=9333', '--user-data-dir=/tmp/bs-chrome-' + Date.now(), 'about:blank'], { stdio: 'ignore' });
const sleep = ms => new Promise(r => setTimeout(r, ms));
let ws, id = 0; const pending = new Map();
for (let i = 0; i < 50; i++) { try { const l = await (await fetch('http://127.0.0.1:9333/json')).json(); const p = l.find(t => t.type === 'page'); if (p) { ws = new WebSocket(p.webSocketDebuggerUrl); break; } } catch {} await sleep(200); }
await new Promise(r => ws.onopen = r);
ws.onmessage = e => { const m = JSON.parse(e.data); if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); } };
const send = (method, params = {}) => new Promise(r => { const i = ++id; pending.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
const ev = async expr => { const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true }); if (r.result.exceptionDetails) throw new Error(JSON.stringify(r.result.exceptionDetails)); return r.result.result.value; };
const results = []; const check = (name, ok, detail = '') => { results.push({ name, ok, detail }); console.log((ok ? 'PASS ' : 'FAIL ') + name + (detail ? '  [' + detail + ']' : '')); };
async function load(hash, w = 1500, h = 1400) {
  await send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: false });
  await send('Page.navigate', { url: 'about:blank' }); await sleep(150);
  await send('Page.navigate', { url: url + (hash || '') }); await sleep(700);
}
async function shot(name, full = false) {
  const p = { format: 'png' };
  if (full) { const hgt = await ev('document.documentElement.scrollHeight'); p.clip = { x: 0, y: 0, width: 1500, height: hgt, scale: 1 }; p.captureBeyondViewport = true; }
  const r = await send('Page.captureScreenshot', p); const f = path.join(shots, name); writeFileSync(f, Buffer.from(r.result.data, 'base64')); return f;
}
const val = k => ev(`(document.getElementById('in_${k}')||{}).value`);
async function type(sel, text) { await ev(`(()=>{const e=document.querySelector(${JSON.stringify(sel)});e.focus();e.value=${JSON.stringify(text)};e.dispatchEvent(new Event('input',{bubbles:true}));})()`); await sleep(80); }

await send('Page.enable'); await send('Runtime.enable');
const errs = []; ws.addEventListener('message', e => { const m = JSON.parse(e.data); if (m.method === 'Runtime.exceptionThrown') errs.push(m.params.exceptionDetails.text); });


const FIX = JSON.parse(readFileSync(path.join(root, 'test/fixtures/camry-2025-hv.json'), 'utf8'));
const CAM = FIX.vehicles[0], EXP = FIX.expected;
const CAMH = `a=${CAM.angle_deg}&hyp=${CAM.distance_mm}`;
const dv = id => ev(`(document.getElementById(${JSON.stringify(id)})||{}).value`);
const txt = id => ev(`document.getElementById(${JSON.stringify(id)}).textContent`);
const given = () => ev("JSON.stringify(window.__bs.state.given)");
async function importFixture() {
  await ev(`(()=>{const dt=new DataTransfer();dt.items.add(new File([${JSON.stringify(JSON.stringify(FIX))}],'f.json',{type:'application/json'}));const i=document.getElementById('fileIn');i.files=dt.files;i.dispatchEvent(new Event('change'));})()`);
  await sleep(300);
}
async function slide(id, value) { await ev(`(()=>{const e=document.getElementById(${JSON.stringify(id)});e.value=${JSON.stringify(String(value))};e.dispatchEvent(new Event('input',{bubbles:true}));})()`); await sleep(120); }
const VPIC_MOCK = `window.__bsFetch=async(url)=>{window.__vpicUrl=url;return {ok:true,json:async()=>({Count:1,Results:[{ModelYear:'2025',Make:'TOYOTA',Model:'Camry',Trim:'XSE',Series:'',BodyClass:'Sedan/Saloon',DriveType:'FWD/Front-Wheel Drive',DisplacementL:'2.5',FuelTypePrimary:'Gasoline',ErrorCode:'0'}]})}};`;
const TOYOTA_VIN = '4T1DAACK8SU123456';

// 1 blank start: no vehicle, no values
await load('');
await ev('localStorage.clear()'); await load('');
check('blank: no saved vehicles, only the blank option', await ev("document.getElementById('vehSel').options.length") === 1);
check('blank: every value box empty', await ev("[...document.querySelectorAll('#fields input:not([type=range]):not([type=checkbox])')].every(i=>i.value==='')"));
check('blank: nothing is "given"', await given() === '[]');
check('blank: no targets drawn, prompt shown', await ev("document.querySelectorAll('#diagram .refl').length===0 && document.getElementById('diagram').textContent.includes('Enter the Angle from SI and Distance to Target')"));
check('blank: no VIN card on the drawing, YMM empty, no Vehicle info card', await ev("!document.getElementById('vinCard') && document.getElementById('vinYmm').hidden && document.getElementById('btnSaveVin').hidden && !document.getElementById('spec') && !document.getElementById('vinOut') && !/Vehicle info/i.test(document.querySelector('main').innerText)"));
check('blank: no error message', await ev("document.getElementById('msg').textContent") === '');
check('layout: Measure these / Measuring steps / diagram input card removed', await ev("!document.getElementById('steps') && !document.getElementById('bigX') && !document.getElementById('resTable') && !document.getElementById('dgBox') && !document.querySelector('[id^=dg_]') && !/Measure these|Measuring steps/i.test(document.querySelector('main').innerText)"));
check('blank: no ALLDATA values or references in the page', await ev(`(()=>{const h=document.documentElement.outerHTML;return !/ALLDATA|09870|54\\.6|2909|\\b538\\b|3\\.6\\u00b0|Camry/i.test(h.replace(/data:image[^"]+|CAR_IMG_B64 = "[^"]+"/g,''))})()`));
await shot('10-blank-start.png');

// 2 math with the fixture values typed in via the URL
await load('#' + CAMH);
check('fixture: rear leg', await dv('in_rear') === EXP.rear_mm.toFixed(1), await dv('in_rear'));
check('fixture: side leg', await dv('in_side') === EXP.side_mm.toFixed(1));
check('fixture: other angle', await dv('in_b') === String(EXP.other_angle));
check('fixture: X card in drawing shows mm', (await txt('diagram')).includes('X (A\u2192E) ' + EXP.rear_mm.toFixed(1) + ' mm back'));
check('fixture: 3-4-5 numbers on print sheet', /1500 \/ 2000 \/ 2500 mm/.test(await txt('printSheet')));
check('fixture: car + 2 targets drawn', await ev("document.querySelectorAll('#diagram image').length===1 && document.querySelectorAll('#diagram .refl').length===2"));
await shot('01-values-entered-mm.png', true);

// 3 inches / ft-in / m
await load('#unit=in');
await type('#in_rear', '66 5/16'); await type('#in_side', '93 3/8');
check('inches: typed legs become given', await given() === '["rear","side"]');
check('inches: distance ≈ 114.53 in', Math.abs(parseFloat(await dv('in_hyp')) - 114.53) < 0.03, await dv('in_hyp'));
await shot('02-two-legs-inches.png');
await load('#unit=ftin&' + CAMH);
check('ft/in: rear', (await dv('in_rear_ft')) + "' " + (await dv('in_rear_in')).replace(' ', '-') + '"' === EXP.rear_ftin);
await type('#in_side_ft', '8'); await type('#in_side_in', '0');
check('ft/in: third entry replaces oldest given', await given() === '["hyp","side"]', await given());
await shot('03-ftin-third-entry.png');
await load('#unit=m&' + CAMH);
check('m: rear', await dv('in_rear') === (EXP.rear_mm / 1000).toFixed(3));

// 4 validation
await load('#unit=mm&hyp=2000&rear=2500');
check('validation: leg >= distance', /shorter than the Distance to Target/.test(await txt('msg')));
await shot('04-validation-error.png');
await load('#unit=mm&a=30&b=60');
check('validation: two angles', /at least one length/i.test(await txt('msg')));
await load('#unit=mm&a=50&hyp=3000'); await type('#in_hyp', 'abc');
check('validation: not a number', /isn't a number/.test(await txt('msg')));

// 5 field order + rename + left-pane layout
await load('#unit=mm&a=50&hyp=3000');
check('order: Angle, Distance, X leg, Y leg, Other', await ev("[...document.querySelectorAll('#fields .fld')].map(r=>r.id.replace('row_','')).join(',')") === 'a,hyp,rear,side,b');
check('rename: Distance to Target, no "Hypotenuse"', await ev("document.getElementById('row_hyp').textContent.includes('Distance to Target') && document.getElementById('row_hyp').textContent.includes('A\u2192D, tape check') && !document.body.innerText.includes('Hypotenuse')"));
check('rename: "Angle from SI" with sublabel, no "Angle a" anywhere', await ev("document.querySelector('#row_a .nm').firstChild.nextSibling.textContent==='Angle from SI' && document.getElementById('row_a').textContent.includes('at A, from centerline') && !/Angle a\\b/.test(document.body.innerText + document.getElementById('printSheet').textContent)"));
check('highlight: Angle + Distance (with sliders) inside the tinted block', await ev("(()=>{const p=document.getElementById('primary');const cs=getComputedStyle(p);return p.contains(document.getElementById('row_a'))&&p.contains(document.getElementById('row_hyp'))&&p.contains(document.getElementById('in_sl_a'))&&p.contains(document.getElementById('in_sl_hyp'))&&!p.contains(document.getElementById('row_rear'))&&cs.backgroundColor!=='rgba(0, 0, 0, 0)'&&parseFloat(cs.borderLeftWidth)>=3})()"));
check('Calculated Values block: green, titled, holds the 3 calculated rows', await ev("(()=>{const b=document.getElementById('calcBlock'),cs=getComputedStyle(b);return b.querySelector('.ptitle').textContent==='Calculated Values'&&['row_rear','row_side','row_b'].every(id=>b.contains(document.getElementById(id)))&&!b.contains(document.getElementById('row_a'))&&cs.backgroundColor==='rgb(238, 248, 240)'&&parseFloat(cs.borderLeftWidth)>=3&&cs.borderLeftColor==='rgb(29, 138, 59)'})()"));
check('blue OE block unchanged', await ev("getComputedStyle(document.getElementById('primary')).backgroundColor==='rgb(238, 245, 253)'"));
check('values bold in every field box', await ev("[...document.querySelectorAll('#fields input:not([type=range]):not([type=checkbox])')].every(i=>Number(getComputedStyle(i).fontWeight)>=700)"));
check('calc tags: dark green with white text', await ev("[...document.querySelectorAll('#calcBlock .tag')].every(t=>t.textContent==='calc'&&getComputedStyle(t).backgroundColor==='rgb(20, 83, 45)'&&getComputedStyle(t).color==='rgb(255, 255, 255)')"));
check('numbers right-justified in every value box', await ev("[...document.querySelectorAll('#fields input:not([type=range]):not([type=checkbox])')].every(i=>getComputedStyle(i).textAlign==='right')"));
const inW = await ev("document.getElementById('in_hyp').getBoundingClientRect().width");
check('narrow inputs: about 8ch + padding (6 digits fit)', inW >= 70 && inW <= 110 && await ev("(()=>{const i=document.getElementById('in_hyp');i.value='123456.7';const ok=i.scrollWidth<=i.clientWidth;i.value='3000';return ok})()"), inW + 'px');
check('one line: "Distance to Target" title does not wrap', await ev("(()=>{const n=document.querySelector('#row_hyp .nm');const r=document.createRange();r.selectNodeContents(n.firstChild.nextSibling);return r.getClientRects().length===1})()"));
await ev("document.querySelector('input[name=unit][value=ftin]').click()"); await sleep(100);
check('ft/in: two narrow boxes', await ev("(()=>{const a=document.getElementById('in_hyp_ft').getBoundingClientRect().width,b=document.getElementById('in_hyp_in').getBoundingClientRect().width;return a<60&&b<100})()"));
check('one line in ft/in too', await ev("(()=>{const n=document.querySelector('#row_hyp .nm');const r=document.createRange();r.selectNodeContents(n.firstChild.nextSibling);return r.getClientRects().length===1})()"));
await type('#in_hyp_ft', '10'); await type('#in_hyp_in', '0');
check('ft/in: typing still solves', Math.abs(await ev('window.__bs.state.result.values.hyp') - 3048) < 1e-6);
await ev("document.querySelector('input[name=unit][value=mm]').click()"); await sleep(100);

// 6 sliders
await load('#unit=mm');
await slide('in_sl_a', 40);
check('slider: angle slider on blank start makes a + distance given', await given() === '["a","hyp"]' && await dv('in_a') === '40');
await slide('in_sl_hyp', 3000);
check('slider: distance slider -> field + solved legs', await dv('in_hyp') === '3000' && await dv('in_rear') === (3000*Math.cos(40*Math.PI/180)).toFixed(1));
check('slider: targets drawn after sliding', await ev("document.querySelectorAll('#diagram .refl').length") === 2);
const reflBefore = await ev("document.querySelector('#diagram .refl').getAttribute('transform')");
await slide('in_sl_a', 60);
check('slider: angle slider moves targets + updates field', await dv('in_a') === '60' && (await ev("document.querySelector('#diagram .refl').getAttribute('transform')")) !== reflBefore);
await type('#in_hyp', '4500');
check('slider: typing a value moves the sliders', Number(await dv('in_sl_hyp')) === 4500);
await type('#in_rear', '1000');
await slide('in_sl_a', 30);
check('slider: using a slider makes Angle + Distance the given pair again', await given() === '["a","hyp"]');
await ev("document.querySelector('input[name=unit][value=in]').click()"); await sleep(100);
check('slider units: inches range 0..236.22 step 1/16', await ev("(()=>{const e=document.getElementById('in_sl_hyp');return Math.abs(e.max-236.2205)<0.001 && e.step==='0.0625'})()"));
await slide('in_sl_hyp', 100);
check('slider units: 100 in -> 2540 mm', Math.abs(await ev('window.__bs.state.result.values.hyp') - 2540) < 1e-6 && await dv('in_hyp') === '100.00');
await ev("document.querySelector('input[name=unit][value=m]').click()"); await sleep(100);
check('slider units: m range 0..6 step 0.001', await ev("(()=>{const e=document.getElementById('in_sl_hyp');return Number(e.max)===6 && e.step==='0.001'})()"));
await ev("document.querySelector('input[name=unit][value=mm]').click()"); await sleep(100);
// X/Y cards checked on live frames mid-drag (mouse still down): text measured, card fitted, no overlaps, values current
const CARD_CHECK = `(()=>{const gs=[...document.querySelectorAll('#diagram g.lblcard')];
  const bb=gs.map(g=>{const t=g.querySelector('text').getBoundingClientRect(),c=g.querySelector('rect').getBoundingClientRect();return {t,c,s:g.textContent}});
  const fits=bb.every(o=>o.t.left-o.c.left>=2&&o.c.right-o.t.right>=2&&o.t.top-o.c.top>=1&&o.c.bottom-o.t.bottom>=1&&(o.c.width-o.t.width)<o.t.height*2.2);
  const ov=(p,q)=>!(p.right<=q.left||p.left>=q.right||p.bottom<=q.top||p.top>=q.bottom);
  let hit=false;for(let i=0;i<bb.length;i++)for(let j=i+1;j<bb.length;j++)if(ov(bb[i].c,bb[j].c))hit=true;
  const others=[...document.querySelectorAll('#diagram circle, #diagram .refl, #diagram image, #diagram text.elbl')].map(e=>e.getBoundingClientRect());
  const hit2=bb.some(o=>others.some(p=>ov(o.c,p)));
  const v=window.__bs.state.result.values, xs=bb.find(o=>o.s.startsWith('X (A'));
  const g=id=>{const e=document.getElementById(id);return e?e.value:null};
  const want=g('in_rear')!==null?g('in_rear'):g('in_rear_ft')+"' "+g('in_rear_in').replace(' ','-')+'"';
  const want2=(+want.split(' ')[0]===Math.round(v.rear*10)/10||(+want)===Math.round(v.rear*10)/10||want.includes("'"));
  const cur=!!xs&&xs.s.includes(want)&&want2;
  return JSON.stringify({n:bb.length,fits,hit,hit2,cur,a:+v.a.toFixed(1),hyp:Math.round(v.hyp)});})()`;
async function dragCheck(label, slId, fracFrom, fracTo, steps, expr = CARD_CHECK, nCards = 3) {
  const b = JSON.parse(await ev(`JSON.stringify(document.getElementById('${slId}').getBoundingClientRect())`));
  const yy = b.top + b.height / 2, x0 = b.left + b.width * fracFrom;
  await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: x0, y: yy, button: 'left', clickCount: 1 }); await sleep(50);
  const bad = [], seen = new Set(); let frames = 0;
  for (let i = 1; i <= steps; i++) {
    const xi = x0 + (fracTo - fracFrom) * b.width * i / steps;
    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: xi, y: yy, button: 'left', buttons: 1 }); await sleep(45);
    const dragging = await ev('window.__bs.state.drag');
    const r = JSON.parse(await ev(expr)); frames++; seen.add(r.a + '/' + r.hyp);
    if (!dragging || r.n !== nCards || !r.fits || r.hit || r.hit2 || !r.cur) bad.push(JSON.stringify(Object.assign({ dragging }, r)));
  }
  await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: x0 + (fracTo - fracFrom) * b.width, y: yy, button: 'left', clickCount: 1 }); await sleep(120);
  check(`mid-drag ${label}: cards fit + no overlaps on ${frames} live frames before release`, bad.length === 0 && seen.size >= steps - 1, bad.slice(0, 3).join(' | ') + ` (${seen.size} distinct frames)`);
}
for (const m of ['rear', 'front']) {
  await load(`#unit=mm&mode=${m}&a=20&hyp=3000`);
  await dragCheck(`${m} angle 20\u219280\u00b0`, 'in_sl_a', (20 - 1) / 88, (80 - 1) / 88, 12);
  await load(`#unit=mm&mode=${m}&a=35&hyp=1200`);
  await dragCheck(`${m} distance 1200\u21925600 mm`, 'in_sl_hyp', 1200 / 6000, 5600 / 6000, 10);
}
await load('#unit=ftin&a=25&hyp=2000');
await dragCheck('ft/in angle 25\u219275\u00b0', 'in_sl_a', 24 / 88, 74 / 88, 10);
await load('#unit=mm');

// real pointer drag on the left-pane distance slider: press, move, screenshot mid-drag, release
await type('#in_a', '45'); await type('#in_hyp', '2500');
const r = JSON.parse(await ev("JSON.stringify(document.getElementById('in_sl_hyp').getBoundingClientRect())"));
const startX = r.left + r.width * (2500/6000), y = r.top + r.height / 2;
await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: startX, y, button: 'left', clickCount: 1 }); await sleep(60);
for (let i = 1; i <= 6; i++) { await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: startX + i * r.width * 0.035, y, button: 'left', buttons: 1 }); await sleep(40); }
await sleep(120);
const midHyp = await ev('window.__bs.state.result.values.hyp');
check('drag: mid-drag distance grew and drawing redrew', midHyp > 2600, String(midHyp));
check('drag: left field follows mid-drag', Math.abs(Number(await dv('in_hyp')) - midHyp) < 1);
check('drag: legs + X card follow mid-drag', Math.abs(Number(await dv('in_rear')) - midHyp*Math.cos(45*Math.PI/180)) < 0.11 && (await txt('diagram')).includes('X (A\u2192E) ' + (midHyp*Math.cos(45*Math.PI/180)).toFixed(1)));
await shot('13-slider-mid-drag.png');
await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: startX + 6 * r.width * 0.035, y, button: 'left', clickCount: 1 }); await sleep(150);
check('drag: print sheet refreshed after release', (await txt('printSheet')).includes('Distance to Target: ' + Math.round(await ev('window.__bs.state.result.values.hyp')) + ' mm'));

// 7 front / rear
await load('#unit=mm&a=50&hyp=3000');
await ev("document.getElementById('modeFront').click()"); await sleep(150);
check('front: X card says forward', /X \(A\u2192E\) 1928\.4 mm forward/.test(await txt('diagram')) && !/mm back/.test(await txt('diagram')));
check('front: print sheet says front bumper / forward', /center of the front bumper/.test(await txt('printSheet')) && /X straight forward from A/.test(await txt('printSheet')) && !/rear bumper/.test(await txt('printSheet')));
check('front: diagram says front bumper line, targets ahead of the car', await ev("(()=>{const d=document.getElementById('diagram');if(!d.textContent.includes('front bumper line'))return false;const ts=[...d.querySelectorAll('.refl')].map(g=>Number(g.getAttribute('transform').match(/translate\\(\\S+ (\\S+)\\)/)[1]));return ts.length===2&&ts.every(y=>y<-4900);})()"));
check('front: math unchanged', await dv('in_rear') === (3000*Math.cos(50*Math.PI/180)).toFixed(1));
check('front: hash remembers mode', /mode=front/.test(await ev('location.hash')));
await shot('12-front-mode.png');
await ev("document.getElementById('modeRear').click()"); await sleep(120);
check('rear: targets behind the car again', await ev("[...document.querySelectorAll('#diagram .refl')].every(g=>Number(g.getAttribute('transform').match(/translate\\(\\S+ (\\S+)\\)/)[1])>0)"));

// 8 VIN validation + mocked decode + save + mode per vehicle
await ev('localStorage.clear()'); await load('#unit=mm&a=50&hyp=3000');
await type('#vinIn', '1HGCM82633A0O4352');
check('VIN: letter O rejected', /I, O or Q/.test(await txt('vinMsg')) && await ev("document.getElementById('vinIn').classList.contains('bad')"));
await type('#vinIn', '1HGCM8263');
check('VIN: short VIN rejected', /17 characters/.test(await txt('vinMsg')));
await type('#vinIn', '1HGCM82643A004352');
check('VIN: bad check digit warns', /Check digit.*expected 3, found 4/.test(await txt('vinMsg')));
await ev(VPIC_MOCK);
await type('#vinIn', TOYOTA_VIN.toLowerCase());
await ev("document.getElementById('btnDecode').click()"); await sleep(250);
check('VIN: decode calls vPIC DecodeVinValuesExtended', await ev('window.__vpicUrl') === 'https://vpic.nhtsa.dot.gov/api/vehicles/DecodeVinValuesExtended/' + TOYOTA_VIN + '?format=json');
check('VIN: YMM in SMS format beside the heading (year make model, no trim)', await txt('vinYmm') === '2025 Toyota Camry' && await ev("(()=>{const y=document.getElementById('vinYmm'),h=y.closest('.card').querySelector('h2'),v=document.getElementById('vinIn');const a=y.getBoundingClientRect(),hb=h.getBoundingClientRect(),vb=v.getBoundingClientRect();return !y.hidden&&a.left>hb.right&&a.bottom<=vb.top+1&&Math.abs((a.top+a.bottom)/2-(hb.top+hb.bottom)/2)<8})()"));
check('VIN: nothing else decoded shown; no card on the drawing', await ev("(()=>{const c=document.getElementById('vinIn').closest('.card');return !document.getElementById('vinCard')&&!document.querySelector('.vincard')&&!/XSE|Sedan|FWD|vPIC/.test(c.innerText)&&!/XSE|Sedan/.test(document.getElementById('diagram').textContent)})()"));
check('VIN: Save vehicle link beside the YMM', await ev("!document.getElementById('btnSaveVin').hidden && document.getElementById('btnSaveVin').closest('.vshead')===document.getElementById('vinYmm').parentElement"));
check('VIN: no check-digit warning for a good VIN', (await txt('vinMsg')) === '');
await shot('19-ymm-header.png');
await shot('11-vin-decoded.png');
await ev("document.getElementById('modeFront').click()"); await sleep(80);
await ev("document.getElementById('btnSaveVin').click()"); await sleep(150);
check('VIN: Save vehicle opens the form', await ev("document.getElementById('modal').classList.contains('on')"));
check('save form: prefilled from VIN + current values', await ev("(()=>{const f=document.getElementById('vehForm').elements;return f.vin.value==='"+TOYOTA_VIN+"'&&f.vehicle_year.value==='2025'&&f.vehicle_make.value==='Toyota'&&f.vehicle_model.value==='Camry'&&f.trim.value==='XSE'&&f.body_class.value==='Sedan/Saloon'&&f.drive_type.value==='FWD/Front-Wheel Drive'&&f.angle_deg.value==='50'&&f.distance_mm.value==='3000'&&f.setup_location.value==='front'})()"));
await shot('05-save-vehicle-form.png');
await ev("document.getElementById('vehForm').requestSubmit()"); await sleep(250);
const saved = JSON.parse(await ev("localStorage.getItem('onsitepass.bsmTarget.vehicles.v1')"));
const sv = saved.vehicles[0] || {};
check('save: SMS-shaped record in localStorage', saved.schema === 'onsitepass.bsm-target.v2' && sv.vin === TOYOTA_VIN && sv.vehicle_year === 2025 && sv.vehicle_make === 'Toyota' && sv.vehicle_model === 'Camry' && sv.angle_deg === 50 && sv.distance_mm === 3000 && sv.setup_location === 'front' && sv.decode_source === 'vpic', JSON.stringify(sv).slice(0, 200));
check('save: vehicle selected', await ev("document.getElementById('vehSel').value") === sv.id);
await ev("(()=>{const s=document.getElementById('vehSel');s.value='';s.dispatchEvent(new Event('change'))})()"); await sleep(80);
await ev("document.getElementById('modeRear').click()"); await sleep(80);
await ev(`(()=>{const s=document.getElementById('vehSel');s.value=${JSON.stringify(sv.id)};s.dispatchEvent(new Event('change'))})()`); await sleep(120);
check('mode per vehicle: re-selecting restores Front', await ev("document.getElementById('modeFront').className") === 'on' && await dv('in_a') === '50');
await ev("document.getElementById('modeRear').click()"); await sleep(80);
check('mode per vehicle: toggling updates the saved vehicle', JSON.parse(await ev("localStorage.getItem('onsitepass.bsmTarget.vehicles.v1')")).vehicles[0].setup_location === 'rear');
// offline decode
await send('Network.enable'); await send('Network.emulateNetworkConditions', { offline: true, latency: 0, downloadThroughput: -1, uploadThroughput: -1 }); await sleep(100);
await ev('delete window.__bsFetch');
await ev("document.getElementById('btnAdd').click()"); await sleep(100);
await ev(`(()=>{const f=document.getElementById('vehForm').elements;f.vin.value='${'1HGCM82633A004352'}';})()`);
await ev("document.getElementById('btnFormDecode').click()"); await sleep(300);
check('offline: clear message + local year/make filled', /No internet connection.*model year 2003.*make Honda.*Type the Year, Make and Model/.test(await txt('formVinMsg')) && await ev("document.getElementById('vehForm').elements.vehicle_year.value") === '2003' && await ev("document.getElementById('vehForm').elements.vehicle_make.value") === 'Honda', await txt('formVinMsg'));
check('offline: old model/trim/body cleared for the new VIN', await ev("(()=>{const f=document.getElementById('vehForm').elements;return f.vehicle_model.value===''&&f.trim.value===''&&f.body_class.value===''})()"));
await shot('14-offline-decode.png');
await ev("(()=>{const f=document.getElementById('vehForm').elements;f.vehicle_model.value='Accord';f.angle_deg.value='45';f.distance_mm.value='2500';})()");
await ev("document.getElementById('vehForm').requestSubmit()"); await sleep(200);
check('offline: typed YMM saved with decode_source local', JSON.parse(await ev("localStorage.getItem('onsitepass.bsmTarget.vehicles.v1')")).vehicles.some(v => v.vin === '1HGCM82633A004352' && v.vehicle_model === 'Accord' && v.decode_source === 'local'));
await send('Network.emulateNetworkConditions', { offline: false, latency: 0, downloadThroughput: -1, uploadThroughput: -1 });
// form validation
await ev("document.getElementById('btnAdd').click()"); await sleep(100);
await ev("(()=>{const f=document.getElementById('vehForm').elements;['vin','vehicle_year','vehicle_make','vehicle_model','angle_deg','distance_mm'].forEach(k=>f[k].value='');f.vehicle_make.value='Ford';})()");
await ev("document.getElementById('vehForm').requestSubmit()"); await sleep(100);
check('form: angle required', /angle must be between/.test(await txt('formErr')));
await ev("document.getElementById('btnCancel').click()");

// 8b YMM header: check-digit warning, clearing, saved vehicle
await ev('localStorage.clear()'); await load('#unit=mm&a=50&hyp=3000'); await ev(VPIC_MOCK);
await type('#vinIn', '1HGCM82643A004352'); await ev("document.getElementById('btnDecode').click()"); await sleep(200);
check('YMM: check-digit warning shown small under the VIN', /Check digit.*expected 3, found 4/.test(await txt('vinMsg')) && await txt('vinYmm') === '2025 Toyota Camry');
await type('#vinIn', '');
check('YMM: clearing the VIN clears the YMM and the decode', await ev("document.getElementById('vinYmm').hidden && document.getElementById('vinYmm').textContent==='' && document.getElementById('btnSaveVin').hidden && window.__bs.state.decoded===null"));
await type('#vinIn', TOYOTA_VIN); await ev("document.getElementById('btnDecode').click()"); await sleep(200);
await type('#vinIn', TOYOTA_VIN.slice(0, 16) + '7');
check('YMM: editing the VIN to a different one clears the old YMM', await ev("document.getElementById('vinYmm').hidden"));
await ev("document.getElementById('modeFront').click()"); await type('#vinIn', TOYOTA_VIN); await ev("document.getElementById('btnDecode').click()"); await sleep(200);
await shot('18-ymm-front.png');
check('YMM: SMS make clean-up (MERCEDES-BENZ -> Mercedes)', await ev("BSVin.cleanVehicleMake('MERCEDES-BENZ')==='Mercedes' && BSVin.cleanVehicleMake('TOYOTA')==='Toyota' && BSVin.cleanVehicleMake('GMC')==='GMC'"));
await importFixture();
await ev(`(()=>{const s=document.getElementById('vehSel');s.value='${CAM.id}';s.dispatchEvent(new Event('change'))})()`); await sleep(150);
check('YMM: saved vehicle shows its YMM, no Save link', await ev("!document.getElementById('vinYmm').hidden && document.getElementById('btnSaveVin').hidden && document.getElementById('vinYmm').textContent.length>0"));
await ev("(()=>{const s=document.getElementById('vehSel');s.value='';s.dispatchEvent(new Event('change'))})()"); await sleep(100);
await ev('localStorage.clear()');

// 8c clear-vehicle X inside the VIN box
const vstate = `JSON.stringify({vin:document.getElementById('vinIn').value, x:!document.getElementById('btnVinClear').hidden, ymm:!document.getElementById('vinYmm').hidden, save:!document.getElementById('btnSaveVin').hidden, msg:document.getElementById('vinMsg').textContent, dec:window.__bs.state.decoded, sel:document.getElementById('vehSel').value, mode:window.__bs.state.mode, rearOn:document.getElementById('modeRear').className==='on', given:window.__bs.state.given, a:document.getElementById('in_a').value, hyp:document.getElementById('in_hyp').value})`;
await ev('localStorage.clear()'); await load('#unit=mm&a=50&hyp=3000');
check('clear X: hidden with an empty VIN box, tooltip + aria-label set', await ev("(()=>{const b=document.getElementById('btnVinClear');return b.hidden&&b.title==='Clear vehicle'&&b.getAttribute('aria-label')==='Clear vehicle'&&b.textContent.trim()==='\u00d7'})()"));
await type('#vinIn', '1HGCM82');
check('clear X: shows as soon as the VIN box has text, inside the right end of the field, left of Decode', await ev("(()=>{const b=document.getElementById('btnVinClear').getBoundingClientRect(),i=document.getElementById('vinIn').getBoundingClientRect(),d=document.getElementById('btnDecode').getBoundingClientRect();return !document.getElementById('btnVinClear').hidden&&b.left>i.left+i.width*0.7&&b.right<=i.right&&b.top>=i.top&&b.bottom<=i.bottom&&b.right<d.left})()"));
await ev("document.getElementById('btnVinClear').click()"); await sleep(80);
let cs = JSON.parse(await ev(vstate));
check('clear X: typed VIN cleared, X hides, values kept', cs.vin === '' && !cs.x && cs.a === '50' && cs.hyp === '3000', JSON.stringify(cs));
await ev(VPIC_MOCK);
await ev("document.getElementById('modeFront').click()"); await sleep(60);
await type('#vinIn', '1HGCM82643A004352'); await ev("document.getElementById('btnDecode').click()"); await sleep(200);
cs = JSON.parse(await ev(vstate));
check('clear X: shown after a decode (with YMM, Save link, check-digit warning)', cs.x && cs.ymm && cs.save && /Check digit/.test(cs.msg) && cs.mode === 'front', JSON.stringify(cs));
await ev("document.getElementById('btnVinClear').click()"); await sleep(80);
cs = JSON.parse(await ev(vstate));
check('clear X after decode: VIN, YMM, Save, warning, decode cleared; Rear; typed values kept', cs.vin === '' && !cs.x && !cs.ymm && !cs.save && cs.msg === '' && cs.dec === null && cs.sel === '' && cs.mode === 'rear' && cs.rearOn && cs.a === '50' && cs.hyp === '3000' && /mode=rear/.test(await ev('location.hash')), JSON.stringify(cs));
await importFixture();
await ev(`(()=>{const s=document.getElementById('vehSel');s.value='${CAM.id}';s.dispatchEvent(new Event('change'))})()`); await sleep(150);
await ev("document.getElementById('modeFront').click()"); await sleep(60);
cs = JSON.parse(await ev(vstate));
check('clear X: shown when a saved vehicle is loaded (even with no VIN saved)', cs.x && cs.sel === CAM.id, JSON.stringify(cs));
await ev("document.getElementById('btnVinClear').click()"); await sleep(100);
cs = JSON.parse(await ev(vstate));
check('clear X after saved vehicle: dropdown back to "No saved vehicle", Rear, its values cleared -> blank start', cs.sel === '' && cs.mode === 'rear' && !cs.x && !cs.ymm && cs.given.length === 0 && cs.a === '' && cs.hyp === '' && await ev("document.getElementById('vehSel').selectedOptions[0].textContent.includes('No saved vehicle') && document.querySelectorAll('#diagram .refl').length===0 && !/veh=/.test(location.hash)"), JSON.stringify(cs));
check('clear X: saved vehicle itself is not deleted', await ev(`[...document.getElementById('vehSel').options].some(o=>o.value==='${CAM.id}')`));
await ev(`(()=>{const s=document.getElementById('vehSel');s.value='${CAM.id}';s.dispatchEvent(new Event('change'))})()`); await sleep(150);
await type('#in_a', '42');
await ev("document.getElementById('btnVinClear').click()"); await sleep(100);
cs = JSON.parse(await ev(vstate));
check('clear X: values edited after loading are kept (not the saved ones any more)', cs.sel === '' && cs.a === '42' && cs.given.length === 2, JSON.stringify(cs));
await ev('localStorage.clear()');

// 9 import (old v1 shape + fixture) and export
await ev('localStorage.clear()'); await load('');
await ev(`(()=>{const dt=new DataTransfer();dt.items.add(new File([JSON.stringify({schema:'onsitepass.bsm-target.v1',vehicles:[{id:'old-1',name:'Old Format Car',angleDeg:48,hypMm:2600},{name:'Bad',angleDeg:95,hypMm:1}]})],'v.json',{type:'application/json'}));const i=document.getElementById('fileIn');i.files=dt.files;i.dispatchEvent(new Event('change'));})()`);
await sleep(300);
check('import: v1 file converted, bad entry skipped', await ev("[...document.getElementById('vehSel').options].some(o=>o.value==='old-1') && ![...document.getElementById('vehSel').options].some(o=>o.textContent.startsWith('Bad'))"));
check('import: v1 values normalized', await ev("JSON.parse(localStorage.getItem('onsitepass.bsmTarget.vehicles.v1')).vehicles.find(v=>v.id==='old-1').distance_mm") === 2600);
await importFixture();
await ev(`(()=>{const s=document.getElementById('vehSel');s.value='${CAM.id}';s.dispatchEvent(new Event('change'))})()`); await sleep(150);
check('fixture vehicle: values loaded, inspection area drawn, reflector height in table', await dv('in_rear') === EXP.rear_mm.toFixed(1) && await ev("document.getElementById('diagram').textContent.includes('Inspection area 6')") && /Reflector center height/.test(await txt('printSheet')));

// 10 X/Y label cards (rear + front), print
for (const m of ['rear', 'front']) {
  for (const a of [50, 30, 70]) {
    await load(`#unit=mm&mode=${m}&a=${a}&hyp=3000`);
    const r = JSON.parse(await ev(`(()=>{const cards=[...document.querySelectorAll('#diagram g.lblcard')];const bb=cards.map(g=>{const t=g.querySelector('text').getBoundingClientRect(),c=g.querySelector('rect').getBoundingClientRect();return {t,c,s:g.textContent}});
      const fits=bb.every(o=>o.t.left>=o.c.left&&o.t.right<=o.c.right&&o.t.top>=o.c.top-1&&o.t.bottom<=o.c.bottom+1);
      const ov=(p,q)=>!(p.right<=q.left||p.left>=q.right||p.bottom<=q.top||p.top>=q.bottom);
      let hit=false;for(let i=0;i<bb.length;i++)for(let j=i+1;j<bb.length;j++)if(ov(bb[i].c,bb[j].c))hit=true;
      const others=[...document.querySelectorAll('#diagram circle, #diagram .refl, #diagram image')].map(e=>e.getBoundingClientRect());
      const hit2=bb.some(o=>others.some(p=>ov(o.c,p)));
      return JSON.stringify({n:bb.length,x:bb.some(o=>o.s.startsWith('X (A')),fits,hit,hit2});})()`));
    check(`${m} ${a}\u00b0: X + 2 Y labels in cards, text inside, no overlaps`, r.n === 3 && r.x && r.fits && !r.hit && !r.hit2, JSON.stringify(r));
  }
}
check('value cards: tinted gradient fill, border, drop shadow, room for the text', await ev("(()=>{const gs=[...document.querySelectorAll('#diagram g.lblcard')];return gs.length===3&&gs.every(g=>{const r=g.querySelector('rect'),t=g.querySelector('text').getBoundingClientRect(),c=r.getBoundingClientRect();return /^url\\(#lc_[xy]\\)$/.test(r.getAttribute('fill'))&&r.getAttribute('stroke')&&Number(r.getAttribute('rx'))>0&&g.getAttribute('filter')==='url(#lcShadow)'&&(t.top-c.top)>=2&&(c.bottom-t.bottom)>=2&&c.height>=t.height*1.25})&&document.querySelector('#diagram #lcShadow feDropShadow')})()"));
await load('#unit=mm&mode=front&a=50&hyp=3000');
await shot('16-layout-front.png');
await load('#unit=mm&a=50&hyp=3000');
await shot('15-layout-cleanup.png');
await send('Emulation.setEmulatedMedia', { media: 'print' }); await sleep(200);
check('print: no input boxes, values as text', await ev("getComputedStyle(document.querySelector('main')).display==='none' && document.querySelectorAll('#printSheet input').length===0 && document.getElementById('printSheet').textContent.includes('Distance to Target: 3000 mm') && document.getElementById('printSheet').textContent.includes('Angle from SI: 50') && document.querySelectorAll('#printSheet .pdiag svg').length===1 && /X straight back from A/.test(document.getElementById('printSheet').textContent) && !document.querySelector('#printSheet ol')"));
await shot('06-print-media.png', true);
await send('Emulation.setEmulatedMedia', { media: '' });
const pdf = await send('Page.printToPDF', { paperWidth: 8.5, paperHeight: 11, preferCSSPageSize: true, printBackground: true });
const pdfBuf = Buffer.from(pdf.result.data, 'base64'); writeFileSync(path.join(shots, 'print-layout-sheet.pdf'), pdfBuf);
const pages = (pdfBuf.toString('latin1').match(/\/Type\s*\/Page[^s]/g) || []).length;
check('print sheet is one page', pages === 1, pages + ' page(s)');
await load('#unit=mm&a=50&hyp=3000', 820, 1100); await shot('07-narrow-window.png');
check('narrow window: no horizontal scroll, title still one line', await ev("document.documentElement.scrollWidth<=innerWidth && (()=>{const r=document.createRange();r.selectNodeContents(document.querySelector('#row_hyp .nm').firstChild.nextSibling);return r.getClientRects().length===1})()"));
await ev('localStorage.clear()');

// 11 Different left / right
const LR = '#unit=mm&a=40.7&hyp=2977&split=1&ra=44&rhyp=2900';   // made-up test example
const S_CHECK = `(()=>{const gs=[...document.querySelectorAll('#diagram g.lblcard')];
  const bb=gs.map(g=>{const t=g.querySelector('text').getBoundingClientRect(),c=g.querySelector('rect').getBoundingClientRect();return {t,c,s:g.textContent}});
  const fits=bb.every(o=>o.t.left-o.c.left>=2&&o.c.right-o.t.right>=2&&o.t.top-o.c.top>=1&&o.c.bottom-o.t.bottom>=1);
  const ov=(p,q)=>!(p.right<=q.left||p.left>=q.right||p.bottom<=q.top||p.top>=q.bottom);
  let hit=false;for(let i=0;i<bb.length;i++)for(let j=i+1;j<bb.length;j++)if(ov(bb[i].c,bb[j].c))hit=true;
  const others=[...document.querySelectorAll('#diagram circle, #diagram .refl, #diagram image, #diagram text.elbl, #diagram text.dlbl, #diagram text.clbl')].map(e=>e.getBoundingClientRect());
  const hit2=bb.some(o=>others.some(p=>ov(o.c,p)));
  const g=id=>{const e=document.getElementById(id);return e?e.value:null};
  const xl=bb.find(o=>o.s.startsWith('XL ')), xr=bb.find(o=>o.s.startsWith('XR ')), yl=bb.find(o=>o.s.startsWith('YL ')), yr=bb.find(o=>o.s.startsWith('YR '));
  const cur=!!(xl&&xr&&yl&&yr)&&(g('in_rear')===null||(xl.s.includes(g('in_rear'))&&xr.s.includes(g('inR_rear'))&&yl.s.includes(g('in_side'))&&yr.s.includes(g('inR_side'))));
  const L=window.__bs.state.result.values, R=window.__bs.state.R.result.values;
  return JSON.stringify({n:bb.length,fits,hit,hit2,cur,a:+L.a.toFixed(1)+'|'+(+R.a.toFixed(1)),hyp:Math.round(L.hyp)+'|'+Math.round(R.hyp)});})()`;
await ev('localStorage.clear()'); await load('#unit=mm&a=50&hyp=3000', 1280, 900);
check('L/R: checkbox "Different left / right" at the right end of the FROM THE OE PROCEDURE header', await ev("(()=>{const c=document.getElementById('splitChk'),l=c.closest('label'),h=document.querySelector('#primary .phead'),t=h.querySelector('.ptitle'),p=document.getElementById('primary');const lb=l.getBoundingClientRect(),tb=t.getBoundingClientRect(),pb=p.getBoundingClientRect();return c.type==='checkbox'&&!c.checked&&l.textContent.trim()==='Different left / right'&&h.contains(l)&&lb.left>tb.right&&pb.right-lb.right<24&&Math.abs((lb.top+lb.bottom)/2-(tb.top+tb.bottom)/2)<6})()"));
check('L/R: unchecked = one mirrored set (no side cards, no right fields)', await ev("!document.getElementById('oeR')&&!document.getElementById('inR_a')&&document.querySelectorAll('#diagram g.lblcard').length===3"));
await ev("window.__confirms=0;window.confirm=()=>{window.__confirms++;return true}");
await ev("document.getElementById('splitChk').click()"); await sleep(150);
check('L/R: checking splits into LEFT + RIGHT entry cards side by side, right starts as a copy', await ev("(()=>{const l=document.getElementById('oeL').getBoundingClientRect(),r=document.getElementById('oeR').getBoundingClientRect(),st=window.__bs.state;return st.split&&r.left>=l.right&&Math.abs(r.top-l.top)<2&&document.getElementById('oeL').textContent.startsWith('Left')&&document.getElementById('oeR').textContent.startsWith('Right')&&document.getElementById('inR_a').value==='50'&&document.getElementById('inR_hyp').value==='3000'&&!!document.getElementById('inR_sl_a')&&!!document.getElementById('inR_sl_hyp')&&JSON.stringify(st.R.given)==='[\"a\",\"hyp\"]'})()"));
check('L/R: Calculated Values shows Left and Right cards', await ev("(()=>{const l=document.getElementById('calcL'),r=document.getElementById('calcR');return !!l&&!!r&&document.getElementById('calcBlock').contains(l)&&l.contains(document.getElementById('in_rear'))&&r.contains(document.getElementById('inR_rear'))&&document.getElementById('inR_rear').value===document.getElementById('in_rear').value&&r.getBoundingClientRect().left>=l.getBoundingClientRect().right})()"));
check('L/R: left pane fits at 1280 px (no horizontal scroll, titles one line, inputs inside their cards)', await ev("document.documentElement.scrollWidth<=innerWidth && [...document.querySelectorAll('.sidecard')].every(c=>{const cb=c.getBoundingClientRect();return [...c.querySelectorAll('input,.tag')].every(i=>{const b=i.getBoundingClientRect();return b.left>=cb.left-1&&b.right<=cb.right+1})&&[...c.querySelectorAll('.nm')].every(n=>{const r=document.createRange();r.selectNodeContents(n.firstChild.nextSibling);return r.getClientRects().length===1})})"));
await type('#inR_rear', '1500');
check('L/R solver: right side "any 2 values" with its own given/calc (oldest replaced)', await ev("JSON.stringify(window.__bs.state.R.given)") === '["hyp","rear"]' && Math.abs(parseFloat(await dv('inR_a')) - 60) < 0.01 && await ev("document.getElementById('rowR_a').className.includes('calc')&&document.getElementById('tagR_rear').textContent==='given'&&document.getElementById('tagR_a').textContent==='calc'"));
check('L/R solver: left side untouched', await dv('in_a') === '50' && await dv('in_hyp') === '3000' && await given() === '["a","hyp"]' && await ev("document.getElementById('row_a').className.includes('given')"));
await type('#inR_side', '2000');
check('L/R solver: two legs on the right only -> right distance 2500, left still 3000', Math.abs(parseFloat(await dv('inR_hyp')) - 2500) < 0.05 && await dv('in_hyp') === '3000', await dv('inR_hyp'));
await type('#inR_side', 'abc');
check('L/R solver: bad text on the right shows a Right: message, left still solved', /^Right: That value isn't a number/.test(await txt('msg')) && await ev('window.__bs.state.result.ok'));
await type('#inR_side', '4000'); await type('#inR_hyp', '1000');
check('L/R solver: right leg longer than distance -> Right: error only', /^Right: .*shorter than the Distance to Target/.test(await txt('msg')) && await ev('window.__bs.state.result.ok'), await txt('msg'));
await type('#inR_side', '2000');
await ev("window.__confirms=0;window.confirm=()=>{window.__confirms++;return false}");
await ev("document.getElementById('splitChk').click()"); await sleep(150);
check('L/R uncheck: sides differ -> confirm asked; Cancel keeps both sides', await ev('window.__confirms') === 1 && await ev("window.__bs.state.split && document.getElementById('splitChk').checked && !!document.getElementById('inR_a')"));
await ev("window.__confirms=0;window.confirm=()=>{window.__confirms++;return true}");
await ev("document.getElementById('splitChk').click()"); await sleep(150);
check('L/R uncheck: OK -> back to mirrored with the LEFT values', await ev('window.__confirms') === 1 && await ev("!window.__bs.state.split && !document.getElementById('inR_a') && window.__bs.state.R.given.length===0") && await dv('in_a') === '50' && await dv('in_hyp') === '3000' && await ev("document.querySelectorAll('#diagram .refl').length===2 && /X \\(A\\u2192E\\)/.test(document.getElementById('diagram').textContent)"));
await ev("document.getElementById('splitChk').click()"); await sleep(120);
await ev("window.__confirms=0"); await ev("document.getElementById('splitChk').click()"); await sleep(120);
check('L/R uncheck: sides the same -> no confirm', await ev('window.__confirms') === 0 && await ev('!window.__bs.state.split'));
// example values, drawing positions
await load(LR, 1280, 900);
const pos = JSON.parse(await ev(`(()=>{const t=sg=>{const m=document.querySelector('#diagram .refl[data-sg="'+sg+'"]').getAttribute('transform').match(/translate\\((\\S+) (\\S+)\\)/);return [+m[1],+m[2]]};
  const e=sg=>+document.querySelector('#diagram circle.efoot[data-sg="'+sg+'"]').getAttribute('cy');
  const lb=c=>[...document.querySelectorAll('#diagram text.'+c)].map(x=>x.textContent);
  return JSON.stringify({DL:t(-1),DR:t(1),EL:e(-1),ER:e(1),E:lb('elbl'),D:lb('dlbl'),split:document.querySelector('#diagram svg').getAttribute('data-split')});})()`));
const rad = d => d * Math.PI / 180, near = (a, b, tol = 0.6) => Math.abs(a - b) < tol;
check('L/R from hash: split restored, right card values', await ev('window.__bs.state.split') && await dv('inR_a') === '44' && await dv('inR_hyp') === '2900' && await dv('in_a') === '40.7');
check('L/R drawing (rear): left target at its own angle/distance', near(pos.DL[0], -2977 * Math.sin(rad(40.7))) && near(pos.DL[1], 2977 * Math.cos(rad(40.7))), JSON.stringify(pos.DL));
check('L/R drawing (rear): right target at its own angle/distance', near(pos.DR[0], 2900 * Math.sin(rad(44))) && near(pos.DR[1], 2900 * Math.cos(rad(44))), JSON.stringify(pos.DR));
check('L/R drawing: separate foot points E_L / E_R on the centerline, D_L / D_R labelled', near(pos.EL, 2977 * Math.cos(rad(40.7))) && near(pos.ER, 2900 * Math.cos(rad(44))) && pos.E.join() === 'EL,ER' && pos.D.join() === 'DL,DR' && pos.split === '1', JSON.stringify(pos));
check('L/R drawing: X/Y cards per side show each side\'s numbers', /XL 2257 mm back/.test(await txt('diagram')) && /XR 2086\.1 mm back/.test(await txt('diagram')) && /YL 1941\.3 mm/.test(await txt('diagram')) && /YR 2014\.5 mm/.test(await txt('diagram')) && /SI 40\.7°/.test(await txt('diagram')) && /SI 44°/.test(await txt('diagram')), (await txt('diagram')).slice(0, 300));
let r11 = JSON.parse(await ev(S_CHECK));
check('L/R drawing (rear): 4 cards fit, no overlaps', r11.n === 4 && r11.fits && !r11.hit && !r11.hit2 && r11.cur, JSON.stringify(r11));
await shot('20-left-right.png');
await load('#unit=mm&mode=front&a=40.7&hyp=2977&split=1&ra=44&rhyp=2900', 1280, 900);
const posF = JSON.parse(await ev(`(()=>{const m=document.querySelector('#diagram .refl[data-sg="-1"]').getAttribute('transform').match(/translate\\((\\S+) (\\S+)\\)/);const n=document.querySelector('#diagram .refl[data-sg="1"]').getAttribute('transform').match(/translate\\((\\S+) (\\S+)\\)/);return JSON.stringify({DL:[+m[1],+m[2]],DR:[+n[1],+n[2]],ER:+document.querySelector('#diagram circle.efoot[data-sg="1"]').getAttribute('cy')})})()`));
check('L/R drawing (front): mirrored ahead of the car, each side its own triangle', near(posF.DL[0], -2977 * Math.sin(rad(40.7))) && near(posF.DL[1], -4900 - 2977 * Math.cos(rad(40.7))) && near(posF.DR[1], -4900 - 2900 * Math.cos(rad(44))) && near(posF.ER, -4900 - 2900 * Math.cos(rad(44))), JSON.stringify(posF));
r11 = JSON.parse(await ev(S_CHECK));
check('L/R drawing (front): 4 cards fit, no overlaps, says forward', r11.n === 4 && r11.fits && !r11.hit && !r11.hit2 && /XL 2257 mm forward/.test(await txt('diagram')), JSON.stringify(r11));
await shot('21-left-right-front.png');
// static sweep: different angle / distance pairs, both modes, mm + ft/in
for (const m of ['rear', 'front']) {
  const bad = [];
  for (const [la, lh, ra, rh] of [[20, 2000, 70, 3500], [35, 1500, 45, 1500], [60, 4000, 25, 2500], [80, 5000, 30, 1200], [44, 2900, 44, 2900], [50, 3000, 52, 3100]]) {
    for (const u of ['mm', 'ftin']) {
      await load(`#unit=${u}&mode=${m}&a=${la}&hyp=${lh}&split=1&ra=${ra}&rhyp=${rh}`, 1280, 900);
      const r = JSON.parse(await ev(S_CHECK));
      if (r.n !== 4 || !r.fits || r.hit || r.hit2) bad.push(`${u} ${la}/${lh} ${ra}/${rh}: ` + JSON.stringify(r));
    }
  }
  check(`L/R (${m}): cards fit + no overlaps over 12 different-side layouts`, bad.length === 0, bad.slice(0, 3).join(' | '));
}
// live drags with different sides (mouse still down)
for (const m of ['rear', 'front']) {
  await load(`#unit=mm&mode=${m}&a=40.7&hyp=2977&split=1&ra=20&rhyp=2900`, 1280, 900);
  await dragCheck(`L/R ${m}: right angle 20\u219280\u00b0`, 'inR_sl_a', (20 - 1) / 88, (80 - 1) / 88, 12, S_CHECK, 4);
  await load(`#unit=mm&mode=${m}&a=35&hyp=1200&split=1&ra=44&rhyp=2900`, 1280, 900);
  await dragCheck(`L/R ${m}: left distance 1200\u21925600 mm`, 'in_sl_hyp', 1200 / 6000, 5600 / 6000, 10, S_CHECK, 4);
}
await load(`#unit=ftin&a=25&hyp=2000&split=1&ra=60&rhyp=3500`, 1280, 900);
await dragCheck('L/R ft/in: left angle 25\u219275\u00b0', 'in_sl_a', 24 / 88, 74 / 88, 10, S_CHECK, 4);
check('L/R drag: right side unchanged by the left slider', await dv('inR_a') === '60');
// save + load + export/import
await ev('localStorage.clear()'); await load(LR, 1280, 900);
await ev("document.getElementById('btnAdd').click()"); await sleep(120);
check('L/R save form: "Different left / right" checked with both sides prefilled', await ev("(()=>{const f=document.getElementById('vehForm').elements;return f.side_split.checked&&f.angle_deg.value==='40.7'&&f.distance_mm.value==='2977'&&f.angle_right_deg.value==='44'&&f.distance_right_mm.value==='2900'&&getComputedStyle(f.angle_right_deg).display!=='none'})()"));
await ev("(()=>{const f=document.getElementById('vehForm').elements;f.vehicle_year.value='2024';f.vehicle_make.value='Testmake';f.vehicle_model.value='LR Test';})()");
await ev("document.getElementById('vehForm').requestSubmit()"); await sleep(250);
const lrRec = JSON.parse(await ev("localStorage.getItem('onsitepass.bsmTarget.vehicles.v1')")).vehicles[0] || {};
check('L/R save: record stores side_mode + both sides', lrRec.side_mode === 'per_side' && lrRec.angle_deg === 40.7 && lrRec.distance_mm === 2977 && lrRec.angle_right_deg === 44 && lrRec.distance_right_mm === 2900, JSON.stringify(lrRec).slice(0, 260));
await ev("(()=>{const s=document.getElementById('vehSel');s.value='';s.dispatchEvent(new Event('change'))})()"); await sleep(120);
check('L/R: "No saved vehicle" goes back to mirrored blank', await ev('!window.__bs.state.split && !document.getElementById("inR_a")') && await dv('in_a') === '');
await ev(`(()=>{const s=document.getElementById('vehSel');s.value=${JSON.stringify(lrRec.id)};s.dispatchEvent(new Event('change'))})()`); await sleep(150);
check('L/R load: saved vehicle restores split + both sides', await ev('window.__bs.state.split && document.getElementById("splitChk").checked') && await dv('in_a') === '40.7' && await dv('in_hyp') === '2977' && await dv('inR_a') === '44' && await dv('inR_hyp') === '2900');
await ev("(()=>{window.__blobs=[];URL.createObjectURL=b=>{window.__blobs.push(b);return 'blob:test'};})()");
await ev("document.getElementById('btnExport').click()"); await sleep(150);
const expJ = JSON.parse(await ev("window.__blobs[0].text()"));
const expV = expJ.vehicles.find(v => v.id === lrRec.id) || {};
check('L/R export JSON includes side_mode and both sides', expV.side_mode === 'per_side' && expV.angle_right_deg === 44 && expV.distance_right_mm === 2900 && expV.angle_deg === 40.7, JSON.stringify(expV).slice(0, 200));
await ev('localStorage.clear()'); await load('', 1280, 900);
await ev(`(()=>{const dt=new DataTransfer();dt.items.add(new File([${JSON.stringify(JSON.stringify({ schema: 'onsitepass.bsm-target.v2', vehicles: [expV, { id: 'old-mirror', name: 'Old Mirror', vehicle_make: 'Oldmake', angle_deg: 45, distance_mm: 2500 }, { id: 'bad-lr', name: 'Bad LR', angle_deg: 45, distance_mm: 2500, side_mode: 'per_side' }] }))}],'v.json',{type:'application/json'}));const i=document.getElementById('fileIn');i.files=dt.files;i.dispatchEvent(new Event('change'));})()`);
await sleep(300);
check('L/R import: per-side vehicle kept, old save becomes mirrored, per-side without right values skipped', await ev(`(()=>{const l=JSON.parse(localStorage.getItem('onsitepass.bsmTarget.vehicles.v1')).vehicles;const a=l.find(v=>v.id===${JSON.stringify(lrRec.id)}),o=l.find(v=>v.id==='old-mirror');return !!a&&a.side_mode==='per_side'&&a.distance_right_mm===2900&&!!o&&o.side_mode==='mirrored'&&!l.some(v=>v.id==='bad-lr')})()`));
await ev("(()=>{const s=document.getElementById('vehSel');s.value='old-mirror';s.dispatchEvent(new Event('change'))})()"); await sleep(150);
check('L/R: old (mirrored) save loads mirrored', await ev('!window.__bs.state.split && !document.getElementById("splitChk").checked') && await dv('in_a') === '45');
await ev(`(()=>{const s=document.getElementById('vehSel');s.value=${JSON.stringify(lrRec.id)};s.dispatchEvent(new Event('change'))})()`); await sleep(150);
await ev("document.getElementById('btnVinClear').click()"); await sleep(120);
check('L/R clear X after a per-side saved vehicle -> blank mirrored start', await ev('!window.__bs.state.split && window.__bs.state.R.given.length===0') && await dv('in_a') === '' && await ev("document.getElementById('vehSel').value===''"));
// print
await load(LR, 1280, 900);
await send('Emulation.setEmulatedMedia', { media: 'print' }); await sleep(200);
const ps = await txt('printSheet');
check('L/R print: both sides on the sheet', /Different left \/ right/.test(ps) && /Left: 40\.7° · 2977 mm/.test(ps) && /Right: 44° · 2900 mm/.test(ps) && /Left mm/.test(ps) && /Right mm/.test(ps) && /LEFT X back from A/.test(ps) && /RIGHT Y out from ER/.test(ps) && /left at EL .*Right at ER/.test(ps) && await ev("document.querySelectorAll('#printSheet .refl').length===2"), ps.slice(0, 400));
check('L/R print: 4 value cards drawn on the sheet, using the sheet\'s own shadow/gradient ids', await ev("(()=>{const gs=[...document.querySelectorAll('#printSheet g.lblcard')];return gs.length===4&&gs.every(g=>g.getAttribute('filter')==='url(#lcShadowP)'&&/^url\\(#lc_[xy]P\\)$/.test(g.querySelector('rect').getAttribute('fill'))&&g.getBoundingClientRect().width>20)&&!!document.querySelector('#printSheet #lcShadowP')&&!!document.querySelector('#printSheet #lc_xP')})()"));
await send('Emulation.setEmulatedMedia', { media: '' });
const pdf2 = await send('Page.printToPDF', { paperWidth: 8.5, paperHeight: 11, preferCSSPageSize: true, printBackground: true });
const pdf2Buf = Buffer.from(pdf2.result.data, 'base64'); writeFileSync(path.join(shots, 'print-left-right.pdf'), pdf2Buf);
const pages2 = (pdf2Buf.toString('latin1').match(/\/Type\s*\/Page[^s]/g) || []).length;
check('L/R print sheet is one page', pages2 === 1, pages2 + ' page(s)');
await load(LR, 820, 1100);
check('L/R narrow window: no horizontal scroll, cards stay readable', await ev("document.documentElement.scrollWidth<=innerWidth && [...document.querySelectorAll('.sidecard')].every(c=>c.getBoundingClientRect().width>=200)"));
await ev('localStorage.clear()');

check('no JS exceptions', errs.length === 0, errs.join(' | '));
ws.close(); chrome.kill();
const failed = results.filter(r => !r.ok).length;
console.log(`\n${results.length - failed}/${results.length} UI checks passed`);
process.exit(failed ? 1 : 0);
