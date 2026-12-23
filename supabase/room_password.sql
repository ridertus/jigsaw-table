-- รหัสเข้าห้อง: ฐานข้อมูลเป็นคนตรวจ ไม่ใช่หน้าเว็บ
-- แต่ละเครื่องใส่รหัสครั้งเดียว ได้ "กุญแจ" (สุ่ม 192 บิต) เก็บในเครื่อง แล้วส่งมากับทุกคำขอใน header x-room-key
-- ด่านตรวจ room_gate() ทำงานก่อนทุกคำขอ REST/RPC (pgrst.db_pre_request) จึงคุมทุกเกมโดยไม่ต้องแก้ทีละฟังก์ชัน
-- ช่องเรียลไทม์ใช้ชื่อช่องแบบสุ่มที่บอกเฉพาะคนที่มีกุญแจ เปลี่ยนรหัส = กุญแจและชื่อช่องเก่าใช้ไม่ได้ทันที
-- รันไฟล์นี้แล้วยังไม่ล็อก จนกว่าเจ้าของบ้านจะตั้งรหัสในหน้าตั้งค่า (รันซ้ำได้)

create table if not exists public.room_lock (
  id boolean primary key default true check (id),
  pass_hash text,
  topic text not null default 'lobby:main'
);
insert into public.room_lock (id) values (true) on conflict do nothing;
create table if not exists public.room_keys (hash bytea primary key, created_at timestamptz not null default now());
create table if not exists public.room_tries (ip text not null, at timestamptz not null default now());
create index if not exists room_tries_at_idx on public.room_tries (at);
alter table public.room_lock enable row level security;
alter table public.room_keys enable row level security;
alter table public.room_tries enable row level security;
revoke all on public.room_lock, public.room_keys, public.room_tries from anon, authenticated;

-- เครื่องที่ส่งคำขอนี้มีกุญแจที่ใช้ได้ไหม (ห้องไม่มีรหัส = ผ่านทุกคน)
create or replace function public.room_key_ok()
returns boolean language sql stable security definer set search_path to '' as $$
  select exists (select 1 from public.room_lock where pass_hash is null)
      or exists (select 1 from public.room_keys k
                 where k.hash = extensions.digest(coalesce(nullif(current_setting('request.headers', true), '')::json ->> 'x-room-key', ''), 'sha256'));
$$;

-- ด่านก่อนทุกคำขอ: ยกเว้นแค่สองฟังก์ชันที่ต้องเรียกก่อนมีกุญแจ
create or replace function public.room_gate()
returns void language plpgsql stable security definer set search_path to '' as $$
begin
  if coalesce(current_setting('request.path', true), '') ~ '/rpc/(room_status|room_enter)$' then return; end if;
  if nullif(current_setting('request.jwt.claims', true), '')::json ->> 'role' = 'service_role' then return; end if;
  if not public.room_key_ok() then
    raise sqlstate 'PT401' using message = 'ห้องนี้มีรหัส';
  end if;
end $$;

-- กันสุ่มเดา: เครื่องละ 8 ครั้ง / รวมทุกเครื่อง 60 ครั้ง ต่อ 10 นาที
create or replace function public.room_ip()
returns text language sql stable set search_path to '' as $$
  select left(coalesce(h ->> 'cf-connecting-ip', trim(split_part(h ->> 'x-forwarded-for', ',', 1)), '?'), 60)
  from (select nullif(current_setting('request.headers', true), '')::json h) x;
$$;
create or replace function public.room_try_ok()
returns boolean language plpgsql security definer set search_path to '' as $$
declare v_ip text := public.room_ip(); mine int; total int;
begin
  perform pg_advisory_xact_lock(781204);
  delete from public.room_tries where at < now() - interval '10 minutes';
  select count(*) filter (where ip = v_ip), count(*) into mine, total from public.room_tries;
  if mine >= 8 or total >= 60 then return false; end if;
  insert into public.room_tries (ip) values (v_ip);
  return true;
end $$;

create or replace function public.room_new_key()
returns text language plpgsql security definer set search_path to '' as $$
declare k text := encode(extensions.gen_random_bytes(24), 'hex');
begin
  insert into public.room_keys (hash) values (extensions.digest(k, 'sha256'));
  return k;
end $$;

