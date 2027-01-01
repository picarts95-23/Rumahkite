// Pembaca pesan WhatsApp -> transaksi. Dipakai oleh webhook DAN simulator di web.
export function rupiah(n){return (n<0?'-':'')+'Rp'+Math.abs(Math.round(n)).toLocaleString('id-ID')}

const NUM=/(^|[\s:=(])([+-])?\s*(rp\.?\s*)?(\d{1,3}(?:[.,]\d{3})+|\d+(?:[.,]\d{1,2})?)\s*(ribu|rb|k|juta|jt)?(?=$|[\s,.)!])/gi;

export function cariNominal(teks){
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
export function cariKategori(teks,kategori){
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
export function bacaPesan(pesan,kategori,bukuDefault='rumah',pribadi='istri'){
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
export function periode(tgl,mulai){
  let [y,m,d]=tgl.split('-').map(Number);
  if(mulai>1&&d>=mulai){m++;if(m>12){m=1;y++}}
  return y+'-'+String(m).padStart(2,'0');
}
export function rentang(p,mulai){
  const [y,m]=p.split('-').map(Number);
  const iso=d=>d.toISOString().slice(0,10);
  return mulai>1?[iso(new Date(Date.UTC(y,m-2,mulai))),iso(new Date(Date.UTC(y,m-1,mulai-1)))]
    :[iso(new Date(Date.UTC(y,m-1,1))),iso(new Date(Date.UTC(y,m,0)))];
}

// ---------- catatan makan: "kal nasi putih 2, telur rebus, soto 350 kal" ----------
export function bacaMakan(teks,daftar){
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
export function tebakMakan(pesan,daftar){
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
