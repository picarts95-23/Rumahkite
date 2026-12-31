-- Rumah Kita: Kalender keluarga, program sehat (olahraga, gizi, vitamin), dan pengingat ke grup.
-- Jalankan di SQL Editor Supabase (aman dijalankan ulang). Tidak mengubah data keuangan.
create table if not exists public.acara(id bigint generated always as identity primary key, judul text not null, tanggal date not null,
  sampai date, jam text not null default '', jenis text not null default 'Rencana', untuk text not null default 'semua' check(untuk in('suami','istri','anak','semua')),
  catatan text not null default '', ingatkan boolean not null default true, diingatkan date);
create table if not exists public.sehat_profil(id bigint generated always as identity primary key, peran text not null unique check(peran in('suami','istri')),
  tinggi numeric, berat numeric, usia int, aktivitas numeric not null default 1.375, hamil boolean not null default false, target_kal int);
create table if not exists public.berat_log(id bigint generated always as identity primary key, peran text not null, tanggal date not null, berat numeric not null check(berat between 25 and 250), unique(peran,tanggal));
create table if not exists public.makanan(id bigint generated always as identity primary key, nama text not null unique, porsi text not null default '1 porsi',
  gram numeric not null default 0, kalori int not null, protein numeric not null default 0, alias text not null default '');
create table if not exists public.makan_log(id bigint generated always as identity primary key, peran text not null, tanggal date not null,
  nama text not null, jumlah numeric not null default 1, kalori int not null, protein numeric not null default 0);
create table if not exists public.latihan_log(id bigint generated always as identity primary key, peran text not null, tanggal date not null, sesi text not null, unique(peran,tanggal,sesi));
create table if not exists public.vitamin(id bigint generated always as identity primary key, peran text not null check(peran in('suami','istri')),
  nama text not null, jam text not null check(jam ~ '^[0-2][0-9]:[0-5][0-9]$'), aktif boolean not null default true, terakhir date);

do $$ declare t text; begin
  foreach t in array array['acara','sehat_profil','berat_log','makanan','makan_log','latihan_log','vitamin'] loop
    execute format('alter table public.%I enable row level security',t);
    execute format('revoke all on public.%I from anon,authenticated',t);
    execute format('grant select,insert,update,delete on public.%I to authenticated',t);
    execute format('drop policy if exists p on public.%I',t);
    execute format('drop policy if exists baca on public.%I',t);
  end loop;
  -- Suami dan istri saling melihat; masing-masing hanya mengubah miliknya.
  foreach t in array array['sehat_profil','berat_log','makan_log','latihan_log','vitamin'] loop
    execute format('create policy baca on public.%I for select to authenticated using (privat.dewasa())',t);
    execute format('create policy p on public.%I for all to authenticated using (peran=privat.peran() and privat.dewasa()) with check (peran=privat.peran() and privat.dewasa())',t);
  end loop;
end $$;
create policy baca on public.acara for select to authenticated using (privat.dewasa() or (privat.peran()='anak' and untuk in('anak','semua')));
create policy p on public.acara for all to authenticated using (privat.dewasa()) with check (privat.dewasa());
create policy p on public.makanan for all to authenticated using (privat.dewasa()) with check (privat.dewasa());
grant select,insert,update,delete on public.acara,public.sehat_profil,public.berat_log,public.makanan,public.makan_log,public.latihan_log,public.vitamin to service_role;