-- หน้าเว็บถามตอนเปิด: ห้องมีรหัสไหม เครื่องนี้เข้าได้หรือยัง (ชื่อช่องเรียลไทม์บอกเฉพาะเครื่องที่เข้าได้)
create or replace function public.room_status()
returns jsonb language sql stable security definer set search_path to '' as $$
  select jsonb_build_object('locked', l.pass_hash is not null, 'ok', public.room_key_ok(),
    'topic', case when public.room_key_ok() then l.topic end) from public.room_lock l;
$$;

create or replace function public.room_enter(p_pass text)
returns jsonb language plpgsql security definer set search_path to '' as $$
declare l public.room_lock;
begin
  select * into l from public.room_lock;
  if l.pass_hash is null then return jsonb_build_object('ok', true, 'topic', l.topic); end if;
  if not public.room_try_ok() then return jsonb_build_object('ok', false, 'wait', true); end if;
  if p_pass is null or length(p_pass) > 40 or l.pass_hash <> extensions.crypt(p_pass, l.pass_hash) then return jsonb_build_object('ok', false); end if;
  delete from public.room_tries where ip = public.room_ip();
  return jsonb_build_object('ok', true, 'key', public.room_new_key(), 'topic', l.topic);
end $$;

-- ตั้ง/เปลี่ยน/ยกเลิกรหัส: ต้องเป็นเจ้าของบ้าน (PIN) ทุกเครื่องอื่นต้องใส่รหัสใหม่
create or replace function public.room_set_password(p_pin text, p_pass text)
returns jsonb language plpgsql security definer set search_path to '' as $$
declare v_topic text;
begin
  if not public.room_try_ok() then return jsonb_build_object('ok', false, 'wait', true); end if;
  if not coalesce(public.owner_ok(p_pin), false) then return jsonb_build_object('ok', false, 'why', 'pin'); end if;
  if coalesce(p_pass, '') <> '' and length(p_pass) not between 6 and 40 then return jsonb_build_object('ok', false, 'why', 'length'); end if;
  delete from public.room_keys where true;
  delete from public.room_tries where true;
  if coalesce(p_pass, '') = '' then
    update public.room_lock set pass_hash = null, topic = 'lobby:main' where id;
    return jsonb_build_object('ok', true, 'locked', false, 'topic', 'lobby:main');
  end if;
  v_topic := 'lobby:' || encode(extensions.gen_random_bytes(18), 'hex');
  update public.room_lock set pass_hash = extensions.crypt(p_pass, extensions.gen_salt('bf', 10)), topic = v_topic where id;
  return jsonb_build_object('ok', true, 'locked', true, 'key', public.room_new_key(), 'topic', v_topic);
end $$;

revoke all on function public.room_key_ok(), public.room_gate(), public.room_ip(), public.room_try_ok(), public.room_new_key(),
  public.room_status(), public.room_enter(text), public.room_set_password(text, text) from public, anon, authenticated;
grant execute on function public.room_key_ok(), public.room_gate(), public.room_status(), public.room_enter(text), public.room_set_password(text, text) to anon, authenticated;
grant execute on function public.room_gate() to service_role;

-- ตารางที่หน้าเว็บอ่านตรง ๆ: ผูกกับกุญแจด้วย เพราะเรียลไทม์แบบ postgres_changes ไม่ผ่านด่าน room_gate
drop policy if exists "anyone can read board" on public.board_items;
drop policy if exists "anyone can read pieces" on public.pieces;
drop policy if exists "anyone can read messages" on public.messages;
drop policy if exists "room key can read board" on public.board_items;
drop policy if exists "room key can read pieces" on public.pieces;
drop policy if exists "room key can read messages" on public.messages;
create policy "room key can read board" on public.board_items for select using ((select public.room_key_ok()));
create policy "room key can read pieces" on public.pieces for select using ((select public.room_key_ok()));
create policy "room key can read messages" on public.messages for select using ((select public.room_key_ok()));
do $$ begin
  if exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'pieces') then
    alter publication supabase_realtime drop table public.pieces; -- หน้าเว็บใช้ broadcast ล้วน ไม่ได้ฟังตารางนี้
  end if;
end $$;

alter role authenticator set pgrst.db_pre_request = 'public.room_gate';
notify pgrst, 'reload config';
notify pgrst, 'reload schema';
