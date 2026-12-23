-- ลืมรหัสห้อง / เข้าไม่ได้ทั้งบ้าน: รันใน SQL Editor ของ Supabase เพื่อปลดล็อก แล้วตั้งรหัสใหม่ในหน้าตั้งค่า
delete from public.room_keys where true;
delete from public.room_tries where true;
update public.room_lock set pass_hash = null, topic = 'lobby:main' where id;

-- ถ้าลืม PIN เจ้าของบ้านด้วย ให้รันบรรทัดนี้เพิ่ม แล้วตั้ง PIN ใหม่ในหน้าตั้งค่าทันที (ใครตั้งก่อนได้เป็นเจ้าของ)
-- update public.lobby set owner_hash = null where id = 'main';

-- ถอดด่านตรวจออกทั้งหมด (กลับไปเป็นแบบก่อนมีรหัส)
-- alter role authenticator reset pgrst.db_pre_request; notify pgrst, 'reload config';
