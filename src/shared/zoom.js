/* ---------- zooming the puzzle board (shared by the lobby and the solo page) ----------
   The board keeps its size (S.W x S.H) and every piece keeps its place on it; #frame is only moved and scaled with a CSS transform.
   Screen -> board: boardPt(). Anything drawn outside the board (the piece being dragged) has to scale itself by View.z. */
const View = { z: 1, x: 0, y: 0 };
const boardArea = $('#boardArea'), frameEl = $('#frame');
const viewMax = () => S.cw ? clamp(110 / Math.min(S.cw, S.ch), 2.5, 8) : 2.5;
function applyView(smooth){
  if (View.z < 1.02){ View.z = 1; View.x = View.y = 0; }
  else {
    const fit = (size, room, base, off) => { const s = size * View.z, m = 28; return (s <= room ? (room - s) / 2 : clamp(base + off, room - s - m, m)) - base; };
    View.x = fit(frameEl.offsetWidth, boardArea.clientWidth, frameEl.offsetLeft, View.x);
    View.y = fit(frameEl.offsetHeight, boardArea.clientHeight, frameEl.offsetTop, View.y);
  }
  const on = View.z > 1;
  frameEl.style.transition = smooth && !matchMedia('(prefers-reduced-motion: reduce)').matches ? 'transform .22s ease-out' : 'none';
  frameEl.style.transform = on ? `translate(${View.x}px, ${View.y}px) scale(${View.z})` : '';
  frameEl.style.setProperty('--iz', 1 / View.z); // name tags keep their size
  boardArea.classList.toggle('zoomed', on); setPressed('#tZoom', on);
  $('#tZoom').title = on ? `ซูม ${Math.round(View.z * 100)}% แตะเพื่อดูทั้งกระดาน` : 'ซูมกระดาน (หรือใช้สองนิ้ว)';
}
/* scale to z while the point under (cx, cy) on screen stays put */
function zoomTo(cx, cy, z, smooth){
  const r = boardArea.getBoundingClientRect(), ax = cx - r.left, ay = cy - r.top, L = frameEl.offsetLeft, T = frameEl.offsetTop;
  z = clamp(z, 1, viewMax());
  const lx = (ax - L - View.x) / View.z, ly = (ay - T - View.y) / View.z;
  View.z = z; View.x = ax - L - lx * z; View.y = ay - T - ly * z; applyView(smooth);
}
function resetView(smooth){ View.z = 1; applyView(smooth); }
function boardPt(x, y){ const r = board.getBoundingClientRect(); return { bx: (x - r.left) / View.z, by: (y - r.top) / View.z }; }
/* a piece let go beyond the edge of what is visible stays at that edge, not somewhere out of sight */
function visiblePt(x, y){ const r = boardArea.getBoundingClientRect(); return boardPt(clamp(x, r.left, r.right), clamp(y, r.top, r.bottom)); }
/* how close to home a piece must land: about a fingertip on screen, never more than half a cell (or the neighbouring cell would lock it) */
const snapRange = () => { const c = Math.min(S.cw, S.ch); return Math.min(Math.max(18 / View.z, c * .4), c * .5); };
/* sharp enough to zoom into, but no sharper than the picture itself */
const pieceRes = () => clamp(S.src.width / S.W, Math.min(2, window.devicePixelRatio || 1), 5);

