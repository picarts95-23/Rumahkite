-- Rumah Kita: skema + keamanan. Jalankan sekali di SQL Editor Supabase.
create table pengaturan(id int primary key default 1 check(id=1), tanggal_mulai int not null default 28 check(tanggal_mulai between 1 and 28),
  pct_kebutuhan int not null default 60, pct_keinginan int not null default 30, pct_masa_depan int not null default 10);
create table akses(email text primary key, nama text not null, peran text not null check(peran in('suami','istri','anak')));
create table anggota(nomor text primary key, nama text not null, peran text not null check(peran in('suami','istri','anak')));
create table grup(id text primary key, nama text);
create table buku(id text primary key, nama text not null, saldo_awal bigint not null default 0, pemilik text check(pemilik in('suami','istri')), privat boolean not null default false);
create table kategori(id bigint generated always as identity primary key, buku text not null references buku(id), nama text not null,
  kelompok text not null check(kelompok in('Pendapatan','Kebutuhan','Keinginan','Masa Depan')), anggaran bigint not null default 0, alias text not null default '', unique(buku,nama));
create table transaksi(id bigint generated always as identity primary key, tanggal date not null, buku text not null references buku(id),
  jumlah bigint not null check(jumlah>0), kelompok text not null check(kelompok in('Pendapatan','Kebutuhan','Keinginan','Masa Depan')),
  kategori text not null, catatan text not null default '', oleh text not null default '', nomor text, sumber text not null default 'web',
  kunci_unik text unique, dibuat timestamptz not null default now());
create index on transaksi(buku,tanggal);
create table rutin(id bigint generated always as identity primary key, buku text not null references buku(id), nama text not null,
  kategori text not null, kelompok text not null, jumlah bigint not null check(jumlah>0), tgl int not null check(tgl between 1 and 28),
  otomatis boolean not null default false, terakhir text);
create table agenda(id bigint generated always as identity primary key, judul text not null,
  frekuensi text not null check(frekuensi in('harian','pekanan','bulanan','tahunan')), hari int[] not null default '{}',
  tanggal int, bulan int, mulai text not null default '', selesai text not null default '',
  untuk text not null check(untuk in('suami','istri','anak','semua')));
create table ceklis(agenda_id bigint references agenda(id) on delete cascade, tanggal date, primary key(agenda_id,tanggal));
create table proyek(id bigint generated always as identity primary key, nama text not null, dana bigint not null default 0, catatan text not null default '');
create table barang(id bigint generated always as identity primary key, proyek_id bigint not null references proyek(id) on delete cascade,
  grup text not null default '', nama text not null, ukuran text not null default '', harga bigint not null default 0, qty numeric not null default 1, dibeli boolean not null default false);
create table log_webhook(id bigint generated always as identity primary key, waktu timestamptz default now(), pengirim text, anggota text, diterima boolean);

-- ===== Keamanan: hanya email di tabel akses; anak hanya melihat jadwalnya; buku privat hanya pemiliknya.
create schema if not exists privat;
create function privat.peran() returns text language sql stable security definer set search_path='' as
$$ select peran from public.akses where lower(email)=lower(auth.jwt()->>'email') $$;
create function privat.dewasa() returns boolean language sql stable security definer set search_path='' as
$$ select coalesce(privat.peran() in('suami','istri'),false) $$;
create function privat.buku_boleh(b text) returns boolean language sql stable security definer set search_path='' as
$$ select privat.dewasa() and exists(select 1 from public.buku x where x.id=b and (not x.privat or x.pemilik=privat.peran())) $$;
grant usage on schema privat to authenticated;
grant execute on all functions in schema privat to authenticated;

do $$ declare t text; begin
  foreach t in array array['pengaturan','akses','anggota','grup','buku','kategori','transaksi','rutin','agenda','ceklis','proyek','barang','log_webhook'] loop
    execute format('alter table %I enable row level security',t);
    execute format('revoke all on %I from anon,authenticated',t);
  end loop;
  foreach t in array array['pengaturan','buku','kategori','transaksi','rutin','agenda','ceklis','proyek','barang'] loop
    execute format('grant select,insert,update,delete on %I to authenticated',t);
  end loop;
  foreach t in array array['kategori','transaksi','rutin'] loop
    execute format('create policy p on %I for all to authenticated using (privat.buku_boleh(buku)) with check (privat.buku_boleh(buku))',t);
  end loop;
  foreach t in array array['proyek','barang'] loop
    execute format('create policy p on %I for all to authenticated using (privat.dewasa()) with check (privat.dewasa())',t);
  end loop;
