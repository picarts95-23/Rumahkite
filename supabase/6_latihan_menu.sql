-- Rumah Kita: pengaturan latihan dan menu sebulan.
-- Jalankan di SQL Editor Supabase (aman dijalankan ulang). Tidak mengubah data yang sudah ada.
alter table public.sehat_profil add column if not exists hari_latih text not null default 'B,K,,C,K,A,';
alter table public.sehat_profil add column if not exists jam_latih text not null default '';
alter table public.sehat_profil add column if not exists ingat_latih boolean not null default false;
alter table public.sehat_profil add column if not exists tempat text not null default 'rumah';
alter table public.sehat_profil add column if not exists menu_mulai date;
alter table public.sehat_profil add column if not exists latih_diingatkan date;
select 'SELESAI: pengaturan latihan dan menu sudah aktif' as hasil;
