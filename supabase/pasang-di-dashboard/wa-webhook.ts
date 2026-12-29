// @ts-nocheck
// Versi satu file untuk ditempel di editor Supabase (menggantikan SELURUH isi index.ts).
import { createClient } from "npm:@supabase/supabase-js@2";

// Pembaca pesan WhatsApp -> transaksi. Dipakai oleh webhook DAN simulator di web.
function rupiah(n){return (n<0?'-':'')+'Rp'+Math.abs(Math.round(n)).toLocaleString('id-ID')}

const NUM=/(^|[\s:=(])([+-])?\s*(rp\.?\s*)?(\d{1,3}(?:[.,]\d{3})+|\d+(?:[.,]\d{1,2})?)\s*(ribu|rb|k|juta|jt)?(?=$|[\s,.)!])/gi;

function cariNominal(teks){
  const hasil=[];
  for(const m of teks.matchAll(NUM)){
    const [utuh,depan,tanda,rp,angka,suf]=m;
    let n=/^\d{1,3}([.,]\d{3})+$/.test(angka)?Number(angka.replace(/[.,]/g,'')):Number(angka.replace(',','.'));
    const s=(suf||'').toLowerCase();
    if(['ribu','rb','k'].includes(s))n*=1000; else if(['juta','jt'].includes(s))n*=1e6;
    n=Math.round(n);
    if(n<500||n>1e9)continue;
    hasil.push({n,tanda:tanda||'',kuat:!!(s||rp),mulai:m.index+depan.length,akhir:m.index+utuh.length});
  }
  hasil.sort((a,b)=>(b.kuat-a.kuat)||(b.n-a.n));
  return hasil[0]||null;
}

const bersih=s=>s.toLowerCase().replace(/[^a-z0-9+ ]+/g,' ').replace(/\s+/g,' ').trim();

// kategori: [{nama, kelompok, alias:"a,b,c", buku}]
function cariKategori(teks,kategori){
  const t=' '+bersih(teks)+' ';let terbaik=null,skor=0;
  for(const k of kategori){
    for(const a of [k.nama,...String(k.alias||'').split(',')]){
      const x=bersih(a);
      if(x&&t.includes(' '+x+' ')){
        const s=x.length+(x===bersih(k.nama)?100:0);
        if(s>skor){skor=s;terbaik=k}
      }
    }
  }
  return terbaik;
}

// Hasil: {jenis:'perintah',perintah,buku} | {jenis:'transaksi',daftar:[...]} | {jenis:'abaikan'}
function bacaPesan(pesan,kategori,bukuDefault='rumah',pribadi='istri'){
  const daftar=[];
  const awal=String(pesan||'').trim();
  const p=bersih(awal);
  const mp=p.match(/^(saldo|rekap|batal|bantuan|agenda|jadwal)(?: (rt|rumah|pribadi|pr))?$/);
  if(mp)return {jenis:'perintah',perintah:mp[1],buku:mp[2]?(['pribadi','pr'].includes(mp[2])?pribadi:'rumah'):bukuDefault};
  for(let baris of awal.split('\n')){
    baris=baris.trim();
    if(!baris||baris.includes('?')||/^[✅❌📊ℹ]/u.test(baris))continue;
    let buku=bukuDefault,tegas=false;
    const mb=baris.match(/^(rt|rumah|pribadi|pr)\b\s*:?\s*/i);
    if(mb){tegas=true;buku=/^(pribadi|pr)$/i.test(mb[1])?pribadi:'rumah';baris=baris.slice(mb[0].length)}
    const nom=cariNominal(baris);
    if(!nom)continue;
    const sisa=(baris.slice(0,nom.mulai)+' '+baris.slice(nom.akhir)).replace(/\s+/g,' ').trim();
    const perintahMasuk=/^(masuk|terima|pemasukan)\b/i.test(sisa)||nom.tanda==='+';
    const perintahKeluar=/^(keluar|bayar|beli|catat)\b/i.test(sisa);
    const teks=sisa.replace(/^(masuk|terima|pemasukan|keluar|catat)\b\s*/i,'');
    const milik=kategori.filter(k=>k.buku===buku);
    let kat=cariKategori(teks,perintahMasuk?milik.filter(k=>k.kelompok==='Pendapatan'):milik);
    // Kategori hanya ada di buku lain (mis. "gaji sima") -> pindah ke buku itu.
    if(!kat&&!tegas){const lain=cariKategori(teks,kategori.filter(k=>k.buku!==buku&&(!perintahMasuk||k.kelompok==='Pendapatan')));if(lain){kat=lain;buku=lain.buku}}
    // Obrolan biasa tidak dicatat: perlu kategori dikenal, kata perintah, atau pesan pendek bernominal jelas.
    const pendek=nom.kuat&&baris.split(/\s+/).length<=6;
    if(!kat&&!perintahMasuk&&!perintahKeluar&&!pendek)continue;
    const kelompok=kat?kat.kelompok:(perintahMasuk?'Pendapatan':'Keinginan');
    daftar.push({buku,jumlah:nom.n,kelompok,kategori:kat?kat.nama:'Lainnya',catatan:teks,dikenali:!!kat});
  }
  return daftar.length?{jenis:'transaksi',daftar}:{jenis:'abaikan'};
}

