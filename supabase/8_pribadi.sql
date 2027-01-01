-- Rumah Kita: jurnal perasaan, riwayat kesehatan pribadi, program pribadi, dan foto profil.
-- Jalankan di SQL Editor Supabase (aman dijalankan ulang). Tidak mengubah data keuangan.
create table if not exists public.jurnal(id bigint generated always as identity primary key, peran text not null check(peran in('suami','istri')),
  tanggal date not null, perasaan text not null, catatan text not null default '' check(length(catatan)<=5000), syukur text not null default '' check(length(syukur)<=1000), unique(peran,tanggal));
create table if not exists public.kesehatan_pribadi(id bigint generated always as identity primary key, peran text not null unique check(peran in('suami','istri')),
  riwayat text[] not null default '{}', haid_mulai date, panjang_siklus int not null default 28 check(panjang_siklus between 21 and 45));
create table if not exists public.program_pribadi(id bigint generated always as identity primary key, peran text not null unique check(peran in('suami','istri')), data jsonb not null);
create table if not exists public.rupa(id bigint generated always as identity primary key, peran text not null unique check(peran in('suami','istri')),
  foto text not null default '' check(length(foto)<=200000 and (foto='' or foto like 'data:image/%')));

do $$ declare t text; begin
  foreach t in array array['jurnal','kesehatan_pribadi','program_pribadi','rupa'] loop
    execute format('alter table public.%I enable row level security',t);
    execute format('revoke all on public.%I from anon,authenticated',t);
    execute format('grant select,insert,update,delete on public.%I to authenticated',t);
    execute format('drop policy if exists p on public.%I',t);
    execute format('drop policy if exists baca on public.%I',t);
    execute format('create policy p on public.%I for all to authenticated using (peran=privat.peran() and privat.dewasa()) with check (peran=privat.peran() and privat.dewasa())',t);
  end loop;
  -- Program dan foto boleh dilihat pasangan. Jurnal dan riwayat hanya pemiliknya.
  foreach t in array array['program_pribadi','rupa'] loop
    execute format('create policy baca on public.%I for select to authenticated using (privat.dewasa())',t);
  end loop;
end $$;
