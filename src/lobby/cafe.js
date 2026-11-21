/* ---------- ร้านเครื่องดื่ม (Cafe) ----------
   ร้านเดียวที่ทุกคนช่วยกันทำ: เปิดร้าน → ลูกค้ามาที่หน้าต่าง → ทำเครื่องดื่ม (ส่วนผสม/ปั่น/ท็อปปิ้ง) → เสิร์ฟได้แต้ม
   ปิดร้านแล้วเอาแต้มไปซื้อส่วนผสม เครื่องปั่น และอัปเกรด, ไม่มีใครเปิดหน้าร้านเกิน 90 วิ ร้านปิดเอง
   RPC cafe_* (supabase/cafe.sql), broadcast event `cafe` บน lobby:main (ต่อใน lobby.js), ใช้ตัวช่วย dg* จาก draw-guess.js */
const CF_INFO = {
  thai: ['ชาไทย', '#e8853c'], green: ['ชาเขียว', '#8fc25e'], milk: ['นมสด', '#f6f1e4'], coffee: ['กาแฟ', '#8a5532'],
  cocoa: ['โกโก้', '#6e3b27'], lemon: ['น้ำมะนาว', '#f2df62'], pink: ['นมชมพู', '#f4a3bd'], peach: ['ชาพีช', '#f6b27c'],
  sugar: ['น้ำเชื่อม', '#f4ecc8'], condensed: ['นมข้น', '#f3e1ad'], honey: ['น้ำผึ้ง', '#f0b43c'], caramel: ['คาราเมล', '#c77a35'], vanilla: ['วานิลลา', '#f5e7b8'],
  pearl: ['ไข่มุก', '#3a2418'], whip: ['วิปครีม', '#ffffff'], jelly: ['บุก', '#b9e3a3'], sprinkle: ['สปริงเคิล', '#f27aa8'], choc: ['ช็อกชิพ', '#4a2a1a'], cheese: ['ชีสโฟม', '#ffe9a8'],
  ice: ['น้ำแข็ง', '#d8f0ff'], blender: ['เครื่องปั่น', '#8fb8d8'], smooth: ['ปั่นเนียน', '#f4a3bd'], chunky: ['ปั่นเกล็ด', '#f4a3bd'],
  cup_s: ['แก้วเล็ก S', '#eef7fb'], cup_m: ['แก้วกลาง M', '#eef7fb'], cup_l: ['แก้วใหญ่ L', '#eef7fb'], mason: ['โหลแก้ว', '#dff1fb', 'ลูกค้าสั่งได้ ราคา ×1.4'], gold: ['แก้วทอง', '#f2c94c', 'ลูกค้าสั่งได้ ราคา ×1.8'],
  sign: ['ป้ายร้าน', '#e8954a', 'ลูกค้ามาถี่ขึ้น'], bench: ['ม้านั่งรอ', '#8b5a34', 'ลูกค้ารอนานขึ้น 15 วิ'], jar: ['โหลทิป', '#9fd0c8', 'ทิปเพิ่ม 10%']
};
const CF_NAMES = ['น้องมิว', 'ป้าแดง', 'ลุงชัย', 'ต้นกล้า', 'ใบเตย', 'พี่หมี', 'แพรว', 'ข้าวหอม', 'ก้อง', 'ฟ้าใส', 'โบ๊ท', 'มะปราง', 'ส้มโอ', 'บัว', 'ปอนด์', 'ตาล', 'ชมพู่', 'น้ำหวาน', 'ภูมิ', 'เมฆ', 'ขนุน', 'ไข่ตุ๋น', 'จูน', 'เต้ย'];
const CF_SKIN = ['#f6d3b3', '#eebf98', '#d9a477', '#b97f55', '#8d5a3b'];
const CF_HAIR = ['#2b1a14', '#4a2c1a', '#7a4a28', '#c98a4a', '#e8d27a', '#5b6fb4', '#d06a8a', '#ece6dc'];
const CF_SHIRT = ['#e86a5a', '#5b7fc4', '#6f8a4e', '#e8954a', '#9b6cc4', '#3fa89a', '#f2c94c', '#d65d8c', '#7a8a9a'];
const CF = {
  st: null, open: false, skew: 0, lastSync: 0, busy: false, claims: {}, view: 'front', sel: null, step: 'build',
  drink: null, sub: 'cup', pick: {}, hold: null, result: null, fx: [], timers: {}, seenServed: new Set(), lastStatus: null,
  $: id => document.getElementById(id)
};
const cfNow = () => Date.now() + CF.skew;
const cfName = id => (CF_INFO[id] || [id])[0];
const cfItem = id => CF.st && (CF.st.items || []).find(x => x.id === id);
const cfHas = id => { const it = cfItem(id); return !!it && (it.cost === 0 && it.cat !== 'upgrade' && it.cat !== 'machine' || (CF.st.unlocked || []).includes(id)); };
const cfLvl = id => Math.min(3, Math.max(0, +((CF.st && CF.st.upgrades || {})[id] || 0)));
const cfLookName = look => CF_NAMES[look % CF_NAMES.length];
function cfDrinkName(o){
  const tops = Object.keys(o.items || {}).filter(k => ['top', 'boba'].includes((cfItem(k) || {}).cat)).map(cfName);
  const size = { cup_s: 'S ', cup_m: 'M ', cup_l: 'L ', mason: 'โหล ', gold: 'ทอง ' }[o.size] || '';
  return size + cfName(o.base) + (o.blend === 2 ? 'ปั่นเกล็ด' : o.blend ? 'ปั่น' : o.ice ? 'เย็น' : 'ร้อน') + (o.cream ? ' วิป' : '') + (tops.length ? ' + ' + tops.join(' ') : '');
}
const cfEmpty = () => ({ size: null, base: null, fill: 0, ice: 0, blend: 0, blendq: 0, items: {}, cream: 0 });
const CF_CREAM = ['ไม่ใส่', 'เบา', 'ปกติ', 'เยอะ'];
const CF_CUPS = { cup_s: [24, 24], cup_m: [28, 32], cup_l: [32, 40], mason: [28, 34], gold: [28, 32] };