/* fingers: two = pinch and move, one on an empty spot = move the zoomed board */
const Fingers = new Map(); let grip = null, panId = null;
function gripFrom(){ const [a, b] = [...Fingers.values()]; return { d: Math.hypot(a.x - b.x, a.y - b.y) || 1, x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }; }
document.addEventListener('pointerdown', e => { // runs before the rule that drops a held piece when another finger lands
  if (e.pointerType !== 'touch' || !boardArea.contains(e.target) || e.target.closest('#ref,.done-card')) return;
  if (drag && drag.id !== e.pointerId && drag.from === 'loose' && Date.now() - (drag.t0 || 0) < 300) cancelDrag(false); // it was the first finger of a pinch
}, true);
boardArea.addEventListener('pointerdown', e => {
  if (e.target.closest('#ref,.done-card') || !S.game) return;
  if (e.pointerType === 'mouse'){ if (!drag && !pend && View.z > 1 && e.button < 2){ e.preventDefault(); panId = e.pointerId; Fingers.set(e.pointerId, { x: e.clientX, y: e.clientY }); boardArea.classList.add('panning'); } return; }
  Fingers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (drag) return;
  if (Fingers.size === 2){ if (typeof clearPending === 'function') clearPending(); else pend = null; panId = null; grip = gripFrom(); }
  else if (Fingers.size === 1 && !pend && View.z > 1) panId = e.pointerId;
});
window.addEventListener('pointermove', e => {
  const f = Fingers.get(e.pointerId); if (!f) return;
  const dx = e.clientX - f.x, dy = e.clientY - f.y; f.x = e.clientX; f.y = e.clientY;
  if (drag) return;
  if (grip && Fingers.size >= 2){
    const g = gripFrom(); View.x += g.x - grip.x; View.y += g.y - grip.y; const z = View.z * g.d / grip.d; grip = g; zoomTo(g.x, g.y, z);
  } else if (panId === e.pointerId && !pend){ View.x += dx; View.y += dy; applyView(); }
}, { passive: true });
function liftFinger(e){
  if (!Fingers.delete(e.pointerId)) return;
  if (panId === e.pointerId){ panId = null; boardArea.classList.remove('panning'); }
  if (grip && Fingers.size < 2){ grip = null; if (View.z < 1.08) resetView(true); else if (Fingers.size === 1) panId = [...Fingers.keys()][0]; }
  else if (grip) grip = gripFrom();
}
window.addEventListener('pointerup', liftFinger, true); window.addEventListener('pointercancel', liftFinger, true);
window.addEventListener('blur', () => { Fingers.clear(); grip = panId = null; boardArea.classList.remove('panning'); });
['gesturestart', 'gesturechange'].forEach(n => boardArea.addEventListener(n, e => e.preventDefault())); // iPad Safari would zoom the page
boardArea.addEventListener('wheel', e => {
  if (!S.game || drag) return; e.preventDefault();
  const step = e.deltaMode ? e.deltaY * 30 : e.deltaY;
  zoomTo(e.clientX, e.clientY, View.z * Math.exp(-clamp(step, -120, 120) * (e.ctrlKey ? .01 : .0022)));
}, { passive: false });
$('#tZoom').onclick = () => { if (View.z > 1) resetView(true); else { const r = boardArea.getBoundingClientRect(); zoomTo(r.left + r.width / 2, r.top + r.height / 2, Math.min(2.5, viewMax()), true); } };

/* holding a piece near the edge of a zoomed board moves the board along */
let edgeSince = 0;
requestAnimationFrame(function edgePan(){
  requestAnimationFrame(edgePan);
  if (!drag || View.z === 1){ edgeSince = 0; return; }
  const r = boardArea.getBoundingClientRect(), px = drag.x - drag.gx, py = drag.y - drag.gy, EX = Math.min(54, r.width * .14), EY = Math.min(54, r.height * .14);
  const push = (v, a, b, E) => v < a + E ? (a + E - v) / E : v > b - E ? (b - E - v) / E : 0;
  const vx = clamp(push(px, r.left, r.right, EX), -1, 1), vy = clamp(push(py, r.top, r.bottom, EY), -1, 1);
  if (!vx && !vy) drag.inside = true; // a piece coming up from the tray crosses the edge first: wait until it has been inside
  if ((!vx && !vy) || !drag.inside || drag.y > r.bottom + 6){ edgeSince = 0; return; }
  const now = performance.now(); if (!edgeSince) edgeSince = now;
  if (now - edgeSince < 350) return; // only passing through
  const bx = View.x, by = View.y; View.x += vx * 9; View.y += vy * 9; applyView();
  if ((View.x !== bx || View.y !== by) && typeof sendDrag === 'function') sendDrag();
});
