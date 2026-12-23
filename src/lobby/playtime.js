/* ---------- time spent on the puzzle ----------
   Only time while somebody has the puzzle open and is doing something. The server adds it up (play_tick in supabase/play_time.sql),
   so two people playing together count once. Without that SQL the old clock is used: time since the picture was put down. */
const Play = { on: false, sec: 0, at: 0, act: 0, ask: false };
const IDLE = 180000; // nobody touched anything for 3 minutes = not playing
function playFrom(room){ Play.on = typeof room.played === 'number'; Play.sec = room.played || 0; Play.at = 0; }
const playing = () => S.game && !S.doneAt && !$('#game').hidden && !document.hidden && Date.now() - Play.act < IDLE;
function playSeconds(){
  if (!Play.on) return Math.max(0, ((S.doneAt || Date.now()) - S.created) / 1000);
  return Play.sec + (Play.at && !S.doneAt ? Math.min(20, (Date.now() - Play.at) / 1000) : 0); // between two answers from the server
}
async function playTick(){
  const code = S.code; if (!Play.on || !code) return; Play.ask = true;
  try { const { data } = await sb.rpc('play_tick', { p_code: code }); if (typeof data === 'number' && code === S.code){ Play.sec = data; Play.at = playing() ? Date.now() : 0; } } catch(e){} Play.ask = false;
}
const playInfo = () => { $('#doneInfo').textContent = `${S.pieces.length} ชิ้น · ใช้เวลา ${fmtT(Math.floor(playSeconds()))}` + (S.rotate ? ' · ระดับยาก' : ''); };
function playDone(){
  Play.sec = playSeconds(); Play.at = 0; playInfo();
  const code = S.code; if (Play.on) setTimeout(() => playTick().then(() => { if (code === S.code && S.doneShown){ playInfo(); tickTime(); } }), 700); // once the last piece is saved
}
function playAct(){ Play.act = Date.now(); if (!Play.at && !Play.ask && playing()) playTick(); }
$('#game').addEventListener('pointerdown', playAct, true);
$('#game').addEventListener('pointermove', () => { if (Date.now() - Play.act > 5000) playAct(); }, { passive: true });
setInterval(() => { if (playing()) playTick(); else if (Play.at){ Play.sec = playSeconds(); Play.at = 0; } }, 10000);