-- Daftar makanan awal (angka perkiraan per porsi, bisa diubah di web).
insert into public.makanan(nama,porsi,gram,kalori,protein,alias) values
('Nasi putih','1 centong (100 g)',100,175,3,'nasi'),
('Nasi merah','1 centong (100 g)',100,150,3,''),
('Nasi goreng','1 piring',250,500,12,'nasgor'),
('Nasi uduk','1 porsi',200,380,7,''),
('Nasi kuning','1 porsi',200,360,7,''),
('Lontong','1 buah',150,180,3,'ketupat'),
('Bubur ayam','1 mangkuk',300,370,18,'bubur'),
('Mie goreng','1 piring',200,450,10,''),
('Mie instan','1 bungkus',85,380,8,'indomie'),
('Mie ayam','1 mangkuk',350,450,18,''),
('Roti tawar','1 lembar',30,80,3,'roti'),
('Oatmeal','4 sendok makan',40,150,5,'oat'),
('Kentang rebus','1 buah sedang',150,130,3,'kentang'),
('Ubi rebus','1 buah sedang',150,170,2,'ubi'),
('Singkong rebus','1 potong',100,150,1,'singkong'),
('Jagung rebus','1 buah',150,140,5,'jagung'),
('Ayam goreng','1 potong',80,230,20,''),
('Ayam bakar','1 potong',80,180,22,''),
('Ayam rebus','100 g dada',100,160,30,'dada ayam'),
('Daging sapi','1 potong (50 g)',50,125,13,'daging,rendang'),
('Ikan goreng','1 ekor sedang',75,180,17,'ikan'),
('Ikan bakar','1 ekor sedang',80,130,20,''),
('Udang','100 g',100,120,23,''),
('Telur rebus','1 butir',55,75,6,'telur'),
('Telur dadar','1 butir',60,130,7,''),
('Telur ceplok','1 butir',55,110,6,'telur mata sapi'),
('Tempe goreng','1 potong',30,90,5,'tempe'),
('Tahu goreng','1 potong',50,80,5,'tahu'),
('Tempe rebus','1 potong',30,55,5,'tempe kukus'),
('Tahu rebus','1 potong',50,40,4,'tahu kukus'),
('Sayur bening','1 mangkuk',200,50,2,'bayam'),
('Sayur sop','1 mangkuk',240,90,3,'sop'),
('Sayur asem','1 mangkuk',240,90,3,''),
('Sayur lodeh','1 mangkuk',240,200,4,'lodeh'),
('Tumis kangkung','1 porsi',100,100,3,'kangkung,tumis sayur'),
('Capcay','1 porsi',200,160,8,''),
('Gado-gado','1 porsi',300,420,15,'gado gado,pecel'),
('Lalapan','1 porsi',100,25,1,'timun,selada'),
('Sambal','1 sendok',20,45,1,''),
('Soto ayam','1 mangkuk',300,300,20,'soto'),
('Bakso','1 mangkuk',350,350,18,''),
('Sate ayam','10 tusuk',150,450,30,'sate'),
('Gorengan','1 buah',40,130,2,'bakwan,pisang goreng'),
('Kerupuk','1 genggam',20,100,1,'krupuk'),
('Pisang','1 buah',100,100,1,''),
('Apel','1 buah',150,80,0,''),
('Pepaya','1 potong',150,60,1,''),
('Semangka','1 potong',200,60,1,''),
('Alpukat','1/2 buah',100,160,2,''),
('Jeruk','1 buah',130,60,1,''),
('Kurma','3 butir',25,70,1,''),
('Kacang rebus','1 genggam',30,110,5,'kacang'),
('Susu','1 gelas (200 ml)',200,130,7,''),
('Yogurt','1 cup',125,90,5,'yoghurt'),
('Teh manis','1 gelas',200,80,0,'es teh manis,es teh'),
('Kopi susu','1 gelas',200,140,3,''),
('Kopi hitam','1 cangkir',200,5,0,'kopi'),
('Air putih','1 gelas',250,0,0,'air'),
('Es krim','1 cup',80,160,3,''),
('Coklat','1 batang kecil',25,135,2,'cokelat')
on conflict(nama) do nothing;

-- Pengingat ke grup WhatsApp: database memanggil fungsi server tiap 5 menit.
create extension if not exists pg_cron;
create extension if not exists pg_net;
create table if not exists privat.pengingat(token text not null);
insert into privat.pengingat select replace(gen_random_uuid()::text||gen_random_uuid()::text,'-','') where not exists(select 1 from privat.pengingat);
create or replace function public.cek_pengingat(t text) returns boolean language sql stable security definer set search_path='' as
$$ select exists(select 1 from privat.pengingat p where p.token=t) $$;
revoke all on privat.pengingat from anon,authenticated;
revoke execute on function public.cek_pengingat(text) from public,anon,authenticated;
grant execute on function public.cek_pengingat(text) to service_role;
select cron.schedule('rumahkita-pengingat','*/5 * * * *',$cron$
  select net.http_post(url:='https://ncgnajvluawxrzvryjpt.supabase.co/functions/v1/smart-handler',
    headers:=jsonb_build_object('Content-Type','application/json','x-pengingat',(select token from privat.pengingat limit 1)),
    body:='{}'::jsonb)
$cron$);

select 'SELESAI: kalender, program sehat, dan pengingat sudah aktif' as hasil;