/* ============================ ภาพพิกเซล ============================ */
function cfKit(g){ return kit(g); }
/* แก้วเครื่องดื่ม: cx = กึ่งกลาง, by = ก้นแก้ว; opts.line = วาดเส้นเป้าหมาย (%) */
function cfDrawCup(g, d, cx, by, opts){
  const { R, E } = cfKit(g), it = d.items || {}, size = d.size || 'cup_m', [w, h] = CF_CUPS[size] || CF_CUPS.cup_m;
  const straight = size === 'mason', gold = size === 'gold', line = gold ? '#9a6a12' : P.out;
  const taper = straight ? 0 : 4, top = by - h, left = cx - w / 2;
  const span = i => { const ins = Math.round(i * taper / h); return [left + ins, w - ins * 2]; };
  const fill = Math.max(0, Math.min(100, d.fill != null && (d.fill || !d.line) ? d.fill : (d.line || 0)));
  const base = d.base ? CF_INFO[d.base][1] : null;
  // หลอด
  if (d.base) { R(cx + 4, top - 12, 3, h + 6, '#f27aa8'); R(cx + 5, top - 12, 1, h + 6, '#f8b0c8'); }
  // ตัวแก้ว
  for (let i = 0; i < h; i++){ const [x, ww] = span(i); R(x - 1, top + i, ww + 2, 1, line); R(x, top + i, ww, 1, gold ? '#fff3cf' : '#eef7fb'); }
  R(left - 2, top - 1, w + 4, 2, line); { const [x, ww] = span(h); R(x, by, ww, 2, line); }
  if (straight){ R(left - 1, top - 4, w + 2, 4, '#9aa3ad'); R(left - 1, top - 4, w + 2, 1, P.out); R(left - 1, top - 1, w + 2, 1, P.out); }
  if (gold){ R(left - 2, top - 1, w + 4, 1, '#f2c94c'); R(cx - 3, top + h / 2 - 2, 6, 5, '#f2c94c'); }
  // น้ำ
  const ly = by - Math.round(h * fill / 100);
  if (base && fill > 0){
    for (let y = ly; y < by; y++){ const [x, ww] = span(y - top); R(x, y, ww, 1, base); }
    let sw = 0;
    Object.keys(it).filter(k => (cfItem(k) || {}).cat === 'mix').forEach(k => { for (let n = 0; n < it[k]; n++){ const yy = ly + 4 + sw * 4; if (yy < by - 3){ const [x, ww] = span(yy - top); R(x + 3 + (sw % 2) * 2, yy, ww - 8, 1, CF_INFO[k][1]); } sw++; } });
    if (d.blend){ const n = d.blend === 2 ? 26 : 50; for (let i = 0; i < n; i++){ const yy = ly + 1 + (i * 53 + 7) % Math.max(1, by - ly - 2), [x, ww] = span(yy - top); R(x + 1 + (i * 37) % Math.max(1, ww - 2), yy, d.blend === 2 ? 2 : 1, d.blend === 2 ? 2 : 1, 'rgba(255,255,255,.6)'); } }
    if (d.ice && !d.blend) [[-9, 3], [1, 6], [-5, 12], [4, 15]].forEach(([ix, iy]) => { if (ly + iy < by - 6){ R(cx + ix, ly + iy, 6, 6, 'rgba(255,255,255,.7)'); R(cx + ix + 1, ly + iy + 1, 2, 2, '#fff'); } });
    if (it.cheese) R(span(ly - top)[0], ly, span(ly - top)[1], 2 + it.cheese, CF_INFO.cheese[1]);
    if (fill >= 100) for (let i = 0; i < 3; i++) R(left - 2 + i * (w / 2), top + 1 + i * 3, 2, 4 + i * 2, base);
  }
  if (it.pearl) for (let i = 0; i < it.pearl * 5; i++) E(cx - 8 + (i * 7) % 17, by - 3 - Math.floor(i / 3) * 3, 1, 1, CF_INFO.pearl[1], false);
  if (it.jelly) for (let i = 0; i < it.jelly * 4; i++) R(cx - 9 + (i * 9) % 17, by - 8 - Math.floor(i / 2) * 3, 3, 3, CF_INFO.jelly[1]);
  R(left + 2, top + 3, 2, h - 8, 'rgba(255,255,255,.35)');
  // เส้นเป้าหมาย
  if (opts && opts.line){ const yy = by - Math.round(h * opts.line / 100); for (let x = left - 4; x < left + w + 4; x += 3) R(x, yy, 2, 1, '#e46c95'); }
  // วิปครีม + ฝาโดม
  const c = Math.max(0, Math.min(3, d.cream || 0)), ch = [0, 4, 7, 11][c], surf = c ? top - ch : (fill > 0 ? ly : by);
  if (c){
    E(cx, top - 1, w / 2 + 1, 3, '#fff'); for (let k = 1; k <= c; k++) E(cx, top - k * 3 - 1, w / 2 - k * 3, 3, k % 2 ? '#fbfbf7' : '#fff');
    E(cx, top - ch - 1, 2, 2, '#fff');
    g.globalAlpha = .35; E(cx, top - 2, w / 2 + 2, ch + 4, '#dff1fb', false); g.globalAlpha = 1;
  }
  if (it.sprinkle) for (let i = 0; i < it.sprinkle * 4; i++) R(cx - w / 2 + 4 + (i * 7) % (w - 8), surf + (i * 5) % (c ? ch : 3), 2, 1, ['#f27aa8', '#5bc0eb', '#f2c94c', '#8fc25e'][i % 4]);
  if (it.choc) for (let i = 0; i < it.choc * 3; i++) R(cx - w / 2 + 5 + (i * 9) % (w - 10), surf + 1 + (i * 3) % (c ? ch : 2), 2, 2, CF_INFO.choc[1]);
}
/* ไอคอนของ 24×24 */
function cfPaintIcon(cv, id){
  cv.width = 24; cv.height = 24;
  const g = cv.getContext('2d'); g.imageSmoothingEnabled = false; g.clearRect(0, 0, 24, 24);
  const { R, E, RR } = cfKit(g), it = cfItem(id), cat = it ? it.cat : '', c = (CF_INFO[id] || [0, '#ccc'])[1];
  if (cat === 'cup'){ g.save(); g.translate(12, 23); const s = id === 'cup_l' || id === 'mason' ? .52 : id === 'cup_s' ? .62 : .56; g.scale(s, s); cfDrawCup(g, { size: id, items: {} }, 0, 0); g.restore(); return; }
  if (id === 'ice'){ [[3, 9], [12, 6], [8, 14]].forEach(([x, y]) => { RR(x, y, 9, 9, 2, '#d8f0ff'); R(x + 2, y + 2, 3, 2, '#fff'); }); return; }
  if (id === 'whip'){ R(9, 1, 6, 4, '#e46c95'); RR(7, 4, 10, 18, 3, '#f6f6f2'); R(7, 9, 10, 4, '#e46c95'); E(12, 2, 3, 2, '#fff', false); return; }
  if (id === 'smooth' || id === 'chunky'){ R(6, 2, 12, 20, P.out); R(7, 3, 10, 18, '#f4a3bd'); for (let i = 0; i < (id === 'chunky' ? 6 : 12); i++) R(8 + (i * 5) % 8, 5 + (i * 7) % 14, id === 'chunky' ? 2 : 1, id === 'chunky' ? 2 : 1, '#fff'); return; }
  if (cat === 'base'){ R(5, 6, 14, 16, P.out); R(6, 7, 12, 14, c); R(6, 12, 12, 5, '#fff8'); R(8, 2, 8, 5, P.out); R(9, 3, 6, 3, c); return; }
  if (cat === 'mix'){ R(9, 1, 6, 5, P.out); R(10, 2, 4, 3, '#fff'); RR(5, 5, 14, 18, 4, c); R(8, 11, 8, 6, '#fff9'); return; }
  if (cat === 'top' || cat === 'boba'){ E(12, 15, 10, 7, '#e9dccb'); R(3, 13, 18, 2, P.out); for (let i = 0; i < 6; i++) id === 'sprinkle' ? R(6 + i * 2, 11 + (i % 2) * 2, 2, 1, ['#f27aa8', '#5bc0eb', '#f2c94c'][i % 3]) : E(7 + (i % 3) * 5, 10 + Math.floor(i / 3) * 3, 2, 2, c, id === 'cheese'); return; }
  if (id === 'blender'){ R(7, 1, 10, 3, P.out); R(6, 4, 12, 13, P.out); R(7, 4, 10, 12, '#cfe8f5'); R(8, 9, 8, 6, '#f4a3bd'); RR(4, 17, 16, 6, 2, '#5b7fc4'); return; }
  if (id === 'sign'){ R(2, 4, 20, 12, P.out); R(3, 5, 18, 10, c); R(6, 9, 12, 2, '#fff'); R(11, 16, 2, 7, P.out); return; }
  if (id === 'bench'){ R(2, 9, 20, 4, P.out); R(3, 10, 18, 2, '#c48a52'); R(4, 13, 2, 9, P.out); R(18, 13, 2, 9, P.out); R(2, 4, 20, 3, P.out); return; }
  if (id === 'jar'){ R(8, 2, 8, 3, P.out); RR(4, 5, 16, 18, 4, '#dff3f0'); E(10, 17, 3, 2, '#f2c94c'); E(15, 14, 3, 2, '#f2c94c'); E(12, 19, 3, 2, '#e0b030'); return; }
}
/* ลูกค้าครึ่งตัว (ไม่เห็นขาเพราะเคาน์เตอร์บัง) กว้าง 22 */
function cfDrawCustomer(g, look, x, y, mood, t){
  const { R, E } = cfKit(g);
  const skin = CF_SKIN[look % 5], hair = CF_HAIR[(look >> 3) % 8], shirt = CF_SHIRT[(look >> 6) % 9], style = (look >> 10) % 4;
  const bob = Math.round(Math.sin(t / 380 + look) * 0.6);
  y += bob;
  R(x + 2, y + 18, 18, 16, P.out); R(x + 3, y + 19, 16, 15, shirt); R(x + 9, y + 19, 4, 3, skin);
  E(x + 11, y + 10, 8, 9, skin);
  if (style === 0){ E(x + 11, y + 4, 9, 5, hair, false); R(x + 3, y + 4, 2, 8, hair); R(x + 17, y + 4, 2, 8, hair); }
  else if (style === 1){ E(x + 11, y + 4, 9, 5, hair, false); R(x + 2, y + 5, 3, 14, hair); R(x + 17, y + 5, 3, 14, hair); }
  else if (style === 2){ E(x + 11, y + 4, 8, 4, hair, false); E(x + 11, y - 2, 4, 3, hair, false); }
  else { E(x + 11, y + 3, 9, 4, hair, false); R(x + 3, y + 2, 16, 2, shirt); R(x + 3, y + 1, 10, 2, shirt); }
  const ey = y + 11;
  if (mood === 'happy'){ R(x + 7, ey, 2, 1, P.out); R(x + 13, ey, 2, 1, P.out); R(x + 9, ey + 3, 4, 1, P.out); R(x + 10, ey + 4, 2, 1, '#e86a5a'); }
  else if (mood === 'sad'){ R(x + 7, ey, 2, 2, P.out); R(x + 13, ey, 2, 2, P.out); R(x + 9, ey + 4, 4, 1, P.out); R(x + 8, ey + 3, 1, 1, P.out); R(x + 13, ey + 3, 1, 1, P.out); }
  else { R(x + 7, ey, 2, 2, P.out); R(x + 13, ey, 2, 2, P.out); R(x + 10, ey + 4, 2, 1, P.out); }
  R(x + 5, ey + 2, 2, 1, '#f4a3a3'); R(x + 15, ey + 2, 2, 1, '#f4a3a3');
}

