-- ลบรูปเก่าทั้งหมดที่ไม่ได้บันทึกลงอัลบั้มและไม่ได้อยู่บนโต๊ะตอนนี้ *** กู้คืนไม่ได้ ***
-- ต้องรัน album.sql ก่อน และให้เจ้าของยืนยันก่อนรันทุกครั้ง (ห้องมีรหัสของ multi.html ไม่ถูกลบ)
delete from public.rooms r
where r.saved_at is null and r.pass_hash is null
  and r.code is distinct from (select puzzle from public.lobby where id = 'main');
