// Kiểm tra album ảnh khớp đúng tên hạng phòng và file ảnh có tồn tại.
// Chạy: node test-album.mjs
import { readFileSync, existsSync } from 'node:fs';

const src = readFileSync('kiotviet.js', 'utf8');

function grab(name) {
  const start = src.indexOf('function ' + name + '(');
  if (start < 0) throw new Error('không thấy hàm ' + name);
  const end = src.indexOf('\n  }\n', start);
  return src.slice(start, end + 5);
}

const albumsLine = src.match(/var ALBUMS = \{[^}]*\};/)[0];
const body = albumsLine + grab('nameKey') + grab('albumOf');
const { albumOf } = new Function(body + '; return { albumOf };')();

let fail = 0;
function check(label, cond, extra) {
  if (cond) console.log('  ok  ', label);
  else { console.log('  FAIL', label, extra || ''); fail++; }
}

// 1. Khớp đúng 2 phòng có album
check('Mon La Maison → 19 ảnh', albumOf('Mon La Maison').length === 19, albumOf('Mon La Maison').length);
check('MON LA MAISON ROOM → 19 ảnh', albumOf('MON LA MAISON ROOM').length === 19);
check('Mon Onyx → 10 ảnh', albumOf('Mon Onyx').length === 10, albumOf('Mon Onyx').length);

// 2. Không khớp nhầm sang phòng khác
['Mon Shadow Beauty', 'New Journey', 'Mon Rustic', 'Mon Palm', 'LA MER', 'COZY NEST', 'Bơ Yang Studio']
  .forEach((t) => check('không nhầm: ' + t, albumOf(t).length === 0, albumOf(t).length));

// 3. Mọi file ảnh phải tồn tại
const all = [...albumOf('Mon La Maison'), ...albumOf('Mon Onyx')];
const missing = all.filter((p) => !existsSync(p));
check('đủ ' + all.length + ' file ảnh trên đĩa', missing.length === 0, missing.join(', '));

console.log(fail ? `\n${fail} kiểm tra FAIL` : '\nTất cả kiểm tra PASS');
process.exit(fail ? 1 : 0);