/* ============================ โครงหน้าจอ ============================ */
function cfBuildUI(){
  document.body.insertAdjacentHTML('beforeend', `
  <section id="cfScreen" class="cf-screen" hidden>
    <header class="cf-head">
      <button class="dg-close" id="cfBack" aria-label="กลับไปห้องนั่งเล่น" title="กลับไปห้องนั่งเล่น">⌂</button>
      <div class="cf-title"><strong>☕ ร้านน้ำของเรา</strong><span id="cfSub">ปิดอยู่</span></div>
      <span class="cf-coins" id="cfCoins">🪙 0</span>
      <button class="btn soft cf-hbtn" id="cfStoreBtn">🛒 ร้านค้า</button>
      <button class="btn primary cf-hbtn" id="cfOpenBtn">เปิดร้าน</button>
    </header>
    <div class="cf-body">
      <div class="cf-front"><canvas id="cfFront" width="320" height="168" aria-label="หน้าร้าน แตะลูกค้าเพื่อทำเครื่องดื่ม"></canvas>
        <div class="cf-workers" id="cfWorkers"></div></div>
      <div class="cf-panel">
        <div id="cfQueueWrap"><div class="dg-label">ลูกค้าที่รออยู่</div><div class="cf-queue" id="cfQueue"></div><div class="cf-today" id="cfToday"></div></div>
        <div class="cf-closed" id="cfClosed" hidden></div>
      </div>
    </div>
    <div class="cf-toasts" id="cfToasts" aria-live="polite"></div>
  </section>

  <section id="cfMake" class="cf-modal" hidden>
    <div class="cf-mcard">
      <header class="cf-mhead"><span class="cf-mlogo">🥤</span><h2>ทำเครื่องดื่ม</h2><span class="cf-coins" id="cfMCoins">🪙 0</span><button class="dg-close" id="cfMClose" aria-label="ปิด">×</button></header>
      <div class="cf-mbody">
        <div class="cf-preview"><span class="cf-station-pill" id="cfStation"></span><canvas id="cfCup" width="56" height="72"></canvas><div class="cf-stamp" id="cfStamp" hidden></div></div>
        <div class="cf-mright">
          <div class="cf-order">
            <div class="cf-order-tabs" id="cfTabs"></div>
            <div class="cf-order-name" id="cfOrderName"></div>
            <div class="cf-recipe" id="cfRecipe"></div>
            <div class="cf-pbar"><i id="cfPBar"></i></div>
          </div>
          <div class="cf-steps" id="cfSteps"></div>
          <div class="cf-stepbody" id="cfStepBody"></div>
          <div class="cf-mfoot"><button class="btn soft" id="cfRestart">เริ่มแก้วใหม่</button><span class="cf-hint" id="cfHint"></span></div>
        </div>
      </div>
    </div>
  </section>

  <section id="cfStore" class="cf-modal" hidden>
    <div class="cf-mcard cf-store">
      <header class="cf-mhead"><span class="cf-mlogo">🛒</span><h2>ร้านค้า</h2><span class="cf-coins" id="cfSCoins">🪙 0</span><button class="dg-close" id="cfSClose" aria-label="ปิด">×</button></header>
      <p class="dg-note" id="cfStoreNote"></p>
      <div class="cf-store-list" id="cfStoreList"></div>
    </div>
  </section>`);

  CF.$('cfBack').onclick = cfClose;
  CF.$('cfOpenBtn').onclick = cfToggleOpen;
  CF.$('cfStoreBtn').onclick = cfOpenStore;
  CF.$('cfSClose').onclick = () => { CF.$('cfStore').hidden = true; };
  CF.$('cfMClose').onclick = cfCloseMaker;
  CF.$('cfRestart').onclick = () => { cfStopHold(); CF.drink = cfEmpty(); CF.result = null; CF.step = 'build'; CF.sub = 'cup'; CF.pick = {}; cfHintMsg(''); cfRenderMaker(); };
  CF.$('cfFront').addEventListener('pointerdown', cfFrontTap);
  document.addEventListener('keydown', e => {
    if (e.key !== 'Escape' || CF.$('cfScreen').hidden) return;
    if (!CF.$('cfStore').hidden) CF.$('cfStore').hidden = true; else if (!CF.$('cfMake').hidden) cfCloseMaker(); else cfClose();
  });
  CF.fctx = CF.$('cfFront').getContext('2d'); CF.fctx.imageSmoothingEnabled = false;
  CF.cctx = CF.$('cfCup').getContext('2d'); CF.cctx.imageSmoothingEnabled = false;
}

/* ============================ เปิด / ปิดหน้าร้าน ============================ */
function cfOpen(){
  if (!sb){ toast('ยังไม่ได้เชื่อมต่อเซิร์ฟเวอร์'); return; }
  audioInit();
  CF.open = true; CF.$('cfScreen').hidden = false;
  cfSync(); clearInterval(CF.timers.sync); CF.timers.sync = setInterval(() => { if (!document.hidden) cfSync(); }, 3000);
  cancelAnimationFrame(CF.raf); const loop = () => { if (!CF.open) return; cfFrame(); CF.raf = requestAnimationFrame(loop); }; CF.raf = requestAnimationFrame(loop);
}
function cfClose(){
  CF.open = false; CF.$('cfScreen').hidden = true; CF.$('cfMake').hidden = true; CF.$('cfStore').hidden = true;
  clearInterval(CF.timers.sync); cancelAnimationFrame(CF.raf); cfUnclaim();
}
async function cfSync(){
  if (CF.syncing) return; CF.syncing = true;
  try { cfApply(await dgRpc('cafe_get_state', { p_player_id: ME.id, p_name: dgMeName(), p_here: CF.open })); }
  catch (e){ if (!CF.st) toast('โหลดร้านไม่สำเร็จ: ' + dgError(e)); }
  finally { CF.syncing = false; }
}
function cfApply(st){
  if (!st) return;
  if (st.server_now) CF.skew = Date.parse(st.server_now) - Date.now();
  const was = CF.st;
  CF.st = st; CF.lastSync = Date.now();
  // เพื่อนเสิร์ฟ -> เด้งข้อความ
  (st.customers || []).forEach(c => {
    const key = st.day + ':' + c.idx;
    if (c.served_at && !CF.seenServed.has(key)){ CF.seenServed.add(key); if (was && c.served_by !== ME.id) cfToast('✨ ' + c.served_name + ' เสิร์ฟ ' + cfLookName(c.look) + ' ได้ ' + c.coins + ' แต้ม'); }
  });
  if (was && was.open !== st.open){
    if (st.open) cfToast('ร้านเปิดแล้ว! ลูกค้ากำลังมา'); else { cfToast('ร้านปิดแล้ว'); if (!CF.$('cfMake').hidden && !CF.result) cfCloseMaker(); }
  }
  // ลูกค้าที่กำลังทำให้ กลับไปแล้ว/มีคนเสิร์ฟแล้ว
  if (CF.sel && !CF.result){ const c = cfCust(CF.sel); if (!c || c.served_at){ if (!CF.$('cfMake').hidden && c && c.served_by !== ME.id) cfHintMsg(c.served_name + ' เสิร์ฟคนนี้ไปแล้ว เลือกลูกค้าคนอื่นได้'); } }
  cfRender();
}
const cfCust = idx => CF.st && (CF.st.customers || []).find(c => c.idx === idx);
function cfWaiting(){
  const now = cfNow();
  return (CF.st && CF.st.open ? CF.st.customers : []).filter(c => !c.served_at && Date.parse(c.arrive_at) <= now && Date.parse(c.leave_at) > now);
}

