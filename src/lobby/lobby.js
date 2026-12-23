/* ---------- chat ---------- */
const Chat = { list: [] };
function addMsg(m, fresh){
  if (Chat.list.some(x => x.id && x.id === m.id && m.id)) return;
  Chat.list.push(m); if (Chat.list.length > 80) Chat.list.shift();
  const el = document.createElement('div'); el.className = 'msg';
  const b = document.createElement('b'); b.textContent = m.name || 'เพื่อน'; b.style.color = nameInk(m.color);
  const t = document.createElement('time'); const d = new Date(m.at || Date.now()); t.textContent = `${d.getHours()}:${String(d.getMinutes()).padStart(2, '0')}`;
  const tx = document.createElement('span'); tx.className = 'mt'; tx.append(b, ': ', document.createTextNode(m.body), t);
  el.append(headIcon(m.k === ME.id ? ME : Room.others.get(m.k) || { k: m.k }), tx);
  const box = $('#chatlogIn'); const empty = box.querySelector('.empty'); if (empty) empty.remove();
  box.appendChild(el); while (box.children.length > 80) box.firstChild.remove();
  box.scrollTop = box.scrollHeight;
  if (!fresh) return;
  const a = m.k === ME.id ? Room.me : Room.others.get(m.k);
  if (a){ a.bubble = { text: m.body, until: Date.now() + 7000 }; a.typing = 0; }
  if (document.body.matches('.puzzle-open,.draw-open') || !a) ticker(m);
  if (m.k !== ME.id) tone(880, 0, .06, 'sine', .05);
}
/* brighten (f > 1) or darken (f < 1) a #rrggbb colour */
function shade(c, f){ const n = parseInt(c.slice(1), 16), ch = s => Math.max(0, Math.min(255, Math.round(((n >> s) & 255) * f + (f > 1 ? 24 : 0)))); return '#' + [16, 8, 0].map(s => ch(s).toString(16).padStart(2, '0')).join(''); }
/* name colour readable on the dark panel */
function nameInk(c){ if (!c || c[0] !== '#') return '#ffd9a8'; const n = parseInt(c.slice(1), 16), l = (n >> 16) * .3 + (n >> 8 & 255) * .59 + (n & 255) * .11; return l < 110 ? shade(c, 1.7) : c; }
/* a little face for the chat log */
function headIcon(look){
  const cv = document.createElement('canvas'); cv.width = 34; cv.height = 30;
  const g = cv.getContext('2d'); g.drawImage(charSprite(look, 0, 0, 'stand'), -7, -1); return cv;
}
function ticker(m){
  if (!document.body.matches('.puzzle-open,.draw-open') || $('#chatPanel').classList.contains('expanded')) return;
  const tk = document.createElement('div'); tk.className = 'tk';
  const b = document.createElement('b'); b.textContent = (m.name || 'เพื่อน') + ' '; b.style.color = m.color || '';
  tk.append(b, document.createTextNode(m.body));
  const box = $('#ticker'); box.appendChild(tk); while (box.children.length > 3) box.firstChild.remove();
  setTimeout(() => { tk.classList.add('out'); setTimeout(() => tk.remove(), 450); }, 6000);
}
$('#chatForm').addEventListener('submit', async e => {
  e.preventDefault();
  const body = $('#chatIn').value.trim(); if (!body || !Room.me) return;
  $('#chatIn').value = ''; typingSent = 0;
  const m = { k: ME.id, name: ME.name, color: ME.color, body: body.slice(0, 200), at: Date.now() };
  addMsg(m, true);
  if (S.chan) S.chan.send({ type: 'broadcast', event: 'chat', payload: m }).catch(() => {});
  try { const { error } = await sb.rpc('send_message', { p_author: ME.id, p_name: ME.name, p_color: ME.color, p_body: m.body }); if (error) throw error; } catch(err){ toast('บันทึกข้อความไม่สำเร็จ แต่เพื่อนที่อยู่ในห้องยังเห็นอยู่'); }
});
$('#logBtn').onclick = () => {
  const open = !$('#chatPanel').classList.contains('expanded'); $('#chatPanel').classList.toggle('expanded', open); $('#logBtn').setAttribute('aria-pressed', open);
  if (open) $('#ticker').innerHTML = '';
  const box = $('#chatlogIn'); setTimeout(() => box.scrollTop = box.scrollHeight, 220);
};
(() => { const box = $('#chatlogIn'); if (!box.children.length) box.innerHTML = '<div class="empty">ยังไม่มีข้อความ ทักเพื่อนได้เลย</div>'; })();
/* "…" bubble while someone is typing */
let typingSent = 0;
$('#chatIn').addEventListener('input', () => {
  const now = Date.now(); if (!$('#chatIn').value.trim() || now - typingSent < 2500 || !S.chan) return; typingSent = now;
  if (Room.me) Room.me.typing = now + 3000;
  S.chan.send({ type: 'broadcast', event: 'typing', payload: { k: ME.id } }).catch(() => {});
});
$('#chatIn').addEventListener('blur', () => { if (Room.me) Room.me.typing = 0; });
function onTyping(m){ const a = m && Room.others.get(m.k); if (a) a.typing = Date.now() + 3500; }
async function loadHistory(){
  try {
    const { data } = await sb.from('messages').select('id,author,name,color,body,created_at').eq('lobby', 'main').order('id', { ascending: false }).limit(40);
    (data || []).reverse().forEach(r => addMsg({ id: r.id, k: r.author, name: r.name, color: r.color, body: r.body, at: Date.parse(r.created_at) }, false));
  } catch(e){}
}

