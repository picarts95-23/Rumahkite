-- Rumah Kita: menu Ramadhan, arsip Resep, dan warna jadwal.
-- Jalankan di SQL Editor Supabase (aman dijalankan ulang). Tidak mengubah data keuangan.
alter table public.agenda add column if not exists warna text not null default '';
alter table public.pengaturan add column if not exists ramadhan_mulai date not null default '2027-02-08';

create table if not exists public.resep(id bigint generated always as identity primary key, nama text not null,
  kategori text not null default '', porsi text not null default '', waktu text not null default '',
  bahan text not null default '', langkah text not null default '', catatan text not null default '', favorit boolean not null default false);
create table if not exists public.amalan(id bigint generated always as identity primary key,
  peran text not null check(peran in('suami','istri','anak')), nama text not null, urut int not null default 0);
create table if not exists public.amalan_cek(id bigint generated always as identity primary key,
  amalan_id bigint not null references public.amalan(id) on delete cascade, tanggal date not null, unique(amalan_id,tanggal));
create table if not exists public.quran(id bigint generated always as identity primary key,
  peran text not null, tanggal date not null, juz numeric not null default 0 check(juz between 0 and 30), unique(peran,tanggal));
create table if not exists public.doa(id bigint generated always as identity primary key,
  peran text not null, tahun int not null, isi text not null default '', unique(peran,tahun));

do $$ declare t text; begin
  foreach t in array array['resep','amalan','amalan_cek','quran','doa'] loop
    execute format('alter table public.%I enable row level security',t);
    execute format('revoke all on public.%I from anon,authenticated',t);
    execute format('grant select,insert,update,delete on public.%I to authenticated',t);
    execute format('drop policy if exists p on public.%I',t);
  end loop;
end $$;
drop policy if exists baca on public.resep;
-- Resep: dibaca seluruh keluarga, diubah suami/istri.
create policy baca on public.resep for select to authenticated using (privat.peran() is not null);
create policy p on public.resep for all to authenticated using (privat.dewasa()) with check (privat.dewasa());
-- Catatan ibadah: hanya pemiliknya sendiri.
create policy p on public.amalan for all to authenticated using (peran=privat.peran()) with check (peran=privat.peran());
create policy p on public.quran for all to authenticated using (peran=privat.peran()) with check (peran=privat.peran());
create policy p on public.doa for all to authenticated using (peran=privat.peran()) with check (peran=privat.peran());
create policy p on public.amalan_cek for all to authenticated
  using (exists(select 1 from public.amalan a where a.id=amalan_id)) with check (exists(select 1 from public.amalan a where a.id=amalan_id));

insert into public.amalan(peran,nama,urut)
select p.peran, a.nama, a.urut from (values('suami'),('istri')) p(peran),
  unnest(array['Puasa','Shalat 5 waktu','Shalat Dhuha','Shalat Rawatib','Shalat Tarawih','Shalat Tahajjud','Shalat Witir',
    'Tilawah Al-Qur''an','Hadir Kajian','Dzikir Pagi','Dzikir Petang','Dzikir dan Berdoa','Sedekah','Bersyukur','Olahraga'])
  with ordinality a(nama,urut)
where not exists(select 1 from public.amalan x where x.peran=p.peran);

select 'SELESAI: Ramadhan, Resep, dan warna jadwal sudah aktif' as hasil;