/* ============================ วาดหน้าร้าน ============================ */
function cfSlots(){
  // ลูกค้าที่ยืนอยู่หน้าต่าง: รออยู่ + เพิ่งได้ของ/เพิ่งเดินหนี (โชว์ต่ออีก 2.5 วิ)
  const now = cfNow(), list = [];
  (CF.st && CF.st.open ? CF.st.customers : []).forEach(c => {
    const a = Date.parse(c.arrive_at), l = Date.parse(c.leave_at), s = c.served_at ? Date.parse(c.served_at) : 0;
    if (a > now) return;
    if (s){ if (now - s < 2500) list.push({ c, mood: 'happy', fade: (now - s) / 2500 }); return; }
    if (l > now) list.push({ c, mood: (l - now) / (l - a) < .25 ? 'sad' : 'wait', walk: Math.min(1, (now - a) / 1200) });
    else if (now - l < 2500) list.push({ c, mood: 'sad', fade: (now - l) / 2500, gone: true });
  });
  return list.slice(0, 5);
}
function cfFrame(){
  const g = CF.fctx; if (!g || !CF.st) return;
  const { R, E, RR } = cfKit(g), t = performance.now(), open = CF.st.open;
  g.clearRect(0, 0, 320, 168);
  // ผนังด้านใน
  R(0, 0, 320, 168, P.wall); R(0, 0, 320, 4, P.wallD);
  for (let x = 0; x < 320; x += 16) R(x, 4, 1, 16, P.wallS);
  // หน้าต่างบริการ
  R(14, 20, 292, 96, P.frame); R(18, 24, 284, 88, '#9fd3ec');
  const sky = g.createLinearGradient(0, 24, 0, 90); sky.addColorStop(0, '#9fd3ec'); sky.addColorStop(1, '#d9f0f7'); g.fillStyle = sky; g.fillRect(18, 24, 284, 66);
  [[40, 34], [150, 30], [250, 40]].forEach(([cx, cy], i) => { const ox = ((t / 90 + i * 70) % 340) - 20; E(cx + ox - 40, cy, 12, 4, '#fff', false); E(cx + ox - 32, cy - 3, 7, 4, '#fff', false); });
  R(18, 78, 284, 10, '#b7c9a4'); for (let x = 22; x < 300; x += 26) { E(x, 78, 9, 6, '#8fb07a', false); }
  R(18, 88, 284, 24, '#c9b9a0'); for (let x = 18; x < 302; x += 20) R(x, 88, 1, 24, '#b7a68c'); R(18, 99, 284, 1, '#b7a68c');
  // กันสาดลายทาง
  for (let x = 14; x < 306; x += 12){ R(x, 20, 12, 8, (x / 12) % 2 ? '#f6efe3' : '#e86a5a'); E(x + 6, 28, 6, 2, (x / 12) % 2 ? '#f6efe3' : '#e86a5a', false); }
  R(14, 20, 292, 1, P.out);
  // ลูกค้า
  const slots = cfSlots(); CF.hit = [];
  slots.forEach((s, i) => {
    const x0 = 80 + i * 40, x = Math.round(x0 + (1 - (s.walk ?? 1)) * 120 + (s.fade ? (s.gone ? -1 : 1) * s.fade * 60 : 0)), y = 76;
    g.globalAlpha = s.fade ? 1 - s.fade : 1;
    cfDrawCustomer(g, s.c.look, x, y, s.mood, t);
    if (!s.fade){
      // บับเบิลเมนู + เวลาที่เหลือ
      const bx = x - 4, by = y - 26; RR(bx, by, 30, 22, 4, '#fff'); R(bx + 12, by + 21, 4, 3, '#fff'); R(bx + 12, by + 24, 2, 1, P.out);
      g.save(); g.translate(bx + 15, by + 19); g.scale(.3, .3); cfDrawCup(g, s.c.ord, 0, 0); g.restore();
      if (s.c.ord.rush){ R(bx - 3, by - 3, 7, 9, '#f2c94c'); R(bx - 1, by - 1, 3, 5, '#fff'); }
      const left = Math.max(0, (Date.parse(s.c.leave_at) - cfNow()) / (Date.parse(s.c.leave_at) - Date.parse(s.c.arrive_at)));
      R(bx + 3, by + 18, 24, 2, '#e9dccb'); R(bx + 3, by + 18, Math.round(24 * left), 2, left < .25 ? '#e0643c' : left < .5 ? '#f2c94c' : '#3fa89a');
      const cl = CF.claims[s.c.idx]; if (cl && cl.until > Date.now()){ R(bx + 22, by - 3, 9, 9, P.out); R(bx + 23, by - 2, 7, 7, dgColor(cl.by)); }
      if (CF.sel === s.c.idx && !CF.$('cfMake').hidden) RR(x - 3, y + 36, 28, 4, 2, '#f2c94c', false);
      CF.hit.push({ x0: x - 6, x1: x + 28, idx: s.c.idx });
    } else if (s.mood === 'happy'){ g.fillStyle = '#e86a8a'; R(x + 8, y - 8 - s.fade * 10, 3, 3, '#e86a8a'); R(x + 12, y - 8 - s.fade * 10, 3, 3, '#e86a8a'); R(x + 9, y - 6 - s.fade * 10, 5, 3, '#e86a8a'); R(x + 10, y - 3 - s.fade * 10, 3, 2, '#e86a8a'); }
    g.globalAlpha = 1;
  });
  // ชัตเตอร์ตอนปิด
  if (!open){
    for (let y = 24; y < 108; y += 4){ R(18, y, 284, 4, '#b8bcc4'); R(18, y + 3, 284, 1, '#8e939c'); }
    RR(118, 52, 84, 26, 4, '#6b4226'); RR(121, 55, 78, 20, 3, '#f3e2bd', false);
    g.fillStyle = P.out; g.font = 'bold 12px Mitr, sans-serif'; g.textAlign = 'center'; g.fillText('ปิดอยู่จ้า', 160, 70);
  }
  // เคาน์เตอร์
  R(0, 112, 320, 56, P.wood); R(0, 112, 320, 7, P.woodL); R(0, 119, 320, 2, P.woodD);
  for (let x = 0; x < 320; x += 40) R(x, 121, 1, 47, P.woodD);
  // ของบนเคาน์เตอร์
  O2(g, 10, 98, 26, 16, '#5a5f6a'); R(14, 101, 18, 6, '#a7f0c4'); R(13, 110, 20, 3, '#3d424c');
  for (let i = 0; i < 4; i++){ R(48 + i * 3, 100 - i * 3, 12, 14, P.out); R(49 + i * 3, 101 - i * 3, 10, 12, '#f6f6f2'); }
  if (cfHas('blender')){ R(272, 92, 14, 3, P.out); R(270, 95, 18, 16, P.out); R(271, 95, 16, 15, '#cfe8f5'); R(273, 101, 12, 8, '#f4a3bd'); R(268, 110, 22, 4, '#5b7fc4'); }
  const jar = cfLvl('jar'); R(292, 98, 18, 16, P.out); R(293, 99, 16, 14, '#dff3f0'); for (let i = 0; i < jar * 3 + 1; i++) E(297 + (i * 5) % 10, 110 - Math.floor(i / 2) * 2, 2, 1, '#f2c94c', false);
  if (cfLvl('sign')){ R(140, 6, 40, 12, P.out); R(141, 7, 38, 10, '#e8954a'); for (let i = 0; i < cfLvl('sign'); i++) R(150 + i * 8, 10, 4, 4, '#fff3dc'); }
  if (open){ RR(128, 128, 64, 20, 4, '#3fa89a'); g.fillStyle = '#fff'; g.font = 'bold 11px Mitr, sans-serif'; g.textAlign = 'center'; g.fillText('เปิดแล้ว', 160, 142); }
  // อัปเดตแถบเวลาในรายการคิวทุกเฟรม (ถูกกว่าวาดใหม่ทั้งหมด)
  document.querySelectorAll('#cfQueue [data-idx]').forEach(el => {
    const c = cfCust(+el.dataset.idx); if (!c) return;
    const left = Math.max(0, (Date.parse(c.leave_at) - cfNow()) / (Date.parse(c.leave_at) - Date.parse(c.arrive_at)));
    const bar = el.querySelector('i'); if (bar){ bar.style.width = left * 100 + '%'; bar.className = left < .25 ? 'low' : left < .5 ? 'mid' : ''; }
  });
  if (!CF.$('cfMake').hidden && CF.sel){ const c = cfCust(CF.sel), bar = CF.$('cfPBar'); if (c && !c.served_at){ const left = Math.max(0, (Date.parse(c.leave_at) - cfNow()) / (Date.parse(c.leave_at) - Date.parse(c.arrive_at))); bar.style.width = left * 100 + '%'; bar.className = left < .25 ? 'low' : left < .5 ? 'mid' : ''; } else bar.style.width = '0%'; }
  // คิวเปลี่ยน (มีคนมา/กลับ) -> วาดรายการใหม่
  const sig = cfWaiting().map(c => c.idx).join(',');
  if (sig !== CF.qsig){ CF.qsig = sig; cfRenderQueue(); }
}
function O2(g, x, y, w, h, c){ const { R } = cfKit(g); R(x, y, w, h, P.out); R(x + 1, y + 1, w - 2, h - 2, c); }
function cfFrontTap(e){
  if (!CF.st || !CF.st.open) return;
  const r = e.currentTarget.getBoundingClientRect(), x = (e.clientX - r.left) / r.width * 320, y = (e.clientY - r.top) / r.height * 168;
  if (y > 118) return;
  const h = (CF.hit || []).find(h => x >= h.x0 && x <= h.x1); if (h) cfOpenMaker(h.idx);
}

