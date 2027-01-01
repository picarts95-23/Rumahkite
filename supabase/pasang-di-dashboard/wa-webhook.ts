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

// ---------- catatan makan: "kal nasi putih 2, telur rebus, soto 350 kal" ----------
function bacaMakan(teks,daftar){
  const ok=[],tidak=[];
  for(let s of String(teks).replace(/^\s*(kalori|kal)\b\s*:?/i,'').split(/,(?!\d)|\n|\+|\bdan\b/i)){
    s=s.trim().toLowerCase();if(!s)continue;
    let kal=0,gram=0,jumlah=0,m;
    if((m=s.match(/(\d+(?:[.,]\d+)?)\s*(kkal|kalori|kal)\b/))){kal=Math.round(+m[1].replace(',','.'));s=s.replace(m[0],' ')}
    else if((m=s.match(/(\d+(?:[.,]\d+)?)\s*(gram|gr|g|ml)\b/))){gram=+m[1].replace(',','.');s=s.replace(m[0],' ')}
    else if((m=s.match(/(^|\s)(1\/2|setengah|\d+(?:[.,]\d+)?)(?=\s|$)/))){
      const x=/1\/2|setengah/.test(m[2])?0.5:+m[2].replace(',','.');
      if(x>=30)kal=Math.round(x);else jumlah=x;
      s=s.replace(m[0],' ')}
    s=s.replace(/\b(porsi|buah|butir|potong|centong|piring|mangkuk|gelas|sendok)\b/g,' ').replace(/\s+/g,' ').trim();
    const teksnya=' '+s+' ';let pas=null,skor=0;
    for(const f of daftar)for(const a of [f.nama,...String(f.alias||'').split(',')]){
      const x=a.trim().toLowerCase();if(x&&teksnya.includes(' '+x+' ')&&x.length>skor){skor=x.length;pas=f}}
    if(kal>0&&kal<=5000)ok.push({nama:s||'Makanan',jumlah:1,kalori:kal,protein:pas&&pas.nama.toLowerCase()===s?Number(pas.protein):0});
    else if(pas){const n=gram&&pas.gram?gram/pas.gram:(jumlah||1);
      if(n>0&&n<=20)ok.push({nama:pas.nama,jumlah:Math.round(n*100)/100,kalori:Math.round(pas.kalori*n),protein:Math.round(pas.protein*n*10)/10});else tidak.push(s)}
    else if(s)tidak.push(s);
  }
  return {ok,tidak};
}