/* ---------- radio ---------- */
const Radio = {
  st: {}, player: null, ready: false, apiLoading: false, muted: true, small: LS.get('jt-mini-small', false), folded: LS.get('jt-mini-fold', false), tv: LS.get('jt-tv', true), vol: LS.get('jt-vol', 80), lastLoaded: null, liveMode: false, lastSeekAt: 0, lastLiveAnchorAt: 0, lastLiveCorrectionAt: 0, pausedLiveSyncKey: '',
  isPlaying(){ return !!(this.st.vid && this.st.playing); },
  canControl(){ return L.mode === 'all' || L.isOwner; },
  expected(){ const s = this.st; if (!s.vid) return 0; return s.playing ? (s.pos || 0) + Math.max(0, serverNow() - (s.at || 0)) / 1000 : (s.pos || 0); },
  liveLeaderId(){
    const ids = (S.players || []).map(p => String(p.key || p.id || '')).filter(Boolean).sort();
    const preferred = String(this.st.live_leader || '');
    if (preferred && (preferred === ME.id || ids.includes(preferred))) return preferred;
    return ids[0] || ME.id;
  },
  liveHeartbeat(){
    if (!this.liveMode || !this.st.vid || !this.st.playing || !this.ready || !S.chan) return;
    if (this.liveLeaderId() !== ME.id || this.player.getPlayerState() !== 1) return;
    if (Date.now() - this.lastLiveAnchorAt < 6000) return;
    let pos = 0;
    try { pos = this.player.getCurrentTime(); } catch(e) { return; }
    if (!Number.isFinite(pos) || pos < 0) return;
    this.lastLiveAnchorAt = Date.now();
    S.chan.send({ type: 'broadcast', event: 'radio_live_anchor', payload: {
      vid: this.st.vid, leader: ME.id, pos, at: serverNow()
    }}).catch(() => {});
  },
  onLiveAnchor(anchor){
    if (!anchor || anchor.vid !== this.st.vid || !this.st.playing || !this.ready) return;
    if (anchor.leader !== this.liveLeaderId() || anchor.leader === ME.id) return;
    const pos = Number(anchor.pos), at = Number(anchor.at);
    if (!Number.isFinite(pos) || !Number.isFinite(at) || pos < 0) return;
    const age = serverNow() - at;
    if (age < -3000 || age > 12000) return;
    this.liveMode = true;
    this.render();
    if (this.player.getPlayerState() !== 1) return;
    let local = 0;
    try { local = this.player.getCurrentTime(); } catch(e) { return; }
    const target = pos + Math.max(0, age) / 1000;
    // Ignore harmless segment jitter; correct only large drift and never repeatedly seek.
    if (!Number.isFinite(local) || Math.abs(local - target) < 5) return;
    if (Date.now() - this.lastLiveCorrectionAt < 20000) return;
    this.lastLiveCorrectionAt = Date.now();
    try { this.player.seekTo(Math.max(0, target), true); } catch(e) {}
  },
  loadApi(){
    if (this.apiLoading) return; this.apiLoading = true;
    window.onYouTubeIframeAPIReady = () => this.create();
    const sc = document.createElement('script'); sc.src = 'https://www.youtube.com/iframe_api'; document.head.appendChild(sc);
  },
  create(){
    this.player = new YT.Player('ytHost', { width: 200, height: 113, playerVars: { controls: 0, playsinline: 1, rel: 0, modestbranding: 1, disablekb: 1, fs: 0, origin: location.origin },
      events: { onReady: () => { this.ready = true; this.player.setVolume(this.vol); this.player.mute(); this.sync(true); },
                onStateChange: e => this.onState(e.data), onError: e => this.onError(e.data) } });
  },
  onError(code){
    const msg = (code === 101 || code === 150) ? 'คลิปนี้ไม่อนุญาตให้เปิดในเว็บอื่น ลองคลิปอื่นแทน' : 'เปิดคลิปนี้ไม่ได้';
    const vid = this.st.vid, more = (this.st.queue || []).length > 0;
    // a clip that can't be embedded would hold up the queue: one person (first in the list, or the owner) moves it along
    const leader = [...(S.players || []).map(p => p.key)].sort()[0] || ME.id;
    if ([2, 100, 101, 150].includes(code) && this.st.playing && this.canControl() && (leader === ME.id || L.mode === 'owner')) this.next(vid);
    toast(more ? msg.replace(' ลองคลิปอื่นแทน', '') + ' ข้ามไปรายการถัดไป' : msg); $('#rdErr').textContent = msg;
  },
  onState(s){
    if (s === 0 && this.st.vid && this.st.playing){ // ended: the first player in the list moves the queue along
      const leader = [...S.players.map(p => p.key)].sort()[0] || ME.id;
      if (leader === ME.id) this.next(this.st.vid);
    }
    this.render();
  },
  apply(st){
    const prevVid = this.st.vid;
    this.st = st && typeof st === 'object' ? st : {};
    if (this.st.vid && !this.player) this.loadApi();
    if (this.st.vid && this.st.vid !== prevVid) $('#rdErr').textContent = '';
    this.sync(false); this.render();
  },
  sync(force){
    const s = this.st;
    $('#mini').hidden = !s.vid;
    if (!this.ready || !s.vid) {
      if (!s.vid){ this.liveMode = false; this.lastLoaded = null; this.lastSeekAt = 0; this.lastLiveAnchorAt = 0; this.lastLiveCorrectionAt = 0; this.pausedLiveSyncKey = ''; }
      if (this.ready && !s.vid) try { this.player.stopVideo(); } catch(e){}
      return;
    }
    const p = this.player, want = this.expected();
    let cur = null; try { cur = p.getVideoData && p.getVideoData().video_id; } catch(e){}
    if (cur !== s.vid || this.lastLoaded !== s.vid){
      this.lastLoaded = s.vid;
      this.liveMode = !!s.live_hint; this.lastSeekAt = 0; this.lastLiveAnchorAt = 0; this.lastLiveCorrectionAt = 0; this.pausedLiveSyncKey = '';
      // For Live, let YouTube choose the live edge. For VOD, keep the shared playback position.
      if (s.playing) p.loadVideoById(this.liveMode ? { videoId: s.vid } : { videoId: s.vid, startSeconds: want });
      else p.cueVideoById(this.liveMode ? { videoId: s.vid } : { videoId: s.vid, startSeconds: want });
      return;
    }
    if (s.live_hint) this.liveMode = true;
    const state = p.getPlayerState(), t = p.getCurrentTime();
    let dur = 0; try { dur = p.getDuration(); } catch(e){}
    // getDuration() is elapsed stream time on many Live broadcasts, not VOD duration.
    // Detect a likely Live timeline only when the playhead is near that elapsed endpoint;
    // URLs containing /live/ can opt in explicitly through live_hint.
    if (!this.liveMode && s.playing && Number.isFinite(t) && Number.isFinite(want) &&
        t - want > 12 && ((dur > 60 && t > 10 && dur - t >= -3 && dur - t < 600) || (dur <= 0 && t > 90))){
      this.liveMode = true;
      this.render();
    }
    if (this.liveMode){
      if (s.playing){
        this.pausedLiveSyncKey = '';
        if (state !== 1 && state !== 3) p.playVideo();
      } else {
        if (state === 1 || state === 3) p.pauseVideo();
        // When pausing a Live, align once to the shared playhead; never poll-seek while playing.
        const pauseKey = `${s.vid}:${s.at || 0}:${s.pos || 0}`;
        if (pauseKey !== this.pausedLiveSyncKey && Number.isFinite(t) && Math.abs(t - (s.pos || 0)) > 4){
          this.pausedLiveSyncKey = pauseKey;
          try { p.seekTo(Math.max(0, s.pos || 0), true); } catch(e) {}
        } else if (pauseKey !== this.pausedLiveSyncKey){ this.pausedLiveSyncKey = pauseKey; }
      }
    } else {
      const canSeek = state !== 3 && (force || Date.now() - this.lastSeekAt > 8000);
      // Shared clock has run past the end of the clip: never seek beyond it (that restarts the clip in a loop).
      // Whoever is leader moves the queue along; anyone does so if the leader never reported the end.
      if (s.playing && dur > 1 && want >= dur - 0.5){
        if (state === 1 || state === 3){ if (want > dur + 8) this.endedFallback(dur, want); return; }
        const late = want - dur;
        const leader = [...(S.players || []).map(x => x.key)].sort()[0] || ME.id;
        if (Date.now() - (this.lastEndAt || 0) > 5000 && ((leader === ME.id && late > 1.5) || late > 12) && this.canControl()){
          this.lastEndAt = Date.now(); this.next(s.vid);
        }
        return;
      }
      if (s.playing){
        if (canSeek && (force || Math.abs(t - want) > 3)) { p.seekTo(want, true); this.lastSeekAt = Date.now(); }
        if (state !== 1 && state !== 3) p.playVideo();
      } else {
        if (state === 1 || state === 3) p.pauseVideo();
        if (state === 0 && !force) return; // finished and stopped: don't seek (seeking an ended clip makes it play again)
        if (canSeek && (force || Math.abs(t - want) > 2)) { p.seekTo(want, true); this.lastSeekAt = Date.now(); }
      }
    }
  },
  endedFallback(dur, want){
    if (Date.now() - (this.lastEndAt || 0) < 5000 || !this.canControl()) return;
    this.lastEndAt = Date.now(); this.next(this.st.vid);
  },
  userGesture(){ // called from taps so iOS lets sound play
    if (!this.ready) return;
    try { if (this.muted){ this.player.unMute(); this.player.setVolume(this.vol); this.muted = false; } if (this.st.playing) this.player.playVideo(); } catch(e){}
    this.render();
  },
  title(){ return this.st.title || (this.player && this.ready && this.player.getVideoData && this.player.getVideoData().title) || 'กำลังโหลดรายการ…'; },
  render(){
    const s = this.st;
    $('#unmuteBtn').hidden = !(s.vid && this.muted);
    $('#miniTitle').textContent = s.vid ? ((this.tv && this.muted ? 'แตะเพื่อเปิดเสียง · ' : '') + this.title()) : '';
    $('#mini').classList.toggle('tv', this.tv && !!s.vid); $('#miniTv').setAttribute('aria-pressed', !!this.tv);
    $('#miniPlay').innerHTML = s.playing ? '<svg viewBox="0 0 24 24" fill="currentColor"><rect x="6" y="5" width="4" height="14" rx="1"/><rect x="14" y="5" width="4" height="14" rx="1"/></svg>' : '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M8 5v14l11-7z"/></svg>';
    $('#mini').classList.toggle('small', this.small);
    $('#mini').classList.toggle('folded', this.folded); $('#mini').classList.toggle('on', !!s.playing);
    $('#rdNow').textContent = s.vid ? ((this.liveMode || s.live_hint ? 'LIVE · ' : '') + (s.playing ? 'กำลังเล่น: ' : 'หยุดไว้: ') + this.title()) : 'ยังไม่มีรายการ วางลิงก์ YouTube ด้านล่างได้เลย';
    $('#rdControls').hidden = !s.vid; $('#rdSeek').hidden = !s.vid || this.liveMode;
    $('#rdPlay').textContent = s.playing ? 'หยุด' : 'เล่น';
    $('#rdNext').disabled = !(s.queue && s.queue.length);
    const q = $('#rdQueue'); q.innerHTML = '';
    (s.queue || []).forEach((it, i) => {
      const li = document.createElement('li'), sp = document.createElement('span'); sp.textContent = it.title || it.vid;
      li.appendChild(sp);
      if (this.canControl()){ const x = document.createElement('button'); x.textContent = 'ลบ'; x.onclick = () => { const nq = (s.queue || []).filter((_, j) => j !== i); this.set({ ...s, queue: nq }); }; li.appendChild(x); }
      q.appendChild(li);
    });
    const ctl = this.canControl();
    ['#rdPlay', '#rdNext', '#rdPlayNow', '#rdQueueAdd', '#rdSeek', '#rdUrl', '#miniPlay'].forEach(sel => { $(sel).disabled = !ctl || (sel === '#rdNext' && !(s.queue && s.queue.length)); });
    $('#rdMode').textContent = L.mode === 'owner' ? (L.isOwner ? 'ตอนนี้ตั้งไว้ให้เฉพาะเจ้าของบ้านเปลี่ยนวิทยุได้ (คุณคือเจ้าของบ้าน)' : 'ตอนนี้เจ้าของบ้านตั้งไว้ให้เฉพาะเจ้าของบ้านเปลี่ยนวิทยุได้') : 'ทุกคนในห้องเปลี่ยนวิทยุได้';
  },
  tick(){
    if (!this.st.vid) return;
    const dur = (this.ready && this.player.getDuration && this.player.getDuration()) || 0;
    if (this.liveMode){
      const t = (this.ready && this.player.getCurrentTime && this.player.getCurrentTime()) || 0;
      $('#rdTime').textContent = `LIVE · ${fmtClock(t)}`;
      $('#rdSeek').hidden = true;
    } else {
      let t = this.expected(); if (dur > 1) t = Math.min(t, dur);
      $('#rdTime').textContent = `${fmtClock(t)} / ${dur ? fmtClock(dur) : '–'}`;
      $('#rdSeek').hidden = false;
      if (!Radio.seeking && dur) $('#rdSeek').value = Math.round(Math.min(1, t / dur) * 1000);
    }
    if (!this.st.title && this.ready){ try { const tt = this.player.getVideoData().title; if (tt){ $('#miniTitle').textContent = tt; } } catch(e){} }
  },
  async set(st){
    if (!this.canControl()){ toast('ตอนนี้เฉพาะเจ้าของบ้านที่เปลี่ยนวิทยุได้'); return false; }
    st = { ...st, by: ME.name };
    const prev = this.st; this.apply(st);
    try {
      const { data, error } = await sb.rpc('set_radio', { p_radio: st, p_pin: L.pin });
      if (error || data !== true) throw error || new Error('denied');
      if (S.chan) S.chan.send({ type: 'broadcast', event: 'radio', payload: st }).catch(() => {});
      return true;
    } catch(e){ this.apply(prev); toast('เปลี่ยนวิทยุไม่สำเร็จ'); refreshLobby(); return false; }
  },
  play(vid, title, liveHint, queue){ this.set({ vid, title: title || '', playing: true, pos: 0, at: serverNow(), live_hint: !!liveHint, live_leader: ME.id, queue: (queue || this.st.queue || []).slice(0, 30) }); this.userGesture(); },
  toggle(){ const s = this.st; if (!s.vid) return; let pos = this.expected(); if (this.liveMode && this.ready){ try { const t = this.player.getCurrentTime(); if (Number.isFinite(t)) pos = t; } catch(e){} } this.set({ ...s, live_hint: this.liveMode || !!s.live_hint, live_leader: s.live_leader || this.liveLeaderId(), playing: !s.playing, pos, at: serverNow() }); this.userGesture(); },
  seek(sec){ const s = this.st; if (!s.vid || this.liveMode) return; this.lastSeekAt = 0; this.set({ ...s, pos: Math.max(0, sec), at: serverNow() }); },
  next(fromVid){
    const s = this.st; if (fromVid && s.vid !== fromVid) return;
    const q = [...(s.queue || [])], it = q.shift();
    if (!it){ let pos = this.liveMode ? (this.ready ? (this.player.getCurrentTime() || 0) : (s.pos || 0)) : 0; this.set({ ...s, playing: false, pos, at: serverNow() }); return; }
    this.set({ vid: it.vid, title: it.title || '', playing: true, pos: 0, at: serverNow(), live_hint: !!it.live_hint, live_leader: ME.id, queue: q });
  },
  openPanel(){ this.render(); $('#radio').hidden = false; this.userGesture(); }
};
function isYouTubeLiveUrl(u){ return /youtube\.com\/live\//i.test(String(u || '').trim()) || /[?&]live=1(?:&|$)/i.test(String(u || '').trim()); }
function parseYouTube(u){
  u = (u || '').trim();
  if (/^[\w-]{11}$/.test(u)) return u;
  const m = u.match(/(?:youtu\.be\/|[?&]v=|\/(?:embed|live|shorts|v)\/)([\w-]{11})/);
  return m ? m[1] : null;
}
async function fetchTitle(vid){
  try { const r = await fetch('https://noembed.com/embed?url=' + encodeURIComponent('https://www.youtube.com/watch?v=' + vid)); const j = await r.json(); return (j && j.title) || ''; } catch(e){ return ''; }
}
/* ---- playlists: the shared radio state only knows a video + a queue of videos, so a playlist link is expanded into queue items.
   No API key: a hidden YouTube player loads the list and getPlaylist() tells us the video ids. */
function parseYouTubeList(u){ const m = String(u || '').match(/[?&]list=([\w-]+)/); return m ? m[1] : null; }
function ytApiReady(){
  return new Promise(res => {
    if (window.YT && YT.Player) return res(true);
    Radio.loadApi(); let n = 0;
    const t = setInterval(() => { if (window.YT && YT.Player){ clearInterval(t); res(true); } else if (++n > 50){ clearInterval(t); res(false); } }, 200);
  });
}
async function fetchPlaylistIds(list){
  if (!(await ytApiReady())) return null;
  return new Promise(res => {
    const box = document.createElement('div'); box.style.cssText = 'position:fixed;left:-10000px;top:0;width:200px;height:200px';
    const host = document.createElement('div'); box.appendChild(host); document.body.appendChild(box);
    let p, done = false, tries = 0, poll;
    const fin = ids => { if (done) return; done = true; clearInterval(poll); try { p && p.destroy(); } catch(e){} box.remove(); res(ids && ids.length ? ids : null); };
    try {
      p = new YT.Player(host, { width: 200, height: 200, playerVars: { listType: 'playlist', list, playsinline: 1, origin: location.origin },
        events: { onReady: () => { try { p.mute(); } catch(e){} poll = setInterval(() => { let ids = null; try { ids = p.getPlaylist(); } catch(e){} if (ids && ids.length) fin(ids); else if (++tries > 30) fin(null); }, 300); },
                  onError: () => fin(null) } });
    } catch(e){ fin(null); }
    setTimeout(() => fin(null), 12000);
  });
}
/* link -> { ids, note }. A plain video link gives one id; a link with list= gives the whole list (from the clicked video onward, optionally shuffled).
   If the list can't be opened (YouTube "Mix" lists often can't be embedded) we fall back to the single video: v=..., or the seed of an RD+videoId mix. */
async function resolveRadioInput(raw){
  const list = parseYouTubeList(raw), v = parseYouTube(raw), single = v || (list && (list.match(/^RD([\w-]{11})$/) || [])[1]) || null;
  if (!list) return { ids: single ? [single] : [], note: '' };
  toast('กำลังโหลดเพลย์ลิสต์…');
  let ids = await fetchPlaylistIds(list); ids = ids && ids.filter(id => /^[\w-]{11}$/.test(id));
  if (!ids || !ids.length) return { ids: single ? [single] : [], note: single ? 'เปิดทั้งเพลย์ลิสต์ไม่ได้ (Mix ของ YouTube มักฝังไม่ได้) เลยใช้เฉพาะเพลงต้นทางแทน' : '' };
  if ($('#rdShuffle').checked){ for (let i = ids.length - 1; i > 0; i--){ const j = Math.floor(Math.random() * (i + 1)); [ids[i], ids[j]] = [ids[j], ids[i]]; } }
  else if (v){ const i = ids.indexOf(v); if (i > 0) ids = ids.slice(i).concat(ids.slice(0, i)); }
  return { ids, note: '' };
}
async function fillQueueTitles(ids){ // titles for queue items arrive later so playing starts right away
  const titles = {}; await Promise.all(ids.map(async id => { titles[id] = await fetchTitle(id); }));
  const q = (Radio.st.queue || []);
  if (q.some(it => !it.title && titles[it.vid])) Radio.set({ ...Radio.st, queue: q.map(it => it.title || !titles[it.vid] ? it : { ...it, title: titles[it.vid] }) });
}
$('#rdPlayNow').onclick = async () => {
  const raw = $('#rdUrl').value, liveHint = isYouTubeLiveUrl(raw); $('#rdErr').textContent = '';
  const { ids, note } = await resolveRadioInput(raw);
  if (!ids.length){ $('#rdErr').textContent = parseYouTubeList(raw) ? 'เปิดเพลย์ลิสต์นี้ไม่ได้ (อาจเป็นลิสต์ส่วนตัว หรือเจ้าของไม่อนุญาตให้ฝัง) ลองวางลิงก์คลิปเดี่ยวแทน' : 'ลิงก์นี้ไม่ใช่ลิงก์ YouTube ลองคัดลอกลิงก์จากปุ่มแชร์ของ YouTube'; return; }
  $('#rdUrl').value = ''; if (note) toast(note);
  const [vid, ...rest] = ids, queue = [...rest.map(id => ({ vid: id, title: '', live_hint: false })), ...(Radio.st.queue || [])];
  if (queue.length > 30) toast('คิวเต็ม 30 เพลง เพลงท้าย ๆ ถูกตัดออก');
  Radio.play(vid, '', liveHint && !rest.length, queue);
  const t = await fetchTitle(vid); if (t && Radio.st.vid === vid && !Radio.st.title) Radio.set({ ...Radio.st, title: t, pos: Radio.liveMode ? (Radio.player.getCurrentTime() || 0) : Radio.expected(), at: serverNow() });
  if (rest.length) fillQueueTitles(rest.slice(0, 30));
};
$('#rdQueueAdd').onclick = async () => {
  const raw = $('#rdUrl').value, liveHint = isYouTubeLiveUrl(raw); $('#rdErr').textContent = '';
  const { ids, note } = await resolveRadioInput(raw);
  if (!ids.length){ $('#rdErr').textContent = parseYouTubeList(raw) ? 'เปิดเพลย์ลิสต์นี้ไม่ได้ (อาจเป็นลิสต์ส่วนตัว หรือเจ้าของไม่อนุญาตให้ฝัง) ลองวางลิงก์คลิปเดี่ยวแทน' : 'ลิงก์นี้ไม่ใช่ลิงก์ YouTube ลองคัดลอกลิงก์จากปุ่มแชร์ของ YouTube'; return; }
  $('#rdUrl').value = ''; if (note) toast(note);
  if (ids.length === 1){ // single video: titled before it joins the queue, as before
    const title = await fetchTitle(ids[0]);
    if (!Radio.st.vid){ Radio.play(ids[0], title, liveHint); return; }
    Radio.set({ ...Radio.st, pos: Radio.expected(), at: serverNow(), queue: [...(Radio.st.queue || []), { vid: ids[0], title, live_hint: liveHint }].slice(0, 30) });
    toast(note ? note + ' · เพิ่มเข้าคิวแล้ว' : 'เพิ่มเข้าคิวแล้ว'); return;
  }
  if (!Radio.st.vid){ const [vid, ...rest] = ids; Radio.play(vid, '', false, rest.map(id => ({ vid: id, title: '', live_hint: false }))); fillQueueTitles(rest.slice(0, 30)); toast('เพิ่ม ' + Math.min(ids.length, 31) + ' เพลงแล้ว'); return; }
  const room = 30 - (Radio.st.queue || []).length, add = ids.slice(0, Math.max(0, room));
  if (!add.length){ toast('คิวเต็ม 30 เพลงแล้ว'); return; }
  Radio.set({ ...Radio.st, pos: Radio.expected(), at: serverNow(), queue: [...(Radio.st.queue || []), ...add.map(id => ({ vid: id, title: '', live_hint: false }))] });
  toast('เพิ่ม ' + add.length + ' เพลงเข้าคิวแล้ว' + (add.length < ids.length ? ' (คิวเต็ม 30)' : '')); fillQueueTitles(add);
};
$('#rdPlay').onclick = () => Radio.toggle();
$('#miniPlay').onclick = () => Radio.toggle();
$('#rdNext').onclick = () => Radio.next();
$('#miniOpen').onclick = () => Radio.openPanel();
$('#miniFold').onclick = $('#miniFab').onclick = () => { Radio.folded = !Radio.folded; LS.set('jt-mini-fold', Radio.folded); Radio.render(); };
$('#miniTv').onclick = () => { Radio.tv = !Radio.tv; LS.set('jt-tv', Radio.tv); Radio.render(); };
$('#miniSize').onclick = () => { Radio.small = !Radio.small; LS.set('jt-mini-small', Radio.small); Radio.render(); };
$('#unmuteBtn').onclick = () => Radio.userGesture();
$('#rdClose').onclick = () => { $('#radio').hidden = true; };
$('#radio').addEventListener('click', e => { if (e.target.id === 'radio') $('#radio').hidden = true; });
$('#rdSeek').addEventListener('input', () => { Radio.seeking = true; });
$('#rdSeek').addEventListener('change', () => { Radio.seeking = false; const dur = Radio.ready ? Radio.player.getDuration() : 0; if (dur) Radio.seek($('#rdSeek').value / 1000 * dur); });
$('#rdVol').value = Radio.vol;
$('#rdVol').addEventListener('input', e => { Radio.vol = +e.target.value; LS.set('jt-vol', Radio.vol); if (Radio.ready){ Radio.player.setVolume(Radio.vol); if (Radio.muted) Radio.userGesture(); } });
setInterval(() => { Radio.tick(); if (Radio.st.vid) { Radio.sync(false); Radio.liveHeartbeat(); } }, 1000);
document.addEventListener('pointerdown', () => { if (Radio.muted && Radio.ready && Radio.st.vid) Radio.userGesture(); }, true);

/* ---------- lobby state ---------- */
async function refreshLobby(){
  try {
    const t0 = Date.now(); const { data, error } = await sb.rpc('get_lobby'); const t1 = Date.now();
    if (error || !data) return;
    L.offset = data.now - (t0 + t1) / 2;
    L.mode = data.radio_mode; L.hasOwner = data.has_owner;
    if (JSON.stringify(data.radio || {}) !== JSON.stringify(Radio.st)) Radio.apply(data.radio || {});
    if (data.puzzle !== L.puzzle) setPuzzle(data.puzzle, false);
    L.puzzleInfo = data.puzzle_info;
    if (data.weather && data.weather !== L.weather) applyWeather(data.weather);
    Radio.render(); renderSettings();
  } catch(e){}
}
setInterval(() => { if (Room.me && !document.hidden) refreshLobby(); }, 20000);
document.addEventListener('visibilitychange', () => { if (!document.hidden && Room.me){ refreshLobby(); if (!$('#game').hidden) refetch(); } });

/* ---------- puzzle on the table ---------- */
async function setPuzzle(code, announce, by){
  L.puzzle = code;
  if (!code){ Room.tableImg = null; return; }
  try {
    const { data } = await sb.rpc('open_room', { p_code: code, p_pass: null });
    if (!data || data.status !== 'ok' || L.puzzle !== code) return;
    const cv = await loadCanvas(data.room.image);
    Room.tableImg = cv;
    startGame(data.room, cv, data.pieces);
    if (announce) toast(`${by || 'เพื่อน'} วางรูปใหม่บนโต๊ะแล้ว`);
  } catch(e){ toast('โหลดจิ๊กซอว์บนโต๊ะไม่สำเร็จ'); }
}
const loadCanvas = url => new Promise((res, rej) => { const img = new Image(); img.onload = () => { const c = document.createElement('canvas'); c.width = img.naturalWidth; c.height = img.naturalHeight; c.getContext('2d').drawImage(img, 0, 0); res(c); }; img.onerror = rej; img.src = url; });
function tableTapped(){
  if (!L.puzzle || !S.game || S.code !== L.puzzle){ if (!L.puzzle) openSetup(); else toast('กำลังโหลดจิ๊กซอว์…'); return; }
  openPuzzle();
}
function openPuzzle(){
  $('#game').hidden = false; document.body.classList.add('puzzle-open');
  relayout(); refetch(); playAct();
}
function closePuzzle(){ if (drag) cancelDrag(false); pend = null; $('#game').hidden = true; document.body.classList.remove('puzzle-open'); }
$('#backBtn').onclick = closePuzzle;
$('#againBtn').onclick = () => openSetup();
$('#viewBtn').onclick = () => { pqHold(true); $('#done').hidden = true; };
$('#newPuzzleBtn').onclick = () => openSetup();

/* new puzzle sheet */
const pick = { src: null, count: PQ.n, cols: 0, rows: 0, E: null };
const prev = $('#prev');
function refreshPick(){
  const ar = pick.src.width / pick.src.height;
  [pick.cols, pick.rows] = gridFor(pick.count, ar);
  pick.E = makeEdges(pick.cols, pick.rows);
  renderChips(); drawPreview(); pqPrefs();
  const n = pick.cols * pick.rows;
  $('#gridHint').textContent = `รูปนี้จะได้ ${pick.cols} × ${pick.rows} = ${n} ชิ้น` + (n !== pick.count ? ` (ปรับจาก ${pick.count} ให้ชิ้นออกมาเป็นสี่เหลี่ยมพอดีรูป)` : '');
  $('#startBtn').textContent = `วางบนโต๊ะ · ${n} ชิ้น`;
}
function renderChips(){
  const ar = pick.src.width / pick.src.height, box = $('#counts'); box.innerHTML = '';
  COUNTS.forEach(n => {
    const [c, r] = gridFor(n, ar), b = document.createElement('button');
    b.className = 'chip'; b.setAttribute('aria-pressed', n === pick.count);
    b.innerHTML = `<b>${c * r}</b><small>${c} × ${r}</small>`;
    b.onclick = () => { pick.count = n; $('#customN').value = ''; refreshPick(); };
    box.appendChild(b);
  });
}
$('#customN').addEventListener('input', e => {
  const n = parseInt(e.target.value, 10);
  if (!n || n < 4){ $('#gridHint').textContent = 'ใส่อย่างน้อย 4 ชิ้น'; return; }
  pick.count = Math.min(MAXN, n); if (n > MAXN) e.target.value = MAXN;
  refreshPick();
});
function drawPreview(){
  if (!pick.src || $('#setup').hidden) return;
  const wrap = $('#prevWrap'), maxW = Math.max(200, wrap.clientWidth - 16), maxH = Math.min(380, window.innerHeight * .4);
  const ar = pick.src.width / pick.src.height;
  let w = maxW, h = w / ar; if (h > maxH){ h = maxH; w = h * ar; }
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  prev.width = Math.round(w * dpr); prev.height = Math.round(h * dpr); prev.style.width = w + 'px'; prev.style.height = h + 'px';
  const g = prev.getContext('2d'); g.setTransform(dpr, 0, 0, dpr, 0, 0);
  g.drawImage(pick.src, 0, 0, w, h);
  const cw = w / pick.cols, ch = h / pick.rows, E = pick.E;
  const strokeAll = () => {
    for (let r = 1; r < pick.rows; r++) for (let c = 0; c < pick.cols; c++){ const p = edgePts(E, 'h', r, c, cw, ch); g.beginPath(); g.moveTo(p[0][0], p[0][1]); trace(g, p, false); g.stroke(); }
    for (let r = 0; r < pick.rows; r++) for (let c = 1; c < pick.cols; c++){ const p = edgePts(E, 'v', r, c, cw, ch); g.beginPath(); g.moveTo(p[0][0], p[0][1]); trace(g, p, false); g.stroke(); }
  };
  g.lineJoin = 'round'; g.strokeStyle = 'rgba(40,20,10,.35)'; g.lineWidth = 3; strokeAll();
  g.strokeStyle = 'rgba(255,255,255,.92)'; g.lineWidth = 1.3; strokeAll();
}
$('#file').addEventListener('change', e => { const files = [...e.target.files]; e.target.value = ''; if (files.length) pickFiles(files); });
$('#rotOpt').checked = PQ.rot; $('#rotOpt').addEventListener('change', pqPrefs);
$('#sampleBtn').onclick = () => { pick.src = paintSample(); refreshPick(); };
function renderSetupWarn(){
  const has = S.game && S.code === L.puzzle, unfinished = has && !allPlaced(), lose = has && albumOn() && !tableSaved();
  const placed = S.pieces.filter(p => p.srv.state === 'placed').length;
  $('#setupWarn').hidden = !unfinished && !lose; $('#warnSave').hidden = !lose;
  $('#setupWarn').textContent = (unfinished ? `รูปบนโต๊ะตอนนี้ยังต่อไม่เสร็จ (${placed} / ${S.pieces.length} ชิ้น) ` : lose ? 'รูปบนโต๊ะตอนนี้ยังไม่ได้บันทึก ' : '')
    + (lose ? 'ถ้าวางรูปใหม่ รูปเดิมจะถูกลบถาวร' : albumOn() ? 'รูปเดิมบันทึกอยู่ในอัลบั้มแล้ว กลับมาต่อได้' : 'ถ้าวางรูปใหม่ รูปเดิมจะถูกเก็บไป');
  if (albumOn()) $('#setupNote').textContent = 'ทุกคนที่เข้าห้องนั่งเล่นจะเห็นรูปนี้ ถ้าไม่มีใครกดบันทึกลงอัลบั้ม รูปจะถูกลบจากเซิร์ฟเวอร์เมื่อเปลี่ยนรูปใหม่';
}
function openSetup(){
  renderSetupWarn(); pqHold(true); pqRender(); $('#pqAdd').hidden = !(S.game && S.code === L.puzzle && !allPlaced());
  $('#setupErr').textContent = ''; $('#setup').hidden = false;
  if (!pick.src){ pick.src = paintSample(); refreshPick(); } else drawPreview();
}
$('#setupCancel').onclick = () => { $('#setup').hidden = true; };
function compress(src){
  const m = Math.min(1, 1400 / Math.max(src.width, src.height));
  const c = document.createElement('canvas'); c.width = Math.round(src.width * m); c.height = Math.round(src.height * m);
  c.getContext('2d').drawImage(src, 0, 0, c.width, c.height);
  let url = c.toDataURL('image/jpeg', .82);
  if (url.length > 3500000) url = c.toDataURL('image/jpeg', .6);
  return { canvas: c, url };
}
function thumbOf(canvas, size, q){ const t = document.createElement('canvas'), k = size / Math.max(canvas.width, canvas.height); t.width = Math.round(canvas.width * k); t.height = Math.round(canvas.height * k); t.getContext('2d').drawImage(canvas, 0, 0, t.width, t.height); return t.toDataURL('image/jpeg', q); }
async function placePicture(src, cols, rows, edges, rotate){
  const up = compress(src), { data: code, error } = await sb.rpc('create_room', { p_image: up.url, p_thumb: thumbOf(up.canvas, 240, .7), p_cols: cols, p_rows: rows, p_edges: edges,
    p_rotate: rotate, p_name: 'ห้องนั่งเล่น', p_host: ME.name, p_pass: null });
  if (error || !code) throw error || new Error('no code');
  await putOnTable(code);
}
$('#startBtn').onclick = async () => {
  audioInit(); $('#setupErr').textContent = ''; pqPrefs();
  busy('กำลังวางรูปบนโต๊ะ…');
  try { await placePicture(pick.src, pick.cols, pick.rows, pick.E, $('#rotOpt').checked); busy(); $('#setup').hidden = true; openPuzzle(); }
  catch(e){ busy(); $('#setupErr').textContent = 'วางรูปไม่สำเร็จ ลองเช็กอินเทอร์เน็ตแล้วกดใหม่'; }
};

/* ---------- settings ---------- */
function renderSettings(){
  const ul = $('#plist'); ul.innerHTML = '';
  S.players.forEach(pl => { const li = document.createElement('li'), i = document.createElement('i'); i.style.background = pl.color; li.append(i, (pl.name || 'เพื่อน') + (pl.me ? ' (คุณ)' : '')); ul.appendChild(li); });
  $('#ownerInfo').textContent = L.isOwner ? 'คุณคือเจ้าของบ้าน ตั้งได้ว่าใครเปลี่ยนวิทยุได้' : L.hasOwner ? 'ถ้าคุณเป็นเจ้าของบ้าน ใส่ PIN เพื่อยืนยัน' : 'ยังไม่มีเจ้าของบ้าน ตั้ง PIN เพื่อเป็นเจ้าของบ้าน (เก็บ PIN ไว้ ใช้ยืนยันบนเครื่องอื่น)';
  $('#ownerRow').hidden = L.isOwner;
  $('#ownerBtn').textContent = L.hasOwner ? 'ยืนยัน' : 'ตั้งเป็นเจ้าของบ้าน';
  $('#modeRow').hidden = !L.isOwner; $('#lockRow').hidden = !L.isOwner; $('#lockOff').hidden = !RoomKey.locked;
  $('#lockSet').textContent = RoomKey.locked ? 'เปลี่ยนรหัส' : 'ตั้งรหัส';
  $('#lockInfo').textContent = RoomKey.locked ? 'ห้องนี้มีรหัสแล้ว ถ้าเปลี่ยน เครื่องอื่นทุกเครื่องต้องใส่รหัสใหม่' : 'ตอนนี้ใครมีลิงก์ก็เข้าห้อง อ่านแชท และดูอัลบั้มได้ ตั้งรหัสแล้วบอกเพื่อนเองนะ';
  $('#modeAll').setAttribute('aria-pressed', L.mode === 'all'); $('#modeOwner').setAttribute('aria-pressed', L.mode === 'owner');
}
$('#settingsBtn').onclick = () => { $('#stErr').textContent = ''; renderSettings(); $('#settings').hidden = false; };
$('#stClose').onclick = () => { $('#settings').hidden = true; };
$('#settings').addEventListener('click', e => { if (e.target.id === 'settings') $('#settings').hidden = true; });
$('#stProfile').onclick = () => { $('#settings').hidden = true; buildEnter(); $('#enterBtn').textContent = 'บันทึก'; $('#enter').hidden = false; };
$('#ownerBtn').onclick = async () => {
  const pin = $('#ownerPin').value.trim(); $('#stErr').textContent = '';
  if (pin.length < 4){ $('#stErr').textContent = 'PIN ต้องมีอย่างน้อย 4 ตัว'; return; }
  try {
    if (!L.hasOwner){ const { data } = await sb.rpc('claim_owner', { p_pin: pin }); if (data !== true){ $('#stErr').textContent = 'มีคนตั้งเจ้าของบ้านไปก่อนแล้ว ลองใส่ PIN ยืนยันแทน'; L.hasOwner = true; renderSettings(); return; } }
    const { data: ok } = await sb.rpc('check_owner', { p_pin: pin });
    if (ok !== true){ $('#stErr').textContent = 'PIN ไม่ถูกต้อง'; return; }
    L.pin = pin; L.isOwner = true; L.hasOwner = true; LS.set('jt-owner-pin', pin); $('#ownerPin').value = '';
    renderSettings(); Radio.render(); toast('ยืนยันเจ้าของบ้านแล้ว');
  } catch(e){ $('#stErr').textContent = 'เชื่อมต่อไม่ได้ ลองใหม่อีกครั้ง'; }
};
async function setLock(pass){
  $('#stErr').textContent = ''; $('#lockSet').disabled = $('#lockOff').disabled = true;
  const old = S.chan; RoomKey.changing = true; // requests already on their way may be refused
  try {
    const { data, error } = await sb.rpc('room_set_password', { p_pin: L.pin, p_pass: pass });
    if (error){ $('#stErr').textContent = error.code === 'PGRST202' ? 'ระบบรหัสห้องยังไม่ได้ติดตั้งในฐานข้อมูล' : 'ตั้งรหัสไม่สำเร็จ ลองใหม่อีกครั้ง'; return; }
    if (!data.ok){ $('#stErr').textContent = data.wait ? 'ลองหลายครั้งเกินไป รอ 10 นาทีแล้วลองใหม่' : data.why === 'pin' ? 'PIN เจ้าของบ้านไม่ถูกต้อง ยืนยันใหม่ก่อน' : 'รหัสต้องยาว 6–40 ตัว'; return; }
    keepRoomKey(data.key); RoomKey.locked = !!data.locked; RoomKey.topic = data.topic; $('#lockPass').value = '';
    if (old) try { await old.send({ type: 'broadcast', event: 'lock', payload: {} }); } catch(e){}
    connect(); renderSettings(); toast(data.locked ? 'ตั้งรหัสห้องแล้ว บอกรหัสใหม่กับเพื่อนได้เลย' : 'ยกเลิกรหัสห้องแล้ว');
  } catch(e){ $('#stErr').textContent = 'เชื่อมต่อไม่ได้ ลองใหม่อีกครั้ง'; }
  finally { RoomKey.changing = false; $('#lockSet').disabled = $('#lockOff').disabled = false; }
}
$('#lockSet').onclick = () => { const v = $('#lockPass').value.trim(); if (v.length < 6){ $('#stErr').textContent = 'รหัสต้องมีอย่างน้อย 6 ตัว'; return; } setLock(v); };
$('#lockOff').onclick = () => { if (confirm('ยกเลิกรหัสห้อง? ใครมีลิงก์จะเข้าห้องและดูแชทกับอัลบั้มได้')) setLock(''); };
async function setMode(m){
  try { const { data } = await sb.rpc('set_radio_mode', { p_mode: m, p_pin: L.pin }); if (data !== true) throw 0;
    L.mode = m; renderSettings(); Radio.render(); if (S.chan) S.chan.send({ type: 'broadcast', event: 'mode', payload: { mode: m } }).catch(() => {}); }
  catch(e){ $('#stErr').textContent = 'เปลี่ยนไม่สำเร็จ ลองใหม่อีกครั้ง'; }
}
$('#modeAll').onclick = () => setMode('all');
$('#modeOwner').onclick = () => setMode('owner');

/* ---------- players ---------- */
function syncPresence(){
  if (!S.chan) return;
  const st = S.chan.presenceState(), players = [];
  for (const [key, metas] of Object.entries(st)){
    const m = metas[metas.length - 1] || {};
    players.push({ key, name: m.name, color: m.color || colorOf(key), me: key === ME.id });
  }
  if (!players.some(p => p.me)) players.unshift({ key: ME.id, name: ME.name, color: ME.color, me: true });
  S.players = players.sort((a, b) => (b.me - a.me)); renderPlayers(); renderSettings();
  const here = new Set(players.map(p => p.key));
  Room.others.forEach((a, k) => { if (!here.has(k) && Date.now() - a.seen > 5000) Room.others.delete(k); });
  S.pieces.forEach(p => { if (p.holder && !here.has(p.holder.key)){ p.holder = null; p.rpos = null; show(p); } });
}
function renderPlayers(){
  const box = $('#players'); box.innerHTML = '';
  $('#onlineN').textContent = S.players.length;
  S.players.forEach(pl => {
    const a = pl.me ? Room.me : Room.others.get(pl.key), look = pl.me ? ME : a || { k: pl.key };
    const row = document.createElement('div'); row.className = 'pp';
    const cv = headIcon(look);
    const nm = document.createElement('span'); nm.textContent = pl.name || 'เพื่อน'; nm.style.color = nameInk(pl.color);
    const where = document.createElement('small'); where.textContent = pl.me ? 'คุณ' : a && a.sit ? 'นั่งเล่นอยู่' : '';
    row.append(cv, nm, where); box.appendChild(row);
  });
}
function setConn(ok){ $('#conn').hidden = ok; $('#connDot').classList.toggle('off', !ok); }
$('#peopleBtn').onclick = e => { e.stopPropagation(); const open = $('#peoplePop').hidden; renderPlayers(); $('#peoplePop').hidden = !open; $('#peopleBtn').setAttribute('aria-expanded', open); };
document.addEventListener('pointerdown', e => { if (!$('#peoplePop').hidden && !$('#peoplePop').contains(e.target) && !$('#peopleBtn').contains(e.target)){ $('#peoplePop').hidden = true; $('#peopleBtn').setAttribute('aria-expanded', false); } });
$('#lookBtn').onclick = () => { $('#peoplePop').hidden = true; $('#peopleBtn').setAttribute('aria-expanded', false); buildEnter(); $('#enter').hidden = false; };
/* dock */
function openDrawGuess(){ dgOpen(); }
$('#dkTable').onclick = () => { strollTo('table'); openTableSheet(); };
$('#dkDraw').onclick = () => { audioInit(); strollTo('easel'); openBoard(); };
$('#dkCafe').onclick = () => cfOpen();
$('#dkRadio').onclick = () => { audioInit(); strollTo('radio'); Radio.openPanel(); };

/* ---------- realtime channel (one for the whole living room) ---------- */
let joinTimer = 0, retry = 0;
function connect(){
  disconnect();
  const ch = sb.channel(RoomKey.topic, { config: { presence: { key: ME.id }, broadcast: { self: false } } });
  S.chan = ch;
  const mine = fn => p => { if (S.chan === ch) fn(p.payload); };
  ch.on('broadcast', { event: 'pos' }, mine(onPos))
    .on('broadcast', { event: 'chat' }, mine(m => addMsg(m, true)))
    .on('broadcast', { event: 'radio' }, mine(st => Radio.apply(st)))
    .on('broadcast', { event: 'radio_live_anchor' }, mine(anchor => Radio.onLiveAnchor(anchor)))
    .on('broadcast', { event: 'mode' }, mine(m => { L.mode = m.mode; Radio.render(); renderSettings(); }))
    .on('broadcast', { event: 'puzzle' }, mine(m => { if (m.code !== L.puzzle){ const open = !$('#game').hidden; setPuzzle(m.code, true, m.by).then(() => { if (open) openPuzzle(); }); } }))
    .on('broadcast', { event: 'lock' }, mine(() => refreshLobby())) // password changed: this request is refused, which shows the password box
    .on('broadcast', { event: 'pq' }, mine(onPq))
    .on('broadcast', { event: 'album' }, mine(onAlbum))
    .on('broadcast', { event: 'weather' }, mine(m => applyWeather(m.w, m.by)))
    .on('broadcast', { event: 'emo' }, mine(onEmoji))
    .on('broadcast', { event: 'typing' }, mine(onTyping))
    .on('broadcast', { event: 'pet' }, mine(onPet))
    .on('broadcast', { event: 'table' }, mine(onTable))
    .on('broadcast', { event: 'table?' }, mine(onTableAsk))
    .on('broadcast', { event: 'bd' }, mine(onBoard))
    .on('broadcast', { event: 'drag' }, mine(onDrag))
    .on('broadcast', { event: 'release' }, mine(onRelease))
    .on('broadcast', { event: 'draw_guess' }, mine(DG.onBroadcast))
    .on('broadcast', { event: 'word_chain' }, mine(WC.onBroadcast))
    .on('broadcast', { event: 'cafe' }, mine(CF.onBroadcast))
    .on('presence', { event: 'sync' }, () => { if (S.chan === ch) syncPresence(); })
    .subscribe((status, err) => {
      if (err) console.warn('realtime', status, err);
      if (S.chan !== ch) return;
      if (status === 'SUBSCRIBED'){
        S.connected = true; retry = 0; clearTimeout(joinTimer); setConn(true);
        ch.track({ name: ME.name, color: ME.color }).catch(() => {});
        sendPos(true); askTable(); refreshLobby(); if (!$('#game').hidden) refetch(); if (Board.open) loadBoard();
      } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED'){
        S.connected = false; setConn(false); scheduleReconnect();
      }
    });
  clearTimeout(joinTimer); joinTimer = setTimeout(() => { if (S.chan === ch && !S.connected){ setConn(false); scheduleReconnect(); } }, 12000);
}
function scheduleReconnect(){
  clearTimeout(joinTimer);
  const wait = Math.min(30000, 3000 * 2 ** retry++);
  joinTimer = setTimeout(() => { if (!S.connected) connect(); }, wait);
}
function disconnect(){ if (S.chan){ const c = S.chan; S.chan = null; S.connected = false; try { sb.removeChannel(c); } catch(e){} } }

/* ---------- start ---------- */
async function enterLobby(){
  const [sx, sy] = SPAWN;
  Room.me = makeAvatar(ME.id, ME.name, ME.color, 0, sx * T + 12 + (Math.random() * 2 | 0) * T, sy * T + 22, { ch: ME.ch });
  Room.me.dir = 1;
  S.players = [{ key: ME.id, name: ME.name, color: ME.color, me: true }]; renderPlayers();
  if (L.pin){ try { const { data } = await sb.rpc('check_owner', { p_pin: L.pin }); L.isOwner = data === true; if (!L.isOwner){ L.pin = null; LS.set('jt-owner-pin', null); } } catch(e){} }
  followWeather(); connect(); refreshLobby(); loadHistory(); loadBoard();
  setTimeout(() => $('#hint').classList.add('fade'), 9000);
}
window.addEventListener('resize', () => { clearTimeout(window.__rt); window.__rt = setTimeout(() => { if (!$('#game').hidden){ layout(); S.pieces.forEach(p => { if (p.where !== 'drag') sizeFor(p); posTag(p); }); } drawPreview(); }, 120); });
paintRoom(); buildEnter(); requestAnimationFrame(frame);
if (ME.name) $('#enterBtn').focus();
