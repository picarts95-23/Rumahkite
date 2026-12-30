-- Rumah Kita: tambahan untuk menu Pengaturan dan masuk dengan nomor HP.
-- Jalankan di SQL Editor Supabase (aman dijalankan ulang). Tidak mengubah data keuangan.
create schema if not exists privat;
create table if not exists privat.coba_masuk(nomor text not null, waktu timestamptz not null default now());

-- Masuk dengan nomor HP: email hanya diberikan jika nomor DAN kata sandi benar.
-- Maksimal 5 kali salah per nomor dalam 15 menit.
create or replace function public.email_dari_hp(hp text, sandi text) returns text
language plpgsql security definer set search_path='' as $$
declare hasil text;
begin
  if hp is null or hp !~ '^62[0-9]{8,13}$' or sandi is null then return null; end if;
  perform pg_advisory_xact_lock(hashtext(hp));
  delete from privat.coba_masuk where waktu < now() - interval '1 day';
  if (select count(*) from privat.coba_masuk c where c.nomor=hp and c.waktu > now() - interval '15 minutes') >= 5 then
    raise exception 'Terlalu banyak percobaan. Tunggu 15 menit atau masuk dengan email.';
  end if;
  select u.email into hasil from public.anggota a
    join public.akses k on k.peran=a.peran
    join auth.users u on lower(u.email)=lower(k.email)
    where a.nomor=hp and u.encrypted_password = extensions.crypt(sandi, u.encrypted_password) limit 1;
  if hasil is null then insert into privat.coba_masuk(nomor) values(hp); end if;
  return hasil;
end $$;

-- Profil sendiri: nama, peran, nomor WhatsApp.
create or replace function public.profil_saya() returns json
language sql stable security definer set search_path='' as $$
  select json_build_object('nama',k.nama,'peran',k.peran,'nomor',
    (select a.nomor from public.anggota a where a.peran=k.peran and (k.peran<>'anak' or a.nama=k.nama) limit 1))
  from public.akses k where lower(k.email)=lower(auth.jwt()->>'email')
$$;

-- Suami/istri boleh mengubah nama dan nomor WhatsApp miliknya sendiri.
create or replace function public.ubah_profil(p_nama text, p_hp text) returns void
language plpgsql security definer set search_path='' as $$
declare p text; n text := btrim(coalesce(p_nama,''));
begin
  select peran into p from public.akses where lower(email)=lower(auth.jwt()->>'email');
  if p is null or p not in('suami','istri') then raise exception 'Tidak diizinkan'; end if;
  if n='' or length(n)>40 then raise exception 'Nama harus 1-40 huruf'; end if;
  if coalesce(p_hp,'')<>'' then
    if p_hp !~ '^62[0-9]{8,13}$' then raise exception 'Nomor HP tidak sesuai'; end if;
    if exists(select 1 from public.anggota a where a.nomor=p_hp and a.peran<>p) then raise exception 'Nomor itu dipakai anggota lain'; end if;
    delete from public.anggota where peran=p;
    insert into public.anggota(nomor,nama,peran) values(p_hp,n,p);
  else
    update public.anggota set nama=n where peran=p;
  end if;
  update public.akses set nama=n where lower(email)=lower(auth.jwt()->>'email');
end $$;

revoke all on privat.coba_masuk from anon, authenticated;
revoke execute on function public.email_dari_hp(text,text), public.profil_saya(), public.ubah_profil(text,text) from public, anon, authenticated;
grant execute on function public.email_dari_hp(text,text) to anon, authenticated;
grant execute on function public.profil_saya(), public.ubah_profil(text,text) to authenticated;

select 'SELESAI: pengaturan dan masuk dengan nomor HP sudah aktif' as hasil;
