/* ---------- picture queue ----------
   Pictures waiting for their turn stay on this device (IndexedDB) and are only sent to the server when they go on the table,
   so nothing is uploaded early. When a puzzle is finished, the device with a queue puts the next one down after a countdown
   that anyone in the room can stop. */
const PQ = { items: [], auto: LS.get('jt-q-auto', true), n: LS.get('jt-q-n', 48), rot: LS.get('jt-q-rot', false), until: 0, code: null, other: null, busy: false, db: null };
const PQ_MAX = 60, PQ_WAIT = 15000;
const pqDb = () => PQ.db || (PQ.db = new Promise((res, rej) => {
  const r = indexedDB.open('jt-queue', 1); r.onupgradeneeded = () => r.result.createObjectStore('pics', { keyPath: 'id' });
  r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
}));
/* storage can be missing or full (private browsing): the queue then lives until the page is closed */
async function pqStore(fn){ try { const db = await pqDb(); await new Promise((res, rej) => { const t = db.transaction('pics', 'readwrite'); fn(t.objectStore('pics')); t.oncomplete = res; t.onerror = t.onabort = () => rej(t.error); }); return true; } catch(e){ return false; } }
(async () => {
  try { const db = await pqDb(), rows = await new Promise((res, rej) => { const r = db.transaction('pics').objectStore('pics').getAll(); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
    PQ.items = rows.sort((a, b) => a.id - b.id).concat(PQ.items); pqRender(); } catch(e){}
})();
async function pqAdd(canvas){
  if (PQ.items.length >= PQ_MAX) return false;
  const m = Math.min(1, 1400 / Math.max(canvas.width, canvas.height)), c = document.createElement('canvas'); c.width = Math.round(canvas.width * m); c.height = Math.round(canvas.height * m); c.getContext('2d').drawImage(canvas, 0, 0, c.width, c.height);
  const blob = await new Promise(r => c.toBlob(r, 'image/jpeg', .86)); if (!blob) return false;
  const last = PQ.items[PQ.items.length - 1], it = { id: Math.max(Date.now(), last ? last.id + 1 : 0), buf: await blob.arrayBuffer(), thumb: thumbOf(c, 160, .7) };
  PQ.items.push(it); await pqStore(s => s.put(it)); return true;
}
function pqDrop(id){ PQ.items = PQ.items.filter(x => x.id !== id); pqStore(s => s.delete(id)); pqRender(); }
function pqRender(){
  const n = PQ.items.length, box = $('#pqList'); $('#pqBox').hidden = !n; $('#pqTitle').textContent = `คิวรูปถัดไป ${n} รูป`;
  $('#pqInfo').textContent = `ทุกรูปใช้ประมาณ ${PQ.n} ชิ้น${PQ.rot ? ' ระดับยาก' : ''} · รูปในคิวอยู่ในเครื่องนี้เท่านั้น จะส่งขึ้นเซิร์ฟเวอร์เมื่อถึงตา`;
  box.replaceChildren();
  PQ.items.forEach((it, i) => {
    const b = document.createElement('button'), im = document.createElement('img'), x = document.createElement('i'); b.type = 'button'; b.className = 'pq-item'; im.src = it.thumb; im.alt = ''; x.textContent = '×';
    b.setAttribute('aria-label', `เอารูปที่ ${i + 1} ออกจากคิว`); b.append(im, x); b.onclick = () => pqDrop(it.id); box.appendChild(b);
  });
  $('#pqAuto').checked = PQ.auto; pqDoneCard();
}
/* files picked in the "new picture" sheet: the first is shown there, the rest line up */
const openPicture = file => new Promise(res => { const url = URL.createObjectURL(file), img = new Image(); const end = v => { URL.revokeObjectURL(url); res(v); }; img.onload = () => end(toSrc(img)); img.onerror = () => end(null); img.src = url; });
async function pickFiles(files){
  $('#setupErr').textContent = ''; let first = null, added = 0, bad = 0, full = 0;
  if (files.length > 1) busy('กำลังเตรียมรูป…');
  try {
    let i = 0; for (const f of files){ i++; if (files.length > 1) busy(`กำลังเตรียมรูป ${i} / ${files.length}`); // one at a time: many full-size photos at once is too much for an iPad
      if (first && PQ.items.length >= PQ_MAX){ full++; continue; }
      const c = await openPicture(f); if (!c){ bad++; continue; }
      if (!first){ first = c; pick.src = c; refreshPick(); } else if (await pqAdd(c)) added++; else full++;
    }
  } finally { busy(); }
  pqRender();
  if (bad) $('#setupErr').textContent = files.length === 1 ? 'เปิดรูปนี้ไม่ได้ ลองเลือกรูปอื่น' : `เปิดไม่ได้ ${bad} รูป`;
  if (added) toast(`เพิ่ม ${added} รูปเข้าคิวแล้ว` + (full ? ` (คิวเต็ม ${PQ_MAX} รูป)` : ''));
}
$('#pqAdd').onclick = async () => {
  if (!pick.src) return; $('#pqAdd').disabled = true;
  const ok = await pqAdd(pick.src); $('#pqAdd').disabled = false; pqRender();
  if (ok) $('#setup').hidden = true; toast(ok ? `ต่อคิวแล้ว ตอนนี้มี ${PQ.items.length} รูป` : `คิวเต็ม ${PQ_MAX} รูปแล้ว`);
};
$('#pqClear').onclick = () => { if (!confirm(`เอารูปทั้ง ${PQ.items.length} รูปออกจากคิว? รูปในเครื่องของคุณไม่หาย`)) return; PQ.items = []; pqStore(s => s.clear()); pqRender(); };
$('#pqAuto').onchange = e => { PQ.auto = e.target.checked; LS.set('jt-q-auto', PQ.auto); };
function pqPrefs(){ PQ.n = pick.count; PQ.rot = $('#rotOpt').checked; LS.set('jt-q-n', PQ.n); LS.set('jt-q-rot', PQ.rot); if (PQ.items.length) pqRender(); }

/* ---------- after a puzzle is finished ---------- */
const pqSend = (event, payload) => { if (S.chan) S.chan.send({ type: 'broadcast', event, payload: { k: ME.id, name: ME.name, code: S.code, ...payload } }).catch(() => {}); };
function pqFinished(silent){ // called by complete()
  PQ.until = 0; PQ.other = null; PQ.code = S.code;
  if (!silent && PQ.items.length && PQ.auto && !document.hidden){ PQ.until = Date.now() + PQ_WAIT; pqSend('pq', { in: PQ_WAIT }); }
  pqDoneCard();
}
function onPq(m){
  if (!m || m.k === ME.id || m.code !== S.code) return;
  if (m.stop){ PQ.until = 0; PQ.other = null; pqDoneCard(); return; }
  if (PQ.until && ME.id < m.k){ pqSend('pq', { in: PQ.until - Date.now() }); return; } // two queues: one goes first, the other keeps its pictures
  PQ.until = 0; PQ.other = { name: m.name || 'เพื่อน', until: Date.now() + clamp(+m.in || 0, 0, 60000) }; pqDoneCard();
}
function pqHold(tell){ if (!PQ.until && !PQ.other) return; PQ.until = 0; PQ.other = null; if (tell) pqSend('pq', { stop: true }); pqDoneCard(); }
function pqDoneCard(){
  const n = PQ.items.length, left = t => Math.max(0, Math.ceil((t - Date.now()) / 1000)), next = $('#pqNext'), info = $('#pqDone');
  next.hidden = !n || !!PQ.other; next.textContent = `รูปถัดไป · เหลือ ${n}`;
  const lose = albumOn() && !tableSaved() ? ' ถ้าไม่บันทึก รูปนี้จะถูกลบ' : '';
  info.textContent = PQ.until ? `ขึ้นรูปถัดไปใน ${left(PQ.until)} วิ${lose}` : PQ.other ? `${PQ.other.name}จะขึ้นรูปถัดไปใน ${left(PQ.other.until)} วิ${lose}` : '';
  info.hidden = !info.textContent; $('#pqStop').hidden = info.hidden;
}
async function pqGo(){
  const it = PQ.items[0]; if (!it || PQ.busy) return; PQ.busy = true; PQ.until = 0;
  const shown = !$('#game').hidden; if (shown) busy('กำลังวางรูปถัดไป…');
  try {
    const url = URL.createObjectURL(new Blob([it.buf], { type: 'image/jpeg' })); let c; try { c = await loadCanvas(url); } finally { URL.revokeObjectURL(url); }
    const [cols, rows] = gridFor(PQ.n, c.width / c.height);
    await placePicture(c, cols, rows, makeEdges(cols, rows), PQ.rot);
    pqDrop(it.id); if (shown) openPuzzle();
  } catch(e){ toast('วางรูปถัดไปไม่สำเร็จ รูปยังอยู่ในคิว'); }
  PQ.busy = false; busy(); pqDoneCard();
}
$('#pqNext').onclick = pqGo;
$('#pqStop').onclick = () => pqHold(true);
setInterval(() => {
  if (!PQ.until && !PQ.other) return;
  if (PQ.code !== S.code || !S.doneShown){ PQ.until = 0; PQ.other = null; }
  else if (PQ.until && Date.now() >= PQ.until){ if (document.hidden) pqHold(true); else pqGo(); return; }
  else if (PQ.other && Date.now() > PQ.other.until + 8000) PQ.other = null; // they left before it happened
  pqDoneCard();
}, 500);
