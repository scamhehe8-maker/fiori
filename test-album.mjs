// Kiểm tra dữ liệu ảnh phòng (rooms-data.js) khớp đúng phòng trên KiotViet.
// Chạy: node test-album.mjs
import { readFileSync } from 'node:fs';

const data = JSON.parse(readFileSync('rooms-data.js', 'utf8').match(/= (\{[\s\S]*\});/)[1]);
const kv = JSON.parse(readFileSync('C:/Users/scamh/AppData/Local/Temp/kv_data.json', 'utf8'));
const far = kv.byDay.far;

const SITES = [
  [899, '435 Trần Hưng Đạo'], [15819, '18A Nguyễn Xuân Nhĩ'], [15818, '42 Hà Thị Thân'],
  [15818, '3/29 Hà Thị Thân'], [15817, '57 Nguyễn Công Sáu'], [11819, '32 Đinh Thị Hòa'],
  [15815, '03 Morrison'], [15815, '213 Chính Hữu'], [15822, '72 Nguyễn Trọng Nghĩa'],
  [15816, '98 Trần Nhân Tông'], [15821, '107A Lê Hữu Trác'], [15816, '30 Trần Thánh Tông'],
  [11819, '09 Hoàng Bích Sơn'],
];
const siteKey = (s) => String(s || '').toLowerCase().replace(/^lô\s+/, '').replace(/^k(?=\d)/, '').replace(/\s*\/\s*/g, '/').replace(/\s+/g, '');
const split = (n) => {
  const m = String(n).match(/^(.*?)\s+-\s+(.+)$/) || String(n).match(/^(.*?)-\s+(.+)$/);
  return m ? { t: m[1].trim(), s: m[2].split(/[,.]/)[0].trim() } : { t: String(n).trim(), s: '' };
};

let fail = 0;
const ok = (l) => console.log('  ok  ', l);
const bad = (l, x) => { console.log('  FAIL', l, x ?? ''); fail++; };

// 1. Mọi phòng KiotViet trong 13 cơ sở
let total = 0, withImg = 0;
const missing = [];
for (const [bid, site] of SITES) {
  const rooms = (far[bid] || []).filter((r) => siteKey(split(r.name).s) === siteKey(site));
  for (const r of rooms) {
    total++;
    const t = split(r.name).t;
    const imgs = data[site + '|' + t];
    if (imgs && imgs.length) withImg++; else missing.push(site + ' :: ' + t);
  }
}
console.log(`Ảnh Drive: ${withImg}/${total} phòng`);
if (withImg === total) ok('mọi phòng đều có ảnh');
else { console.log('  phòng chưa có ảnh Drive (dùng ảnh KiotViet):'); missing.forEach((m) => console.log('     - ' + m)); }

// 2. Không có phòng thừa trong dữ liệu
const valid = new Set();
for (const [bid, site] of SITES) {
  (far[bid] || []).filter((r) => siteKey(split(r.name).s) === siteKey(site))
    .forEach((r) => valid.add(site + '|' + split(r.name).t));
}
const extra = Object.keys(data).filter((k) => !valid.has(k));
if (!extra.length) ok('không có phòng thừa trong dữ liệu ảnh');
else bad('phòng thừa', extra.join(', '));

// 3. Mọi URL ảnh hợp lệ
const urls = Object.values(data).flat();
const badUrls = urls.filter((u) => !/^https:\/\/lh3\.googleusercontent\.com\/d\/[A-Za-z0-9_-]+=w\d+$/.test(u));
if (!badUrls.length) ok(`tất cả ${urls.length} URL ảnh đúng định dạng Drive`);
else bad('URL sai', badUrls.slice(0, 3).join(', '));

// 4. Không trùng ảnh giữa 2 phòng khác nhau (dấu hiệu ghép nhầm)
const seen = new Map();
const dupes = [];
for (const [k, imgs] of Object.entries(data)) {
  for (const u of imgs) {
    if (seen.has(u) && seen.get(u) !== k) dupes.push(seen.get(u) + ' <-> ' + k);
    seen.set(u, k);
  }
}
if (!dupes.length) ok('không có ảnh bị dùng cho 2 phòng khác nhau');
else bad('ảnh trùng giữa 2 phòng', [...new Set(dupes)].slice(0, 3).join(' | '));

console.log(fail ? `\n${fail} kiểm tra FAIL` : '\nTất cả kiểm tra PASS');
process.exit(fail ? 1 : 0);
