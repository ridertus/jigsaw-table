-- เวลาต่อจิ๊กซอว์: นับเฉพาะช่วงที่มีคนเปิดหน้าจิ๊กซอว์และกำลังเล่นอยู่ (รันซ้ำได้ ต้องรัน album.sql ก่อน)
-- หน้าเว็บเรียก play_tick ทุก 10 วินาทีตอนมีคนเล่น เซิร์ฟเวอร์บวกเวลาตั้งแต่ครั้งก่อน หลายคนเล่นพร้อมกันจึงไม่นับซ้ำ
do $$ begin
  if not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'rooms' and column_name = 'played') then
    alter table public.rooms add column played real not null default 0;
    alter table public.rooms add column played_at timestamptz;
    update public.rooms set played = extract(epoch from done_at - created_at), played_at = done_at where done_at is not null; -- รูปที่ต่อเสร็จก่อนหน้านี้ ใช้เวลาแบบเดิม
  end if;
end $$;

create or replace function public.play_tick(p_code text)
returns real language plpgsql security definer set search_path to '' as $$
declare r record; v_to timestamptz; v_gap real;
begin
  select played, played_at, done_at into r from public.rooms where code = p_code and pass_hash is null for update;
  if not found then return null; end if;
  v_to := coalesce(r.done_at, now());
  if r.done_at is not null and r.played_at >= r.done_at then return r.played; end if;
  v_gap := extract(epoch from v_to - r.played_at);
  if v_gap is null or v_gap < 0 or v_gap > 25 then v_gap := 0; end if; -- ห่างเกิน 25 วิ = ไม่มีใครเล่นช่วงนั้น
  if v_gap > 0 and v_gap < 1 and r.done_at is null then return r.played; end if;
  update public.rooms set played = played + v_gap, played_at = v_to where code = p_code;
  return r.played + v_gap;
end $$;
revoke all on function public.play_tick(text) from public;
grant execute on function public.play_tick(text) to anon, authenticated;

create or replace function public.open_room(p_code text, p_pass text)
returns jsonb language plpgsql stable security definer set search_path to 'public', 'extensions' as $function$
declare r rooms;
begin
  select * into r from rooms where code = p_code;
  if not found then return jsonb_build_object('status', 'not_found'); end if;
  if r.pass_hash is not null then
    if p_pass is null or p_pass = '' then return jsonb_build_object('status', 'need_password'); end if;
    if r.pass_hash <> crypt(p_pass, r.pass_hash) then return jsonb_build_object('status', 'wrong_password'); end if;
  end if;
  return jsonb_build_object('status', 'ok',
    'room', jsonb_build_object('code', r.code, 'image', r.image, 'cols', r.cols, 'rows', r.rows, 'edges', r.edges,
      'rotate', r.rotate, 'name', r.name, 'host', r.host, 'locked', r.pass_hash is not null,
      'created_at', r.created_at, 'done_at', r.done_at, 'saved_at', r.saved_at, 'saved_by', r.saved_by, 'played', r.played),
    'pieces', (select coalesce(jsonb_agg(jsonb_build_object('id', id, 'state', state, 'fx', fx, 'fy', fy, 'rot', rot)), '[]'::jsonb)
               from pieces where room = r.code));
end $function$;
