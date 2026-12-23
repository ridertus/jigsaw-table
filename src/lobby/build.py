import pathlib
d = pathlib.Path(__file__).parent
r = lambda n: (d / n).read_text(encoding="utf-8-sig")
html = f'''<!doctype html>
<html lang="th">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<meta name="apple-mobile-web-app-capable" content="yes">
<meta name="mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-title" content="โต๊ะจิ๊กซอว์">
<meta name="theme-color" content="#1c1114">
<meta name="description" content="ห้องนั่งเล่นพิกเซลสำหรับต่อจิ๊กซอว์กับเพื่อน คุยกันได้ และเปิดวิทยุฟังพร้อมกัน">
<title>โต๊ะจิ๊กซอว์ · ห้องนั่งเล่น</title>
<link rel="icon" href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 64 64'%3E%3Crect x='6' y='14' width='40' height='40' rx='6' fill='%2338b2a6'/%3E%3Ccircle cx='26' cy='12' r='8' fill='%2338b2a6'/%3E%3Ccircle cx='48' cy='34' r='8' fill='%23e2b06e'/%3E%3C/svg%3E">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Mitr:wght@400;500;600&family=Nunito:wght@600;700;800&display=swap">
<style>
{r('base.css')}
{r('extra.css')}
{r('lobby.css')}
{r('../shared/zoom.css')}
{r('board.css')}
{r('draw-guess.css')}
{r('word-chain.css')}
{r('cafe.css')}
</style>
</head>
<body>
{r('body.html')}
<script src="https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.49.4/dist/umd/supabase.js"></script>
<script>
{r('prelude.js')}
{r('common.js')}
{r('head.js')}
{r('room.js')}
{r('art.js')}
{r('icons.js')}
{r('pets.js')}
{r('table-games.js')}
{r('../shared/zoom.js')}
{r('puzzle.js')}
{r('playtime.js')}
{r('hud.js')}
{r('ambient.js')}
{r('board.js')}
{r('draw-guess.js')}
{r('word-chain.js')}
{r('cafe.js')}
{r('album.js')}
{r('queue.js')}
{r('lobby.js')}
}})();
</script>
</body>
</html>
'''
root = pathlib.Path(__file__).parent.parent.parent
# character sprites are small enough to live inside the page
import base64, json as _json
_atlas = base64.b64encode((root / 'assets' / 'chars' / 'chars.png').read_bytes()).decode()
html = html.replace("CHAR_ATLAS.src = 'assets/chars/chars.png';", "CHAR_ATLAS.src = 'data:image/png;base64," + _atlas + "';")
html = html.replace("/*CHAR_FEET*/null", _json.dumps(_json.loads((root / 'assets' / 'chars' / 'chars.json').read_text())['feet']))
_cats = base64.b64encode((root / 'assets' / 'chars' / 'cats.png').read_bytes()).decode()
html = html.replace("CAT_ATLAS.src = 'assets/chars/cats.png';", "CAT_ATLAS.src = 'data:image/png;base64," + _cats + "';")
html = html.replace("/*CAT_FEET*/null", _json.dumps(_json.loads((root / 'assets' / 'chars' / 'cats.json').read_text())['feet']))
(root / 'lobby.html').write_text(html, encoding="utf-8")
