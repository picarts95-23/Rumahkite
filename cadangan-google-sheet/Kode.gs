// Tempel di spreadsheet BARU: Ekstensi > Apps Script.
// Project Settings > Script Properties: URL = https://ID-PROYEK.supabase.co/functions/v1/cadangan , KUNCI = isi BACKUP_KEY
// Lalu jalankan pasangPemicu() sekali.
function cadangkan() {
  const p = PropertiesService.getScriptProperties();
  const r = UrlFetchApp.fetch(p.getProperty('URL'), { headers: { 'x-backup-key': p.getProperty('KUNCI') } });
  const data = JSON.parse(r.getContentText());
  const ss = SpreadsheetApp.getActive();
  Object.keys(data).forEach(function (nama) {
    const baris = data[nama];
    if (!baris.length) return; // jangan menimpa cadangan lama dengan tab kosong
    const kolom = Object.keys(baris[0]);
    const isi = [kolom].concat(baris.map(function (x) {
      return kolom.map(function (k) {
        let v = x[k];
        if (v === null) return '';
        if (Array.isArray(v)) v = v.join(',');
        // teks berawalan = + - @ tidak boleh dibaca sebagai rumus
        return typeof v === 'string' && /^[=+\-@]/.test(v) ? "'" + v : v;
      });
    }));
    const tab = ss.getSheetByName(nama) || ss.insertSheet(nama);
    tab.clearContents();
    tab.getRange(1, 1, isi.length, kolom.length).setValues(isi);
  });
}

function pasangPemicu() {
  ScriptApp.getProjectTriggers().forEach(function (t) { ScriptApp.deleteTrigger(t); });
  ScriptApp.newTrigger('cadangkan').timeBased().everyDays(1).atHour(23).create();
  cadangkan();
}
