-- อัลบั้มรูปที่ต่อ: เก็บเฉพาะรูปที่มีคนกด "บันทึกลงอัลบั้ม"
-- รูปที่ไม่ได้บันทึก จะถูกลบออกจากฐานข้อมูลทันทีที่มีรูปใหม่มาวางแทนบนโต๊ะ
-- รันซ้ำได้ ไฟล์นี้ไม่ลบรูปเก่าที่ค้างอยู่ก่อนหน้า (ดู album_cleanup_old.sql)

alter table public.rooms add column if not exists saved_at timestamptz;
alter table public.rooms add column if not exists saved_by text;
create index if not exists rooms_saved_idx on public.rooms (saved_at desc) where saved_at is not null;

-- เหมือนเดิม เพิ่มแค่ saved_at / saved_by ในผลลัพธ์ (หน้าเว็บใช้ดูว่าฐานข้อมูลมีระบบอัลบั้มแล้วหรือยัง)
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
      'created_at', r.created_at, 'done_at', r.done_at, 'saved_at', r.saved_at, 'saved_by', r.saved_by),
    'pieces', (select coalesce(jsonb_agg(jsonb_build_object('id', id, 'state', state, 'fx', fx, 'fy', fy, 'rot', rot)), '[]'::jsonb)
               from pieces where room = r.code));
end $function$;

-- วางรูปบนโต๊ะ: รูปเดิมที่ไม่ได้บันทึกถูกลบ (ชิ้นส่วนใน pieces ลบตามด้วย on delete cascade)
create or replace function public.set_puzzle(p_code text)
returns boolean language plpgsql security definer set search_path to 'public' as $function$
declare v_old text;
begin
  if not exists (select 1 from rooms where code = p_code and pass_hash is null) then return false; end if;
  select puzzle into v_old from lobby where id = 'main' for update;
  update lobby set puzzle = p_code, updated_at = now() where id = 'main';
  if v_old is distinct from p_code then
    delete from rooms where code = v_old and saved_at is null and pass_hash is null;
  end if;
  return true;
end $function$;

-- บันทึกได้เฉพาะรูปที่อยู่บนโต๊ะตอนนี้
create or replace function public.album_save(p_code text, p_name text)
returns boolean language plpgsql security definer set search_path to 'public' as $function$
declare n int;
begin
  perform 1 from lobby where id = 'main' and puzzle = p_code for update;
  if not found then return false; end if;
  update rooms set saved_at = coalesce(saved_at, now()), saved_by = coalesce(saved_by, left(trim(coalesce(p_name, '')), 20))
   where code = p_code and pass_hash is null;
  get diagnostics n = row_count;
  return n = 1;
end $function$;

-- เอาออกจากอัลบั้ม = ลบรูปถาวร ยกเว้นรูปที่ยังอยู่บนโต๊ะ (กลับเป็น "ไม่ได้บันทึก" แล้วจะถูกลบตอนเปลี่ยนรูป)
create or replace function public.album_remove(p_code text)
returns boolean language plpgsql security definer set search_path to 'public' as $function$
declare n int;
begin
  if exists (select 1 from lobby where id = 'main' and puzzle = p_code for update) then
    update rooms set saved_at = null, saved_by = null where code = p_code and saved_at is not null;
  else
    delete from rooms where code = p_code and saved_at is not null;
  end if;
  get diagnostics n = row_count;
  return n = 1;
end $function$;

create or replace function public.album_list()
returns table(code text, thumb text, host text, saved_by text, saved_at timestamptz, done_at timestamptz, total integer, placed integer, rotate boolean)
language sql stable security definer set search_path to 'public' as $function$
  select r.code, r.thumb, r.host, r.saved_by, r.saved_at, r.done_at, r.cols * r.rows,
         (select count(*)::int from pieces p where p.room = r.code and p.state = 'placed'), r.rotate
  from rooms r where r.saved_at is not null and r.pass_hash is null
  order by r.saved_at desc limit 300;
$function$;

revoke all on function public.album_save(text, text), public.album_remove(text), public.album_list() from public;
grant execute on function public.album_save(text, text), public.album_remove(text), public.album_list() to anon, authenticated;
