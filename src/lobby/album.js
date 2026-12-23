/* ---------- album ----------
   Only pictures someone chose to save. Everything else is deleted from the server as soon as another picture
   takes its place on the table (set_puzzle in supabase/album.sql). */
const Album = { list: [], cur: null };
/* false until supabase/album.sql has been run: then the album stays hidden and the page behaves as before */
const albumOn = () => !!(S.room && 'saved_at' in S.room);
const tableSaved = () => !!(S.room && S.room.saved_at);
function renderSaveBtns(){
  const on = albumOn(), saved = tableSaved();
  $('#albumBtn').hidden = !on; $('#doneSave').hidden = !on;
  pqDoneCard(); $('#doneSave').disabled = saved; $('#doneSave').textContent = saved ? 'อยู่ในอัลบั้มแล้ว' : 'บันทึกลงอัลบั้ม';
}
async function albumSave(){
  const code = S.code;
  try {
    const { data, error } = await sb.rpc('album_save', { p_code: code, p_name: ME.name });
    if (error || data !== true) throw error || new Error('not on table');
    if (S.code === code){ S.room.saved_at = new Date().toISOString(); S.room.saved_by = ME.name; }
    if (S.chan) S.chan.send({ type: 'broadcast', event: 'album', payload: { code, saved: true, by: ME.name } }).catch(() => {});
    toast('บันทึกลงอัลบั้มแล้ว'); renderSaveBtns(); return true;
  } catch(e){ toast('บันทึกลงอัลบั้มไม่สำเร็จ ลองใหม่อีกครั้ง'); return false; }
}
/* a friend saved or removed a picture: say so, nobody's picture is kept quietly */
function onAlbum(m){
  if (!m || !m.code) return;
  if (m.code === S.code && albumOn()){ S.room.saved_at = m.saved ? new Date().toISOString() : null; S.room.saved_by = m.saved ? m.by : null; renderSaveBtns(); if (!$('#setup').hidden) renderSetupWarn(); }
  toast(`${m.by || 'เพื่อน'} ${m.saved ? 'บันทึกรูปบนโต๊ะลงอัลบั้ม' : 'ลบรูปออกจากอัลบั้ม'}`);
  if (!$('#album').hidden && !Album.cur) loadAlbum();
}
async function openAlbum(){ $('#tableSheet').hidden = true; $('#album').hidden = false; showAlbumList(); await loadAlbum(); }
function showAlbumList(){ Album.cur = null; $('#alView').hidden = true; $('#alImg').removeAttribute('src'); $('#alGrid').hidden = $('#alNote').hidden = false; $('#alTitle').textContent = 'อัลบั้มรูป'; $('#alErr').textContent = ''; }
async function loadAlbum(){
  const { data, error } = await sb.rpc('album_list');
  if (error){ $('#alErr').textContent = 'โหลดอัลบั้มไม่สำเร็จ ลองเปิดใหม่อีกครั้ง'; return; }
  Album.list = data || []; $('#alErr').textContent = '';
  const box = $('#alGrid'); box.replaceChildren();
  if (!Album.list.length){ const p = document.createElement('p'); p.className = 'al-empty'; p.textContent = 'ยังไม่มีรูปในอัลบั้ม ต่อเสร็จแล้วกด "บันทึกลงอัลบั้ม" ได้เลย'; box.appendChild(p); return; }
  Album.list.forEach(it => {
    const b = document.createElement('button'), im = document.createElement('img'), t = document.createElement('small'); b.type = 'button'; b.className = 'al-item';
    im.alt = ''; if (/^data:image\//.test(it.thumb || '')) im.src = it.thumb;
    t.textContent = it.done_at ? `${it.total} ชิ้น` : `ค้างไว้ ${it.placed} / ${it.total}`; if (!it.done_at) b.classList.add('part');
    b.setAttribute('aria-label', `รูปวันที่ ${albumDate(it.saved_at)} ${t.textContent}`);
    b.append(im, t); b.onclick = () => openAlbumItem(it); box.appendChild(b);
  });
}
const albumDate = s => new Date(s).toLocaleDateString('th-TH', { day: 'numeric', month: 'short', year: '2-digit' });
async function openAlbumItem(it){
  Album.cur = { it, room: null };
  $('#alGrid').hidden = $('#alNote').hidden = true; $('#alView').hidden = false; $('#alErr').textContent = ''; $('#alTitle').textContent = 'รูปในอัลบั้ม';
  if (/^data:image\//.test(it.thumb || '')) $('#alImg').src = it.thumb;
  $('#alInfo').textContent = `${it.total} ชิ้น${it.rotate ? ' · ระดับยาก' : ''} · ${it.done_at ? 'ต่อเสร็จแล้ว' : `ต่อไปแล้ว ${it.placed} ชิ้น`} · บันทึกโดย ${it.saved_by || 'เพื่อน'} ${albumDate(it.saved_at)}`;
  const onTable = it.code === L.puzzle;
  $('#alPlay').textContent = onTable ? 'อยู่บนโต๊ะตอนนี้' : it.done_at ? 'ต่ออีกครั้ง' : 'ต่อจากที่ค้างไว้';
  $('#alPlay').disabled = $('#alGet').disabled = true;
  try {
    const { data } = await sb.rpc('open_room', { p_code: it.code, p_pass: null });
    if (!Album.cur || Album.cur.it !== it) return;
    if (!data || data.status !== 'ok') throw 0;
    Album.cur.room = data.room; $('#alImg').src = data.room.image; $('#alPlay').disabled = onTable; $('#alGet').disabled = false;
  } catch(e){ if (Album.cur && Album.cur.it === it) $('#alErr').textContent = 'เปิดรูปนี้ไม่ได้ อาจถูกลบไปแล้ว'; }
}
/* the picture on the table is about to be replaced; if nobody saved it, it will be gone */
const okToReplace = () => !albumOn() || !L.puzzle || tableSaved() || confirm('รูปบนโต๊ะตอนนี้ยังไม่ได้บันทึกลงอัลบั้ม ถ้าเปลี่ยนรูป รูปนั้นจะถูกลบถาวร เปลี่ยนเลยไหม?');
async function putOnTable(code){
  const { data: ok, error } = await sb.rpc('set_puzzle', { p_code: code });
  if (error || ok !== true) throw error || new Error('set failed');
  if (S.chan) S.chan.send({ type: 'broadcast', event: 'puzzle', payload: { code, by: ME.name } }).catch(() => {});
  await setPuzzle(code, false);
}
$('#alPlay').onclick = async () => {
  const c = Album.cur; if (!c || !c.room || !okToReplace()) return;
  busy('กำลังวางรูปบนโต๊ะ…');
  try {
    let code = c.it.code;
    if (c.it.done_at){ // play again = a fresh copy with a new cut; the finished one stays in the album
      const r = c.room, { data, error } = await sb.rpc('create_room', { p_image: r.image, p_thumb: c.it.thumb, p_cols: r.cols, p_rows: r.rows, p_edges: makeEdges(r.cols, r.rows), p_rotate: r.rotate, p_name: 'ห้องนั่งเล่น', p_host: ME.name, p_pass: null });
      if (error || !data) throw error || new Error('no code'); code = data;
    }
    await putOnTable(code); $('#album').hidden = true;
    if (Table.mode !== 'jigsaw') setTableMode('jigsaw');
    openPuzzle();
  } catch(e){ $('#alErr').textContent = 'วางรูปไม่สำเร็จ ลองเช็กอินเทอร์เน็ตแล้วกดใหม่'; }
  busy();
};
$('#alGet').onclick = () => { const c = Album.cur; if (!c || !c.room) return; const a = document.createElement('a'); a.href = c.room.image; a.download = `jigsaw-${c.it.code}.jpg`; document.body.appendChild(a); a.click(); a.remove(); };
$('#alDel').onclick = async () => {
  const c = Album.cur; if (!c || !confirm(c.it.code === L.puzzle ? 'เอารูปนี้ออกจากอัลบั้ม? รูปยังอยู่บนโต๊ะ และจะถูกลบเมื่อเปลี่ยนรูป' : 'ลบรูปนี้ออกจากอัลบั้ม? รูปจะถูกลบถาวร เอากลับมาไม่ได้')) return;
  try {
    const { data, error } = await sb.rpc('album_remove', { p_code: c.it.code }); if (error || data !== true) throw error || 0;
    if (S.code === c.it.code && S.room){ S.room.saved_at = null; S.room.saved_by = null; renderSaveBtns(); }
    if (S.chan) S.chan.send({ type: 'broadcast', event: 'album', payload: { code: c.it.code, saved: false, by: ME.name } }).catch(() => {});
    showAlbumList(); loadAlbum(); toast('ลบออกจากอัลบั้มแล้ว');
  } catch(e){ $('#alErr').textContent = 'ลบไม่สำเร็จ ลองใหม่อีกครั้ง'; }
};
$('#doneSave').onclick = albumSave;
$('#albumBtn').onclick = openAlbum;
$('#alBack').onclick = showAlbumList;
$('#alClose').onclick = () => { $('#album').hidden = true; };
$('#album').addEventListener('click', e => { if (e.target.id === 'album') $('#album').hidden = true; });
$('#warnSave').onclick = async () => { $('#warnSave').disabled = true; await albumSave(); $('#warnSave').disabled = false; renderSetupWarn(); };

/* Esc closes the top-most sheet, then the puzzle (the board and the other games handle their own) */
document.addEventListener('keydown', e => {
  if (e.key !== 'Escape' || !Room.me || !$('#busy').hidden) return;
  if (e.target.matches && e.target.matches('#chatIn')){ e.target.blur(); return; }
  const top = ['#enter', '#album', '#setup', '#radio', '#tableSheet', '#settings', '#weather'].find(s => !$(s).hidden);
  if (top){ $(top).hidden = true; return; }
  if (!$('#game').hidden && !Board.open) closePuzzle();
});