// ---------- catat makan tanpa "kal": "sarapan nasi 1, telur rebus 2" atau "nasi 1, tempe 2" ----------
const AWAL_MAKAN=/^\s*(?:(?:sudah|udah|sdh|tadi|barusan)\s+)?(?:sarapan|makan(?:\s+(?:pagi|siang|malam))?|ngemil|camilan|cemilan|minum)(?=[\s:,])\s*:?\s*/i;
const BUKAN_MAKAN=/\?|\b(mau|nanti|besok|beli|masak|masakin|yuk|ayo|apa|mana|belum|jangan|tolong|dong)\b/i;
function tebakMakan(pesan,daftar){
  const t=String(pesan||'').trim();
  if(!t||t.length>160||BUKAN_MAKAN.test(t)||cariNominal(t))return null;
  const m=t.match(AWAL_MAKAN);
  const isi=(m?t.slice(m[0].length):t).replace(/\b(sama|pakai|pake|dengan|plus)\b/gi,',').trim();
  const bagian=isi.split(/,(?!\d)|\n|\+|\bdan\b/i).map(s=>s.trim().toLowerCase()).filter(Boolean);
  if(!bagian.length||bagian.some(s=>s.split(/\s+/).length>5))return null;
  const h=bacaMakan(bagian.join(', '),daftar);
  if(!h.ok.length)return null;
  if(m)return h;
  // Tanpa kata "sarapan/makan": hanya bila tiap bagian persis nama makanan dan pesannya berupa daftar.
  const nama=new Set(daftar.flatMap(f=>[f.nama,...String(f.alias||'').split(',')]).map(x=>x.trim().toLowerCase()).filter(Boolean));
  const inti=s=>s.replace(/\d+([.,\/]\d+)?/g,' ').replace(/\b(porsi|buah|butir|potong|centong|piring|mangkuk|gelas|sendok|setengah|ekor|gram|gr|g|ml|sdm)\b/g,' ').replace(/\s+/g,' ').trim();
  if(h.tidak.length||!bagian.every(s=>nama.has(inti(s)))||!(bagian.length>1||/\d/.test(isi)))return null;
  return h;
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

const SESI: Record<string, string> = { A: "Tubuh bawah", B: "Tubuh atas", C: "Seluruh badan", K: "Kardio dan perut" };
// Sesi latihan orang tersebut pada tanggal itu; kosong berarti istirahat.
const sesiLatih = (p: any, t: string) => SESI[String(p?.hari_latih ?? "").split(",")[(new Date(t + "T00:00:00Z").getUTCDay() + 6) % 7]] ?? "";

async function agenda(peran: string) {
  const t = hariIni(), [, m, d] = t.split("-").map(Number);
  const hari = (new Date(t + "T00:00:00Z").getUTCDay() + 6) % 7 + 1;
  const { data } = await db.from("agenda").select("*").in("untuk", [peran, "semua"]).order("mulai");
  const ada = (data ?? []).filter((a: any) =>
    a.frekuensi === "harian" || a.frekuensi === "pekanan" ? a.hari.includes(hari)
      : a.frekuensi === "bulanan" ? a.tanggal === d : a.tanggal === d && a.bulan === m);
  let teks = "🗓️ Agenda hari ini:\n" + (ada.map((a: any) => `• ${a.mulai} ${a.judul}`).join("\n") || "Kosong.");
  if (peran === "anak") return teks;
  const { data: acara } = await db.from("acara").select("*").in("untuk", [peran, "semua"]).lte("tanggal", t);
  const kini = (acara ?? []).filter((a: any) => (a.sampai || a.tanggal) >= t);
  if (kini.length) teks += "\n\n📅 Acara:\n" + kini.map((a: any) => `• ${a.jam ? a.jam + " " : ""}${a.judul}`).join("\n");
  const { data: prof } = await db.from("sehat_profil").select("*").eq("peran", peran).maybeSingle();
  const sesi = sesiLatih(prof, t);
  if (sesi) teks += `\n\n🏋️ Latihan: ${sesi}${prof.jam_latih ? " pukul " + prof.jam_latih : ""}`;
  return teks;
}

async function daftarPengingat(peran: string) {
  const { data: vit, error } = await db.from("vitamin").select("*").eq("aktif", true).order("jam");
  if (error) return "ℹ️ Pengingat belum diaktifkan.";
  const { data: prof } = await db.from("sehat_profil").select("*").eq("peran", peran).maybeSingle();
  const baris = (vit ?? []).filter((v: any) => v.peran === peran).map((v: any) => `💊 ${v.jam} ${v.nama}`);
  if (prof?.ingat_latih && prof.jam_latih) baris.push(`🏋️ ${prof.jam_latih} Latihan (pada hari latihan)`);
  return "⏰ Pengingat Anda:\n" + (baris.join("\n") || "Belum ada. Atur di web: Sehat › Pengaturan.");
}

async function ringkas(buku: any) {
  const { data: atur } = await db.from("pengaturan").select("*").eq("id", 1).single();
  const [a, b] = rentang(periode(hariIni(), atur.tanggal_mulai), atur.tanggal_mulai);
  const { data: s } = await db.rpc("ringkasan", { p_buku: buku.id, p_dari: a, p_sampai: b });
  return `📊 ${buku.nama} (${a} s.d. ${b})\nMasuk: ${rupiah(s.masuk)}\nKeluar: ${rupiah(s.keluar)}\nSaldo: ${rupiah(s.saldo)}`;
}

// ---------- kalender & program sehat ----------
const jamMenit = () => new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Pontianak", hour: "2-digit", minute: "2-digit", hour12: false }).format(new Date());
const keMenit = (j: string) => +j.slice(0, 2) * 60 + +j.slice(3, 5);
async function pengingat() {
  const { data: grup } = await db.from("grup").select("*").limit(1).maybeSingle();
  if (!grup) return "tanpa grup";
  const hari = hariIni(), kini = keMenit(jamMenit());
  const besok = new Date(Date.parse(hari + "T00:00:00Z") + 864e5).toISOString().slice(0, 10);
  const { data: vit } = await db.from("vitamin").select("*").eq("aktif", true);
  const { data: org } = await db.from("anggota").select("*");
  const nama = (p: string) => (org ?? []).find((o: any) => o.peran === p)?.nama ?? p;
  let n = 0;
  for (const v of vit ?? []) {
    const lewat = kini - keMenit(v.jam);
    if (v.terakhir === hari || lewat < 0 || lewat > 60) continue;
    await db.from("vitamin").update({ terakhir: hari }).eq("id", v.id);
    await balas(grup.id, `💊 Pengingat untuk ${nama(v.peran)}: ${v.nama}`); n++;
  }
  // Latihan: pada hari latihan, sekali, kalau belum ditandai selesai.
  const { data: prof } = await db.from("sehat_profil").select("*");
  for (const p of prof ?? []) {
    const sesi = sesiLatih(p, hari);
    if (!p.ingat_latih || !p.jam_latih || !sesi || p.latih_diingatkan === hari) continue;
    const lewat = kini - keMenit(p.jam_latih);
    if (lewat < 0 || lewat > 60) continue;
    await db.from("sehat_profil").update({ latih_diingatkan: hari }).eq("peran", p.peran);
    const { data: selesai } = await db.from("latihan_log").select("*").eq("peran", p.peran).eq("tanggal", hari);
    if (selesai?.length) continue;
    await balas(grup.id, `🏋️ Waktunya latihan, ${nama(p.peran)}: ${sesi}. Setelah selesai ketik: latihan selesai`); n++;
  }
  // Acara diingatkan sehari sebelumnya, mulai pukul 06.00.
  if (kini >= 360) {
    const { data: ac } = await db.from("acara").select("*").eq("ingatkan", true).in("tanggal", [hari, besok]);
    for (const a of ac ?? []) {
      if (a.diingatkan === hari) continue;
      await db.from("acara").update({ diingatkan: hari }).eq("id", a.id);
      await balas(grup.id, `📅 ${a.tanggal === hari ? "Hari ini" : "Besok"}: ${a.judul}${a.jam ? " pukul " + a.jam : ""}`); n++;
    }
  }
  return "terkirim " + n;
}
async function sehat(orang: any, pesan: string): Promise<string | null> {
  const t = pesan.trim(), hari = hariIni(), peran = orang.peran;
  if (peran === "anak") return null;
  if (/^pengingat$/i.test(t)) return await daftarPengingat(peran);
  const b = t.match(/^berat\s*:?\s*(\d{2,3}(?:[.,]\d{1,2})?)\s*(kg)?$/i);
  if (b) {
    const berat = +b[1].replace(",", ".");
    const { error } = await db.from("berat_log").upsert({ peran, tanggal: hari, berat }, { onConflict: "peran,tanggal" });
    if (error) return "❌ Berat belum tersimpan.";
    await db.from("sehat_profil").update({ berat }).eq("peran", peran);
    return `⚖️ ${orang.nama}: ${berat.toLocaleString("id-ID")} kg tercatat.`;
  }
  if (/^latihan( selesai| sudah)?$/i.test(t)) {
    const { error } = await db.from("latihan_log").upsert({ peran, tanggal: hari, sesi: "Latihan" }, { onConflict: "peran,tanggal,sesi" });
    return error ? "❌ Latihan belum tersimpan." : `💪 Mantap ${orang.nama}, latihan hari ini tercatat.`;
  }
  if (/^batal makan$/i.test(t)) {
    const { data: x } = await db.from("makan_log").select("*").eq("peran", peran).eq("tanggal", hari).order("id", { ascending: false }).limit(1).maybeSingle();
    if (!x) return "ℹ️ Belum ada catatan makan hari ini.";
    await db.from("makan_log").delete().eq("id", x.id);
    return `❌ Catatan makan dibatalkan: ${x.nama} ±${x.kalori} kkal`;
  }
  const pakaiKal = /^(kal|kalori)\b/i.test(t);
  const { data: daftar, error: e1 } = await db.from("makanan").select("*");
  if (e1) return pakaiKal ? "ℹ️ Catatan kalori belum diaktifkan." : null;
  const terbaca = pakaiKal ? bacaMakan(t, daftar ?? []) : tebakMakan(t, daftar ?? []);
  if (!terbaca) return null;
  const { ok, tidak } = terbaca;
  if (ok.length) {
    const { error } = await db.from("makan_log").insert(ok.map((x: any) => ({ peran, tanggal: hari, ...x })));
    if (error) return "❌ Gagal mencatat makanan.";
  }
  const { data: log } = await db.from("makan_log").select("*").eq("peran", peran).eq("tanggal", hari);
  const total = (log ?? []).reduce((s: number, x: any) => s + x.kalori, 0);
  const { data: prof } = await db.from("sehat_profil").select("*").eq("peran", peran).maybeSingle();
  return (ok.length ? ok.map((x: any) => `🍽️ ${x.nama} ±${x.kalori} kkal`).join("\n") + "\n" : "")
    + (tidak.length ? `❓ Belum dikenal: ${tidak.join(", ")}. Tulis dengan kalorinya, mis. kal ${tidak[0]} 250 kal\n` : "")
    + `Total ${orang.nama} hari ini: ${total} kkal` + (prof?.target_kal ? ` dari target ${prof.target_kal}` : "");
}

Deno.serve(async (req) => {
  // Pengingat vitamin dan acara, dipanggil jadwal database (bukan Fonnte).
  const tanda = req.headers.get("x-pengingat");
  if (tanda) {
    const { data: sah } = await db.rpc("cek_pengingat", { t: tanda });
    if (!sah) return new Response("ditolak", { status: 401 });
    return new Response(await pengingat());
  }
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
  const jawab = await sehat(orang, pesan);
  if (jawab) { await balas(tujuan, jawab); return new Response("ok"); }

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
      await balas(tujuan, "ℹ️ Contoh:\ngalon 22rb\nsayur 15.000 bayam\npribadi jajan 40rb\nmasuk 1jt nafkah\n\nSehat:\nsarapan nasi 1, telur rebus 2\nbatal makan | berat 61 | latihan selesai\n\nPerintah: saldo | saldo pribadi | agenda | pengingat | batal");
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