/* ============================ แผงข้าง: คิว / สรุปวัน ============================ */
function cfRender(){
  const st = CF.st; if (!st) return;
  CF.$('cfCoins').textContent = CF.$('cfMCoins').textContent = CF.$('cfSCoins').textContent = '🪙 ' + st.coins;
  CF.$('cfSub').textContent = st.open ? 'วันที่ ' + st.day + ' · เปิดอยู่' : 'ปิดอยู่ · ขายไปแล้ว ' + st.total_served + ' แก้ว';
  CF.$('cfOpenBtn').textContent = st.open ? 'ปิดร้าน' : 'เปิดร้าน';
  CF.$('cfOpenBtn').className = 'btn cf-hbtn ' + (st.open ? 'soft' : 'primary');
  CF.$('cfStoreBtn').disabled = false;
  const w = CF.$('cfWorkers'); w.replaceChildren();
  (st.workers || []).forEach(p => { const ch = dgEl('span', 'cf-worker', p.name + (p.player_id === ME.id ? ' (คุณ)' : '')); ch.style.borderColor = dgColor(p.player_id); w.appendChild(ch); });
  CF.$('cfQueueWrap').hidden = !st.open; CF.$('cfClosed').hidden = st.open;
  if (st.open){
    const td = st.today || {};
    CF.$('cfToday').textContent = 'วันนี้: เสิร์ฟ ' + (td.served || 0) + ' แก้ว · เพอร์เฟกต์ ' + (td.perfect || 0) + ' · ลูกค้าหนี ' + (td.missed || 0) + ' · ได้ ' + (td.earned || 0) + ' แต้ม';
    CF.qsig = null;
  } else cfRenderClosed();
  if (!CF.$('cfMake').hidden) cfRenderMaker();
  if (!CF.$('cfStore').hidden) cfRenderStore();
}
function cfRenderQueue(){
  const box = CF.$('cfQueue'); box.replaceChildren();
  const list = cfWaiting();
  if (!list.length){ box.appendChild(dgEl('div', 'dg-empty', 'ยังไม่มีลูกค้า รอแป๊บหนึ่งนะ…')); return; }
  list.forEach(c => {
    const row = dgEl('button', 'cf-qrow'); row.type = 'button'; row.dataset.idx = c.idx;
    const cv = document.createElement('canvas'); cv.width = 44; cv.height = 62; const g = cv.getContext('2d'); g.imageSmoothingEnabled = false; cfDrawCup(g, c.ord, 22, 59);
    const info = dgEl('span', 'cf-qinfo'); info.append(dgEl('b', '', '#' + c.idx + ' ' + cfLookName(c.look) + (c.ord.rush ? ' ⚡ รีบ' : '')), dgEl('span', '', cfDrinkName(c.ord) + ' · ' + c.price + ' แต้ม'));
    const cl = CF.claims[c.idx]; if (cl && cl.until > Date.now() && cl.by !== ME.id) info.appendChild(dgEl('small', '', '✍️ ' + cl.name + ' กำลังทำ'));
    const bar = dgEl('span', 'cf-qbar'); bar.appendChild(document.createElement('i'));
    info.appendChild(bar); row.append(cv, info); row.onclick = () => cfOpenMaker(c.idx); box.appendChild(row);
  });
}
function cfRenderClosed(){
  const st = CF.st, box = CF.$('cfClosed'); box.replaceChildren();
  const d = st.last_day;
  if (d && d.day){
    box.appendChild(dgEl('h3', '', 'สรุปวันที่ ' + d.day));
    [['เสิร์ฟ', d.served + ' แก้ว'], ['เพอร์เฟกต์', d.perfect + ' แก้ว'], ['ลูกค้าหนี', d.missed + ' คน'], ['ได้แต้ม', d.earned + ' 🪙'], ['สถิติวันที่ดีที่สุด', st.best_day + ' 🪙']]
      .forEach(([a, b]) => { const r = dgEl('div', 'dg-score-row'); r.append(dgEl('span', 'dg-score-name', a), dgEl('strong', 'dg-score-points', b)); box.appendChild(r); });
  } else box.appendChild(dgEl('h3', '', 'ร้านใหม่ของเรา!'));
  box.appendChild(dgEl('p', 'dg-note', 'กด "เปิดร้าน" แล้วลูกค้าจะเริ่มมาที่หน้าต่าง แตะลูกค้าเพื่อทำเครื่องดื่ม ทุกคนในห้องช่วยกันได้ แต้มรวมเป็นของร้าน · ซื้อของในร้านค้าได้ตอนปิดร้าน · ถ้าทุกคนออกจากร้าน ร้านจะปิดเองใน 90 วินาที'));
}
function cfToast(text){
  const box = CF.$('cfToasts'), el = dgEl('div', 'cf-toast', text); box.appendChild(el);
  setTimeout(() => el.classList.add('out'), 2600); setTimeout(() => el.remove(), 3100);
  while (box.children.length > 3) box.firstChild.remove();
}

/* ============================ เปิด/ปิดร้าน, ร้านค้า ============================ */
async function cfToggleOpen(){
  if (CF.busy || !CF.st) return;
  if (CF.st.open && !confirm('ปิดร้านตอนนี้ใช่ไหม? ลูกค้าที่รออยู่จะกลับบ้าน')) return;
  CF.busy = true;
  try { cfApply(await dgRpc(CF.st.open ? 'cafe_close' : 'cafe_open', CF.st.open ? { p_player_id: ME.id } : { p_player_id: ME.id, p_name: dgMeName() })); cfBroadcast('state', { open: CF.st.open }); if (CF.st.open) sfxTurn(); }
  catch (e){ toast(dgError(e)); }
  finally { CF.busy = false; }
}
function cfOpenStore(){ CF.$('cfStore').hidden = false; cfRenderStore(); }
function cfRenderStore(){
  const st = CF.st, box = CF.$('cfStoreList'); if (!st) return;
  CF.$('cfStoreNote').textContent = st.open ? 'ซื้อของได้ตอนปิดร้านเท่านั้น (เมนูจะได้ไม่เปลี่ยนกลางวัน)' : 'ของที่ซื้อแล้วใช้ได้ตลอด ส่วนผสมใหม่ = ลูกค้าสั่งเมนูใหม่ได้ (แพงขึ้น)';
  box.replaceChildren();
  const groups = [['cup', 'แก้วพิเศษ'], ['base', 'ฐานเครื่องดื่ม'], ['mix', 'ไซรัป / นม'], ['boba', 'ไข่มุก / บุก'], ['top', 'ท็อปปิ้ง'], ['machine', 'เครื่อง'], ['upgrade', 'อัปเกรดร้าน']];
  groups.forEach(([cat, title]) => {
    box.appendChild(dgEl('div', 'dg-label cf-sgroup', title));
    const grid = dgEl('div', 'cf-sgrid');
    (st.items || []).filter(it => it.cat === cat && !(cat === 'cup' && !it.cost)).forEach(it => {
      const card = dgEl('div', 'cf-sitem'), cv = document.createElement('canvas'); cfPaintIcon(cv, it.id);
      const info = dgEl('div', 'cf-sinfo'); info.appendChild(dgEl('b', '', cfName(it.id)));
      let btn;
      if (cat === 'upgrade'){
        const lv = cfLvl(it.id); info.appendChild(dgEl('small', '', (CF_INFO[it.id][2] || '') + ' · เลเวล ' + lv + '/3'));
        btn = dgEl('button', 'btn ' + (lv >= 3 ? 'soft' : 'primary'), lv >= 3 ? 'เต็มแล้ว' : '🪙 ' + it.costs[lv]); btn.disabled = lv >= 3 || st.open || st.coins < it.costs[lv];
      } else {
        const own = cfHas(it.id); info.appendChild(dgEl('small', '', cat === 'machine' ? 'ลูกค้าสั่งเมนูปั่น (เนียน/เกล็ด) ได้ +' + it.price + ' แต้ม' : cat === 'cup' ? CF_INFO[it.id][2] : 'ขายได้ ' + it.price + ' แต้ม/ที่'));
        btn = dgEl('button', 'btn ' + (own ? 'soft' : 'primary'), own ? 'มีแล้ว ✓' : '🪙 ' + it.cost); btn.disabled = own || st.open || st.coins < it.cost;
      }
      btn.onclick = () => cfBuy(it.id);
      card.append(cv, info, btn); grid.appendChild(card);
    });
    box.appendChild(grid);
  });
}
async function cfBuy(id){
  if (CF.busy) return; CF.busy = true;
  try { cfApply(await dgRpc('cafe_buy', { p_player_id: ME.id, p_item: id })); sfxDone(); cfToast('ได้ ' + cfName(id) + ' แล้ว!'); cfBroadcast('state'); }
  catch (e){ toast(dgError(e)); }
  finally { CF.busy = false; }
}

/* ============================ แผงทำเครื่องดื่ม ============================
   แท็บหลัก: ส่วนผสม (แก้ว → เทน้ำ → น้ำแข็ง → ไซรัป → ไข่มุก) / ปั่น / ท็อปปิ้ง (วิปครีม → โรย) / เสิร์ฟ
   มินิเกม: กดค้างเทให้ถึงเส้น, แตะปั๊มไซรัป (สูงสุด 5), ตักไข่มุก (3), ปั่นปล่อยในช่อง, กดค้างวิปครีม 3 ระดับ, แตะโรย (5) */
