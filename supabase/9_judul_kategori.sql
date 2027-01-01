-- Rumah Kite: judul kelompok untuk kategori anggaran (aman dijalankan ulang).
alter table public.kategori add column if not exists judul text not null default '';