// Periode anggaran, mis. mulai tanggal 28: "2026-12" = 28 Nov s.d. 27 Des.
function periode(tgl,mulai){
  let [y,m,d]=tgl.split('-').map(Number);
  if(mulai>1&&d>=mulai){m++;if(m>12){m=1;y++}}
  return y+'-'+String(m).padStart(2,'0');
}
function rentang(p,mulai){
  const [y,m]=p.split('-').map(Number);
  const iso=d=>d.toISOString().slice(0,10);
  return mulai>1?[iso(new Date(Date.UTC(y,m-2,mulai))),iso(new Date(Date.UTC(y,m-1,mulai-1)))]
    :[iso(new Date(Date.UTC(y,m-1,1))),iso(new Date(Date.UTC(y,m,0)))];
}


const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
const KUNCI = Deno.env.get("WEBHOOK_KEY") ?? "";
const TOKEN = Deno.env.get("FONNTE_TOKEN") ?? "";
const angka = (s: string) => String(s ?? "").replace(/\D/g, "");
const hariIni = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Pontianak" }).format(new Date());

async function balas(target: string, message: string) {
  if (!TOKEN) { console.log("BALASAN GAGAL: FONNTE_TOKEN kosong"); return; }
  const r = await fetch("https://api.fonnte.com/send", {
    method: "POST", headers: { Authorization: TOKEN.trim() }, body: new URLSearchParams({ target, message }),
  });
  console.log("JAWABAN FONNTE:", r.status, await r.text());
}

async function agenda(peran: string) {
  const t = hariIni(), [, m, d] = t.split("-").map(Number);
  const hari = (new Date(t + "T00:00:00Z").getUTCDay() + 6) % 7 + 1;
  const { data } = await db.from("agenda").select("*").in("untuk", [peran, "semua"]).order("mulai");
  const ada = (data ?? []).filter((a: any) =>
    a.frekuensi === "harian" || a.frekuensi === "pekanan" ? a.hari.includes(hari)
      : a.frekuensi === "bulanan" ? a.tanggal === d : a.tanggal === d && a.bulan === m);
  return "🗓️ Agenda hari ini:\n" + (ada.map((a: any) => `• ${a.mulai} ${a.judul}`).join("\n") || "Kosong.");
}

async function ringkas(buku: any) {
  const { data: atur } = await db.from("pengaturan").select("*").eq("id", 1).single();
  const [a, b] = rentang(periode(hariIni(), atur.tanggal_mulai), atur.tanggal_mulai);
  const { data: s } = await db.rpc("ringkasan", { p_buku: buku.id, p_dari: a, p_sampai: b });
  return `📊 ${buku.nama} (${a} s.d. ${b})\nMasuk: ${rupiah(s.masuk)}\nKeluar: ${rupiah(s.keluar)}\nSaldo: ${rupiah(s.saldo)}`;
}

