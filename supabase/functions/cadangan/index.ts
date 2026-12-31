import { createClient } from "npm:@supabase/supabase-js@2";
const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
const KUNCI = Deno.env.get("BACKUP_KEY") ?? "";
const TABEL = ["buku", "kategori", "transaksi", "rutin", "agenda", "ceklis", "proyek", "barang", "resep", "acara"];

async function semua(t: string) {
  const hasil: any[] = [];
  for (let i = 0; ; i += 1000) {
    const { data, error } = await db.from(t).select("*").order(t === "ceklis" ? "agenda_id" : "id")
      .order(t === "ceklis" ? "tanggal" : "id").range(i, i + 999);
    if (error) throw error;
    hasil.push(...data);
    if (data.length < 1000) return hasil;
  }
}

Deno.serve(async (req) => {
  if (!KUNCI || req.headers.get("x-backup-key") !== KUNCI) return new Response("ditolak", { status: 401 });
  const d: Record<string, any[]> = {};
  for (const t of TABEL) d[t] = await semua(t);
  // Buku yang disembunyikan pemiliknya tidak ikut ke spreadsheet keluarga.
  const privat = d.buku.filter((b) => b.privat).map((b) => b.id);
  for (const t of ["kategori", "transaksi", "rutin"]) d[t] = d[t].filter((x) => !privat.includes(x.buku));
  d.buku = d.buku.filter((b) => !b.privat);
  return Response.json(d);
});