const CF_LIMIT = { mix: 5, boba: 3, top: 5 };
const CF_SUB = { build: [['cup', 'แก้ว'], ['pour', 'เทน้ำ'], ['ice', 'น้ำแข็ง'], ['syrup', 'ไซรัป'], ['boba', 'ไข่มุก']], top: [['cream', 'วิปครีม'], ['sprinkle', 'โรยหน้า']] };
const CF_POUR_SEC = { cup_s: 1.5, cup_m: 1.9, cup_l: 2.4, mason: 2.1, gold: 1.9 };
const CF_CREAM_BANDS = [[15, 40], [40, 70], [70, 95]];
function cfOpenMaker(idx){
  const c = cfCust(idx); if (!c || c.served_at) return;
  if (CF.sel !== idx || CF.result){ CF.drink = cfEmpty(); CF.step = 'build'; CF.sub = 'cup'; CF.result = null; CF.pick = {}; }
  CF.sel = idx; CF.$('cfMake').hidden = false; cfHintMsg('');
  cfBroadcast('claim', { idx, name: dgMeName() }); CF.claims[idx] = { by: ME.id, name: dgMeName(), until: Date.now() + 45000 };
  cfRenderMaker();
}
function cfCloseMaker(){ cfStopHold(); CF.$('cfMake').hidden = true; cfUnclaim(); if (CF.result){ CF.result = null; CF.sel = null; } }
function cfUnclaim(){ if (CF.sel){ cfBroadcast('unclaim', { idx: CF.sel }); delete CF.claims[CF.sel]; } }
function cfHintMsg(t){ CF.hintText = t; const h = CF.$('cfHint'); if (h) h.textContent = t; }
function cfSteps(){ const s = [['build', 'ส่วนผสม'], ['top', 'ท็อปปิ้ง'], ['serve', 'เสิร์ฟ']]; if (cfHas('blender')) s.splice(1, 0, ['blend', 'ปั่น']); return s; }
const cfOwned = cat => (CF.st.items || []).filter(it => it.cat === cat && cfHas(it.id));
const cfFillOk = (o, d) => d.base === o.base && d.fill < 100 && Math.abs(d.fill - (o.line || 80)) <= 4;
/* สูตรที่สั่งเทียบกับแก้วที่ทำ: ใช้ทั้งชิปสูตรและติ๊กถูกบนแท็บ */
function cfMatch(o, d){
  const r = [{ g: 'build', id: o.size || 'cup_m', n: 1, ok: d.size === (o.size || 'cup_m'), label: cfName(o.size || 'cup_m') }];
  r.push({ g: 'build', id: o.base, n: 1, ok: cfFillOk(o, d), label: cfName(o.base) + ' ถึงเส้น' });
  r.push({ g: 'build', id: 'ice', n: o.ice, ok: !!d.ice === !!o.ice, label: o.ice ? 'น้ำแข็ง' : 'ไม่ใส่น้ำแข็ง' });
  const items = o.items || {}, keys = new Set([...Object.keys(items), ...Object.keys(d.items || {})]);
  keys.forEach(k => { const cat = (cfItem(k) || {}).cat; if (!items[k] && !(d.items || {})[k]) return;
    r.push({ g: cat === 'top' ? 'top' : 'build', id: k, n: items[k] || 0, ok: (d.items[k] || 0) === (items[k] || 0), label: items[k] ? cfName(k) + ' ×' + items[k] : 'ไม่ได้สั่ง ' + cfName(k) }); });
  if (o.blend || d.blend) r.push({ g: 'blend', id: o.blend === 2 ? 'chunky' : o.blend ? 'smooth' : 'blender', n: 1, ok: d.blend === (o.blend || 0) && (!o.blend || d.blendq >= 80), label: o.blend === 2 ? 'ปั่นเกล็ด' : o.blend ? 'ปั่นเนียน' : 'ไม่ได้สั่งปั่น' });
  if (o.cream || d.cream) r.push({ g: 'top', id: 'whip', n: o.cream || 0, ok: (d.cream || 0) === (o.cream || 0), label: 'วิป' + (o.cream ? CF_CREAM[o.cream] : ' ไม่ได้สั่ง') });
  return r;
}
function cfGroupOk(o, d, g){ return cfMatch(o, d).filter(m => m.g === g).every(m => m.ok); }
function cfDrawPreview(){
  const d = CF.drink || cfEmpty(), c = cfCust(CF.sel), g = CF.cctx;
  g.clearRect(0, 0, 56, 72);
  cfDrawCup(g, d.size ? d : Object.assign({}, d, { size: 'cup_m' }), 28, 69, CF.sub === 'pour' && CF.step === 'build' && c ? { line: c.ord.line || 80 } : null);
  if (!d.size){ g.globalAlpha = .5; g.fillStyle = '#fff8f2'; g.fillRect(0, 0, 56, 72); g.globalAlpha = 1; }
}
function cfRenderMaker(){
  const c = cfCust(CF.sel), d = CF.drink || (CF.drink = cfEmpty());
  const tabs = CF.$('cfTabs'); tabs.replaceChildren();
  cfWaiting().forEach(w => { const b = dgEl('button', 'cf-tab' + (w.idx === CF.sel ? ' on' : ''), '#' + w.idx + (w.ord.rush ? '⚡' : '')); b.onclick = () => cfOpenMaker(w.idx); tabs.appendChild(b); });
  if (!c){ CF.$('cfOrderName').textContent = 'ลูกค้าคนนี้ไม่อยู่แล้ว'; CF.$('cfRecipe').replaceChildren(); CF.$('cfStepBody').replaceChildren(); return; }
  CF.$('cfOrderName').textContent = '#' + c.idx + ' · ' + cfLookName(c.look) + (c.ord.rush ? ' ⚡ รีบ (ทิปเยอะ)' : '') + ' · ' + c.price + ' แต้ม';
  const rec = CF.$('cfRecipe'); rec.replaceChildren();
  cfMatch(c.ord, d).forEach(m => {
    if (!m.n && m.ok && m.id !== 'ice') return;
    const ch = dgEl('span', 'cf-rchip' + (m.ok ? ' ok' : '') + (!m.n && m.id !== 'ice' ? ' extra' : '')), cv = document.createElement('canvas'); cfPaintIcon(cv, m.id);
    ch.append(cv, dgEl('span', '', m.label)); rec.appendChild(ch);
  });
  const steps = CF.$('cfSteps'); steps.replaceChildren();
  cfSteps().forEach(([id, label]) => {
    const done = id !== 'serve' && cfGroupOk(c.ord, d, id) && (id !== 'build' || d.size);
    const b = dgEl('button', 'cf-step' + (CF.step === id ? ' on' : '') + (done && CF.step !== id ? ' done' : ''), (done && CF.step !== id ? '✓ ' : '') + label);
    b.onclick = () => { if (CF.result) return; cfStopHold(); cfHintMsg(''); CF.step = id; CF.sub = (CF_SUB[id] || [[null]])[0][0]; cfRenderMaker(); };
    steps.appendChild(b);
  });
  const body = CF.$('cfStepBody'); body.replaceChildren();
  CF.$('cfStamp').hidden = !CF.result; CF.$('cfRestart').hidden = !!CF.result;
  const station = CF.$('cfStation'); station.textContent = '';
  cfDrawPreview();
  if (CF.result){ station.textContent = '✨ เสิร์ฟแล้ว'; cfRenderResult(body); return; }
  // แถบสถานีย่อย
  const subs = CF_SUB[CF.step];
  if (subs){
    const row = dgEl('div', 'cf-subs');
    subs.forEach(([id, label]) => { const b = dgEl('button', 'cf-sub' + (CF.sub === id ? ' on' : ''), label); b.onclick = () => { cfStopHold(); cfHintMsg(''); CF.sub = id; cfRenderMaker(); }; row.appendChild(b); });
    body.appendChild(row);
  }
  const key = CF.step === 'build' || CF.step === 'top' ? CF.sub : CF.step;
  station.textContent = { cup: '🥤 เลือกแก้ว', pour: '🫗 เทน้ำ', ice: '🧊 น้ำแข็ง', syrup: '🍯 ไซรัป', boba: '⚫ ไข่มุก', blend: '🌀 เครื่องปั่น', cream: '🍦 วิปครีม', sprinkle: '✨ โรยหน้า', serve: '🛎 เสิร์ฟ' }[key] || '';
  const area = dgEl('div', 'cf-station'); body.appendChild(area);
  ({ cup: cfStCup, pour: cfStPour, ice: cfStIce, syrup: cfStPump, boba: cfStPump, blend: cfStBlend, cream: cfStCream, sprinkle: cfStPump, serve: cfStServe })[key](area, c, d, key);
  if (subs){
    const i = subs.findIndex(s => s[0] === CF.sub), next = dgEl('button', 'btn primary cf-next', 'ถัดไป ✓');
    next.onclick = () => { cfStopHold(); cfHintMsg(''); if (i < subs.length - 1) CF.sub = subs[i + 1][0]; else { const st = cfSteps(), j = st.findIndex(s => s[0] === CF.step); CF.step = st[j + 1][0]; CF.sub = (CF_SUB[CF.step] || [[null]])[0][0]; } cfRenderMaker(); };
    body.appendChild(next);
  }
  CF.$('cfHint').textContent = CF.hintText || '';
}
const cfClick = () => tone(520 + Math.random() * 120, 0, .05, 'sine', .05);
function cfChoice(area, list, sel, onPick, badge){
  const gr = dgEl('div', 'cf-igrid');
  list.forEach(id => { const b = dgEl('button', 'cf-ibtn' + (sel === id ? ' on' : '')), cv = document.createElement('canvas'); cfPaintIcon(cv, id);
    b.append(cv, dgEl('span', '', cfName(id))); const n = badge && badge(id); if (n) b.appendChild(dgEl('em', '', '×' + n));
    b.onclick = () => { cfClick(); onPick(id); cfRenderMaker(); }; gr.appendChild(b); });
  area.appendChild(gr);
}
function cfStCup(area, c, d){
  const owned = (CF.st.items || []).filter(it => it.cat === 'cup' && cfHas(it.id)).map(it => it.id);
  cfChoice(area, owned, d.size, id => { if (d.size !== id && d.fill > 0){ d.fill = 0; cfHintMsg('เปลี่ยนแก้ว น้ำที่เทไว้เทใหม่นะ'); } d.size = id; });
  cfHintMsg(d.size ? '' : 'เลือกแก้วก่อน!');
}
/* กดค้างค้างเท ปล่อยให้พอดีเส้น — ใช้ร่วมกับวิปครีม (gauge แนวตั้ง) */
function cfGauge(marks, level, color){
  const g = dgEl('div', 'cf-gauge'), fillEl = dgEl('i', ''); fillEl.style.height = Math.min(100, level) + '%'; fillEl.style.background = color;
  g.appendChild(fillEl);
  marks.forEach(([pos, label, on]) => { const m = dgEl('span', 'cf-mark' + (on ? ' on' : ''), label); m.style.bottom = pos + '%'; g.appendChild(m); });
  return { el: g, set: v => { fillEl.style.height = Math.min(100, v) + '%'; } };
}
function cfHoldButton(label, sub, onTick, onEnd, disabled){
  const b = dgEl('button', 'cf-hold'), t = dgEl('b', '', label); b.append(t, dgEl('small', '', sub)); b.disabled = !!disabled;
  const start = e => { e.preventDefault(); if (CF.hold || b.disabled) return; try { b.setPointerCapture(e.pointerId); } catch (_){}
    b.classList.add('down'); let last = performance.now();
    CF.hold = { stop: () => { clearInterval(CF.hold.iv); b.classList.remove('down'); CF.hold = null; onEnd(); } };
    CF.hold.iv = setInterval(() => { const now = performance.now(); onTick((now - last) / 1000); last = now; }, 30); };
  const stop = () => { if (CF.hold) CF.hold.stop(); };
  b.addEventListener('pointerdown', start); b.addEventListener('pointerup', stop); b.addEventListener('pointercancel', stop); b.addEventListener('lostpointercapture', stop);
  b.addEventListener('contextmenu', e => e.preventDefault());
  return b;
}
function cfStopHold(){ if (CF.hold) CF.hold.stop(); }
function cfStPour(area, c, d){
  const line = c.ord.line || 80;
  area.appendChild(dgEl('div', 'dg-label', 'เลือกน้ำ'));
  cfChoice(area, cfOwned('base').map(it => it.id), d.base, id => { if (d.base !== id){ if (d.fill > 0) cfHintMsg('เปลี่ยนน้ำ เทใหม่ตั้งแต่ต้น'); d.base = id; d.fill = 0; } });
  const row = dgEl('div', 'cf-pour'), gauge = cfGauge([[line, 'เส้น', true]], d.fill, d.base ? CF_INFO[d.base][1] : '#eee');
  const sec = CF_POUR_SEC[d.size || 'cup_m'];
  const btn = cfHoldButton('กดค้างเพื่อเท', d.base ? cfName(d.base) : 'เลือกน้ำก่อน', dt => {
    d.fill = Math.min(100, d.fill + dt * 100 / sec); gauge.set(d.fill); cfDrawPreview();
    if (d.fill >= 100){ cfStopHold(); }
  }, () => {
    const diff = Math.abs(d.fill - line);
    cfHintMsg(d.fill >= 100 ? 'ล้นแก้ว! กด "เทออก" แล้วเทใหม่' : diff <= 4 ? 'พอดีเป๊ะ! ✨' : d.fill < line ? 'ยังไม่ถึงเส้น กดค้างเทเพิ่มได้' : 'เกินเส้นไปนิด');
    if (d.fill < 100 && diff <= 4) sfxSnap(); cfRenderMaker();
  }, !d.base || !d.size);
  const side = dgEl('div', 'cf-pside'); side.append(btn);
  const out = dgEl('button', 'btn soft', 'เทออก'); out.disabled = !d.fill; out.onclick = () => { d.fill = 0; cfHintMsg(''); cfRenderMaker(); };
  side.append(dgEl('div', 'cf-pinfo', d.fill ? 'เทแล้ว ' + Math.round(d.fill) + '% (เส้นอยู่ที่ ' + line + '%)' : 'ปล่อยมือตอนน้ำถึงเส้นพอดี'), out);
  row.append(gauge.el, side); area.appendChild(row);
  if (!d.size) cfHintMsg('เลือกแก้วก่อนนะ');
}
function cfStIce(area, c, d){
  const row = dgEl('div', 'cf-igrid cf-big');
  [[1, 'ใส่น้ำแข็ง'], [0, 'ไม่ใส่']].forEach(([v, label]) => { const b = dgEl('button', 'cf-ibtn' + ((d.ice || 0) === v ? ' on' : '')), cv = document.createElement('canvas'); cfPaintIcon(cv, v ? 'ice' : 'cup_m');
    b.append(cv, dgEl('span', '', label)); b.onclick = () => { cfClick(); d.ice = v; cfRenderMaker(); }; row.appendChild(b); });
  area.appendChild(row);
  area.appendChild(dgEl('p', 'dg-note', 'ออเดอร์: ' + (c.ord.ice ? 'ใส่น้ำแข็ง' : 'ไม่ใส่น้ำแข็ง') + (cfHas('blender') ? ' · เมนูปั่นต้องใส่น้ำแข็ง' : '')));
}
/* ไซรัป / ไข่มุก / โรยหน้า: เลือกของ แล้วแตะปุ่มใหญ่ทีละครั้ง */
function cfStPump(area, c, d, key){
  const cat = { syrup: 'mix', boba: 'boba', sprinkle: 'top' }[key], max = CF_LIMIT[cat], owned = cfOwned(cat).map(it => it.id);
  const ordered = owned.filter(id => (c.ord.items || {})[id]);
  if (!CF.pick[cat] || !owned.includes(CF.pick[cat])) CF.pick[cat] = ordered[0] || owned[0];
  const id = CF.pick[cat];
  cfChoice(area, owned, id, x => { CF.pick[cat] = x; }, x => d.items[x] || 0);
  if (!id) return;
  const n = d.items[id] || 0, want = (c.ord.items || {})[id] || 0;
  const verb = { syrup: 'ปั๊ม', boba: 'ตัก', sprinkle: 'โรย' }[key];
  const row = dgEl('div', 'cf-pump');
  const big = dgEl('button', 'cf-hold cf-tap'), cv = document.createElement('canvas'); cfPaintIcon(cv, id);
  big.append(cv, dgEl('b', '', verb), dgEl('small', '', cfName(id)));
  big.disabled = n >= max;
  big.onclick = () => { d.items[id] = Math.min(max, (d.items[id] || 0) + 1); tone(300 + d.items[id] * 70, 0, .07, 'triangle', .06); big.classList.remove('pop'); void big.offsetWidth; big.classList.add('pop'); cfRenderMaker(); };
  const side = dgEl('div', 'cf-pcount'); side.append(dgEl('strong', '', String(n)), dgEl('span', '', verb + 'แล้ว'));
  const clr = dgEl('button', 'btn soft', 'ล้าง'); clr.disabled = !n; clr.onclick = () => { delete d.items[id]; cfRenderMaker(); }; side.appendChild(clr);
  row.append(big, side); area.appendChild(row);
  const dots = dgEl('div', 'cf-dots'); for (let i = 0; i < max; i++) dots.appendChild(dgEl('i', i < n ? (i < want ? 'on' : 'over') : i < want ? 'want' : ''));
  area.appendChild(dots);
  area.appendChild(dgEl('p', 'cf-want', want ? 'ออเดอร์อยากได้ ' + want + ' ที' + (n === want ? ' ✓' : n > want ? ' (เกินแล้ว)' : '') : 'ออเดอร์ไม่ได้สั่ง' + cfName(id) + (n ? ' — กดล้างออกนะ' : '')));
}
/* ปั่น: เลือกแบบ แล้วกดค้าง ปล่อยในช่องของแบบนั้น (เกล็ด 35–55%, เนียน 70–90%) */
function cfStBlend(area, c, d){
  const want = c.ord.blend || 0;
  const row = dgEl('div', 'cf-igrid cf-big');
  [[1, 'smooth', 'เนียน'], [2, 'chunky', 'มีเกล็ด'], [0, 'cup_m', 'ไม่ปั่น']].forEach(([v, icon, label]) => {
    const b = dgEl('button', 'cf-ibtn' + ((CF.pick.blend ?? d.blend) === v ? ' on' : '')), cv = document.createElement('canvas'); cfPaintIcon(cv, icon);
    b.append(cv, dgEl('span', '', label)); b.onclick = () => { cfClick(); CF.pick.blend = v; if (!v){ d.blend = 0; d.blendq = 0; } cfRenderMaker(); }; row.appendChild(b); });
  area.appendChild(row);
  const mode = CF.pick.blend ?? (d.blend || (want || 1));
  area.appendChild(dgEl('p', 'cf-want', 'ออเดอร์: ' + (want === 2 ? 'ปั่นแบบมีเกล็ด' : want ? 'ปั่นเนียน' : 'ไม่ปั่น') + (d.blend ? ' · ปั่นแล้ว (' + (d.blend === 2 ? 'เกล็ด' : 'เนียน') + ' ' + d.blendq + '%)' : '')));
  if (!mode) return;
  const meter = dgEl('div', 'cf-meter'), zone = dgEl('span', 'cf-zone'), needle = dgEl('i', 'cf-needle');
  const [z0, z1] = mode === 2 ? [35, 55] : [70, 90]; zone.style.left = z0 + '%'; zone.style.width = (z1 - z0) + '%'; zone.textContent = mode === 2 ? 'เกล็ด' : 'เนียน';
  meter.append(zone, needle); area.appendChild(meter);
  let pos = 0;
  const btn = cfHoldButton('กดค้างเพื่อปั่น', mode === 2 ? 'ปล่อยในช่อง "เกล็ด"' : 'ปล่อยในช่อง "เนียน"', dt => {
    pos = Math.min(100, pos + dt * 45); needle.style.left = pos + '%'; if (Math.random() < .3) tone(140 + pos * 3, 0, .04, 'sawtooth', .02);
  }, () => {
    d.blend = mode; d.ice = 1;
    d.blendq = pos >= z0 && pos <= z1 ? 100 : Math.max(0, Math.round(100 - Math.min(Math.abs(pos - z0), Math.abs(pos - z1)) * 4));
    cfHintMsg(d.blendq === 100 ? 'ปั่นได้พอดี! ✨' : pos < z0 ? 'ปั่นน้อยไป' : 'ปั่นนานไป'); if (d.blendq === 100) sfxSnap(); cfRenderMaker();
  }, !d.base);
  area.appendChild(btn);
  if (!d.base) cfHintMsg('เทน้ำก่อนแล้วค่อยปั่น');
}
function cfStCream(area, c, d){
  const want = c.ord.cream || 0;
  if (!cfHas('whip')){ area.appendChild(dgEl('p', 'dg-note', 'ยังไม่มีวิปครีม')); return; }
  let lv = [0, 27, 55, 82][d.cream || 0];
  const row = dgEl('div', 'cf-pour'), gauge = cfGauge(CF_CREAM_BANDS.map(([a, b], i) => [(a + b) / 2, CF_CREAM[i + 1], want === i + 1]), lv, '#f3e4c8');
  const btn = cfHoldButton('กดค้างเพื่อบีบวิป', 'ออเดอร์: ' + CF_CREAM[want], dt => {
    lv = Math.min(100, lv + dt * 40); gauge.set(lv); d.cream = lv >= 70 ? 3 : lv >= 40 ? 2 : lv >= 15 ? 1 : 0; cfDrawPreview();
  }, () => { cfHintMsg(lv > 95 ? 'เยอะล้นแก้ว! กด "ไม่ใส่วิป" แล้วบีบใหม่' : 'วิป: ' + CF_CREAM[d.cream] + (d.cream === want ? ' ✓' : '')); if (lv > 95) d.cream = 3; cfRenderMaker(); });
  const side = dgEl('div', 'cf-pside'); side.append(btn);
  const none = dgEl('button', 'btn soft', 'ไม่ใส่วิป'); none.onclick = () => { d.cream = 0; cfHintMsg(''); cfRenderMaker(); };
  side.append(dgEl('div', 'cf-pinfo', 'ตอนนี้: ' + CF_CREAM[d.cream || 0] + ' · ปล่อยมือในช่องที่ลูกค้าสั่ง'), none);
  row.append(gauge.el, side); area.appendChild(row);
}
function cfStServe(area, c, d){
  const miss = cfMatch(c.ord, d).filter(m => !m.ok);
  area.appendChild(dgEl('p', 'dg-note', !d.size || !d.base ? 'ยังไม่ได้เลือกแก้วหรือเทน้ำ กลับไปแท็บ "ส่วนผสม" ก่อน' : miss.length ? 'ยังไม่ตรงอีก ' + miss.length + ' อย่าง (ชิปสีชมพูด้านบน) จะเสิร์ฟเลยก็ได้ แต่คะแนนจะลด' : 'ครบทุกอย่างแล้ว เสิร์ฟได้เลย! ✨'));
  const b = dgEl('button', 'btn primary cf-serve', '✨ เสิร์ฟให้ ' + cfLookName(c.look)); b.disabled = !d.size || !d.base || CF.busy; b.onclick = cfServe; area.appendChild(b);
}
async function cfServe(){
  const c = cfCust(CF.sel); if (!c || CF.busy) return;
  CF.busy = true; cfRenderMaker();
  try {
    const r = await dgRpc('cafe_serve', { p_player_id: ME.id, p_name: dgMeName(), p_day: CF.st.day, p_idx: c.idx, p_drink: CF.drink });
    if (r.ok){
      CF.result = r; CF.hintText = ''; CF.seenServed.add(CF.st.day + ':' + c.idx);
      r.score === 100 ? sfxDone() : r.score >= 50 ? sfxSnap() : sfxSet();
      cfBroadcast('unclaim', { idx: c.idx }); cfBroadcast('state'); delete CF.claims[c.idx];
    } else cfHintMsg(r.message || 'เสิร์ฟไม่สำเร็จ');
    if (r.state) cfApply(r.state);
  } catch (e){ cfHintMsg(dgError(e)); }
  finally { CF.busy = false; cfRenderMaker(); }
}
function cfRenderResult(body){
  const r = CF.result, stars = Math.round(r.score / 20);
  const stamp = CF.$('cfStamp'); stamp.textContent = r.score === 100 ? 'เพอร์เฟกต์!' : r.score >= 80 ? 'อร่อยมาก!' : r.score >= 50 ? 'พอได้' : 'ผิดสูตร…';
  stamp.className = 'cf-stamp' + (r.score >= 80 ? ' good' : r.score < 50 ? ' bad' : '');
  const card = dgEl('div', 'cf-result');
  card.appendChild(dgEl('div', 'cf-stars', '★'.repeat(stars) + '☆'.repeat(5 - stars)));
  const c = cfCust(CF.sel), showBlend = cfHas('blender') || (c && c.ord.blend);
  [['ส่วนผสม', r.build], ['เติมน้ำ', r.fill], ['ปั่น', showBlend ? r.blend : null], ['ท็อปปิ้ง', r.top]].forEach(([a, v]) => {
    if (v == null) return;
    const row = dgEl('div', 'cf-rrow'), bar = dgEl('span', 'cf-rbar'), i = document.createElement('i'); i.style.width = v + '%'; bar.appendChild(i);
    row.append(dgEl('span', '', a), bar, dgEl('b', '', v + '%')); card.appendChild(row);
  });
  card.appendChild(dgEl('div', 'cf-earn', r.coins + r.tip > 0 ? '+' + r.coins + ' แต้ม' + (r.tip ? ' · ทิป +' + r.tip : '') : 'ลูกค้าไม่จ่าย (ผิดเกินครึ่ง)'));
  body.appendChild(card);
  const row = dgEl('div', 'dg-actions'), next = dgEl('button', 'btn primary', 'ลูกค้าคนต่อไป →'), close = dgEl('button', 'btn soft', 'กลับหน้าร้าน');
  const n = cfWaiting().find(w => w.idx !== CF.sel && !(CF.claims[w.idx] && CF.claims[w.idx].until > Date.now() && CF.claims[w.idx].by !== ME.id));
  next.disabled = !n; next.onclick = () => { CF.result = null; cfOpenMaker(n.idx); };
  close.onclick = cfCloseMaker; row.append(close, next); body.appendChild(row);
}

/* ============================ เรียลไทม์ ============================ */
function cfBroadcast(t, extra){
  if (!S.chan) return;
  S.chan.send({ type: 'broadcast', event: 'cafe', payload: Object.assign({ t, from: ME.id }, extra || {}) }).catch(() => {});
}
CF.onBroadcast = function(p){
  if (!p || typeof p !== 'object' || p.from === ME.id) return;
  if (p.t === 'state'){ if (CF.open) cfSync(); else if (p.open) toast('☕ ร้านน้ำเปิดแล้ว'); return; }
  if (p.t === 'claim' && Number.isInteger(p.idx)){ CF.claims[p.idx] = { by: p.from, name: String(p.name || 'เพื่อน').slice(0, 32), until: Date.now() + 45000 }; CF.qsig = null; return; }
  if (p.t === 'unclaim' && Number.isInteger(p.idx)){ if (CF.claims[p.idx] && CF.claims[p.idx].by === p.from) delete CF.claims[p.idx]; CF.qsig = null; }
};

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', cfBuildUI, { once: true }); else cfBuildUI();