end $$;
grant select on akses to authenticated;
create policy diri on akses for select to authenticated using (lower(email)=lower(auth.jwt()->>'email'));
create policy baca on pengaturan for select to authenticated using (privat.peran() is not null);
create policy ubah on pengaturan for update to authenticated using (privat.dewasa()) with check (privat.dewasa());
create policy p on buku for all to authenticated using (privat.dewasa() and (not privat or pemilik=privat.peran()))
  with check (privat.dewasa() and (not privat or pemilik=privat.peran()));
create policy baca on agenda for select to authenticated using (privat.dewasa() or (privat.peran()='anak' and untuk in('anak','semua')));
create policy tulis on agenda for all to authenticated using (privat.dewasa()) with check (privat.dewasa());
create policy p on ceklis for all to authenticated using (exists(select 1 from agenda a where a.id=agenda_id)) with check (exists(select 1 from agenda a where a.id=agenda_id));

-- Hanya pemilik yang boleh mengubah status privat bukunya.
create function privat.jaga_buku() returns trigger language plpgsql set search_path='' as $$ begin
  if auth.jwt()->>'email' is not null and (new.pemilik is distinct from old.pemilik or (new.privat<>old.privat and old.pemilik is distinct from privat.peran()))
  then raise exception 'Hanya pemilik buku yang boleh mengubah ini'; end if; return new; end $$;
create trigger jaga before update on buku for each row execute function privat.jaga_buku();

create function ringkasan(p_buku text,p_dari date,p_sampai date) returns json language sql stable set search_path='' as $$
select json_build_object(
 'masuk',coalesce(sum(jumlah) filter(where kelompok='Pendapatan' and tanggal>=p_dari),0),
 'keluar',coalesce(sum(jumlah) filter(where kelompok<>'Pendapatan' and tanggal>=p_dari),0),
 'saldo',(select saldo_awal from public.buku where id=p_buku)+coalesce(sum(case when kelompok='Pendapatan' then jumlah else -jumlah end),0))
from public.transaksi where buku=p_buku and tanggal<=p_sampai $$;

-- Catat tagihan rutin "otomatis" yang sudah jatuh tempo, sekali per periode.
create function proses_rutin() returns int language plpgsql set search_path='' as $$
declare m int; hari date:=(now() at time zone 'Asia/Pontianak')::date; akhir date; p text; r record; jt date; n int:=0;
begin
  select tanggal_mulai into m from public.pengaturan where id=1;
  akhir:=date_trunc('month',hari)::date; if m>1 and extract(day from hari)>=m then akhir:=(akhir+interval '1 month')::date; end if;
  p:=to_char(akhir,'YYYY-MM');
  for r in select * from public.rutin where otomatis and terakhir is distinct from p for update loop
    jt:=(case when m>1 and r.tgl>=m then (akhir-interval '1 month')::date else akhir end)+(r.tgl-1);
    if jt<=hari then
      insert into public.transaksi(tanggal,buku,jumlah,kelompok,kategori,catatan,oleh,sumber,kunci_unik)
      values(jt,r.buku,r.jumlah,r.kelompok,r.kategori,r.nama,'Otomatis','rutin','rutin|'||r.id||'|'||p) on conflict(kunci_unik) do nothing;
      update public.rutin set terakhir=p where id=r.id; n:=n+1;
    end if;
  end loop; return n;
end $$;
revoke execute on function proses_rutin(), ringkasan(text,date,date) from public, anon;
grant execute on function proses_rutin(), ringkasan(text,date,date) to authenticated;
do $$ begin if exists(select 1 from pg_roles where rolname='service_role') then
  grant execute on function proses_rutin(), ringkasan(text,date,date) to service_role; end if; end $$;