Deno.serve(async (req) => {
  const url = new URL(req.url);
  if (!KUNCI || url.searchParams.get("key") !== KUNCI) return new Response("ditolak", { status: 401 });
  if (req.method !== "POST") return new Response("ok");

  let body: Record<string, string> = {};
  const mentah = await req.text();
  try { body = JSON.parse(mentah); } catch { body = Object.fromEntries(new URLSearchParams(mentah)); }

  const tujuan = String(body.sender ?? "");
  const nomor = angka(body.member || body.sender);
  const pesan = String(body.message ?? "");

  const { data: orang } = await db.from("anggota").select("*").eq("nomor", nomor).maybeSingle();
  const grup = body.member ? (await db.from("grup").select("*").eq("id", tujuan).maybeSingle()).data : null;
  const diterima = !!orang && (!body.member || !!grup);
  await db.from("log_webhook").insert({ pengirim: tujuan, anggota: nomor, diterima });
  if (!diterima) return new Response("diabaikan");

  const { data: semuaBuku } = await db.from("buku").select("*");
  const boleh = orang.peran === "anak" ? [] : (semuaBuku ?? []).filter((b: any) => b.id === "rumah" || b.id === orang.peran);
  const { data: kategori } = await db.from("kategori").select("*");
  const ids = boleh.map((b: any) => b.id);
  const hasil = bacaPesan(pesan, (kategori ?? []).filter((k: any) => ids.includes(k.buku)), "rumah", orang.peran);
  if (hasil.jenis === "abaikan") return new Response("diabaikan");

  if (hasil.jenis === "perintah" && ["agenda", "jadwal"].includes(hasil.perintah!)) {
    await balas(tujuan, await agenda(orang.peran));
    return new Response("ok");
  }
  if (orang.peran === "anak") return new Response("diabaikan");

  if (hasil.jenis === "perintah") {
    if (hasil.perintah === "bantuan") {
      await balas(tujuan, "ℹ️ Contoh:\ngalon 22rb\nsayur 15.000 bayam\npribadi jajan 40rb\nmasuk 1jt nafkah\n\nPerintah: saldo | saldo pribadi | agenda | batal");
    } else if (hasil.perintah === "batal") {
      const { data: t } = await db.from("transaksi").select("*").eq("nomor", nomor)
        .order("dibuat", { ascending: false }).limit(1).maybeSingle();
      if (t) {
        await db.from("transaksi").delete().eq("id", t.id);
        await balas(tujuan, `❌ Dibatalkan: ${t.kategori} ${rupiah(t.jumlah)}`);
      } else await balas(tujuan, "ℹ️ Tidak ada catatan untuk dibatalkan.");
    } else {
      const buku = boleh.find((b: any) => b.id === hasil.buku);
      if (!buku) return new Response("diabaikan");
      // Saldo buku yang disembunyikan tidak pernah dikirim ke grup.
      if (buku.privat && body.member) await balas(tujuan, "🔒 Buku ini privat. Tanyakan lewat chat langsung ke nomor bot.");
      else { await db.rpc("proses_rutin"); await balas(tujuan, await ringkas(buku)); }
    }
    return new Response("ok");
  }

  const cap = body.inboxid || body.id || body.timestamp || Math.floor(Date.now() / 60000);
  const baris = hasil.daftar!.filter((d: any) => ids.includes(d.buku)).map((d: any, i: number) => ({
    tanggal: hariIni(), buku: d.buku, jumlah: d.jumlah, kelompok: d.kelompok, kategori: d.kategori,
    catatan: d.catatan, oleh: orang.nama, nomor, sumber: "whatsapp", kunci_unik: `${cap}|${nomor}|${i}|${pesan}`,
  }));
  if (!baris.length) return new Response("diabaikan");
  const { error } = await db.from("transaksi").insert(baris);
  if (error) {
    if (error.code === "23505") return new Response("duplikat");
    await balas(tujuan, "❌ Gagal mencatat, coba kirim lagi.");
    return new Response("gagal", { status: 500 });
  }
  const teks = baris.map((d: any) =>
    `✅ ${boleh.find((b: any) => b.id === d.buku).nama} • ${d.kategori} ${rupiah(d.jumlah)}`).join("\n");
  await balas(tujuan, teks + "\nSalah? ketik: batal");
  return new Response("ok");
});
