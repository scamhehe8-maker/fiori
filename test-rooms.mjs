// Kiểm tra logic tách cơ sở từ tên hạng phòng KiotViet.
// Chạy: node test-rooms.mjs
import { readFileSync } from 'node:fs';

const src = readFileSync('C:/Users/scamh/.xkcode/workspace/draft-33031de4-257f-4a63-bf27-f7dd19bcd462/kiotviet.js', 'utf8');

// Chạy IIFE với DOM giả để lấy ra 2 hàm cần test
const stubEl = {
  get: () => null,
  addEventListener() {}, removeEventListener() {},
  classList: { add() {}, remove() {}, toggle() {} },
  querySelectorAll: () => [], querySelector: () => null,
  appendChild() {}, innerHTML: '', textContent: '', value: ''
};
const fakeDocument = {
  readyState: 'complete',
  addEventListener() {},
  getElementById: () => stubEl,
  querySelectorAll: () => []
};
const endIdx = src.lastIndexOf('})();');
if (endIdx < 0) throw new Error('không tìm thấy cuối IIFE');
const patched = src.slice(0, endIdx) + 'window.__t = { splitName: splitName, siteKey: siteKey };' + src.slice(endIdx);
const fakeWindow = {};
new Function('window', 'document', 'fetch', patched)(fakeWindow, fakeDocument, () => Promise.resolve({ json: () => ({}) }));
const { splitName, siteKey } = fakeWindow.__t;

let fail = 0;
function eq(actual, expected, label) {
  if (actual === expected) { console.log('  ok  ', label); }
  else { console.log('  FAIL', label, '-> got', JSON.stringify(actual), 'want', JSON.stringify(expected)); fail++; }
}

// Tách địa chỉ
eq(splitName('COZY NEST - 435 Trần Hưng Đạo, An Hải').site, '435 Trần Hưng Đạo', 'tách địa chỉ có dấu phẩy');
eq(splitName('COZY NEST - 435 Trần Hưng Đạo, An Hải').title, 'COZY NEST', 'tách tên phòng');
eq(splitName('CLOUDY ROOM- 18A Nguyễn Xuân Nhĩ, Hoà Cường').site, '18A Nguyễn Xuân Nhĩ', 'tách khi thiếu khoảng trắng trước dấu -');
eq(splitName('MUSE ROOM - Lô 32 Đinh Thị Hòa, Đà Nẵng').site, 'Lô 32 Đinh Thị Hòa', 'giữ tiền tố "Lô"');
eq(splitName('GINE X ROOM - 72 Nguyễn Trọng Nghĩa. Sơn Trà').site, '72 Nguyễn Trọng Nghĩa', 'địa chỉ dấu chấm');
eq(splitName('Không có dấu gạch').site, '', 'tên không có địa chỉ');

// Chuẩn hoá so khớp
eq(siteKey('Lô 32 Đinh Thị Hòa'), siteKey('32 Đinh Thị Hòa'), '"Lô 32" == "32"');
eq(siteKey('k3/29 Hà Thị Thân'), siteKey('3/29 Hà Thị Thân'), '"k3/29" == "3/29"');
eq(siteKey('3 / 29 Hà Thị Thân'), siteKey('3/29 Hà Thị Thân'), 'khoảng trắng quanh dấu /');
eq(siteKey('435 Trần Hưng Đạo'), siteKey('435 trần hưng đạo'), 'không phân biệt hoa thường');

// Đối chiếu với dữ liệu thật đã gom
const data = JSON.parse(readFileSync('C:/Users/scamh/AppData/Local/Temp/kv_data.json', 'utf8'));
const far = data.byDay.far;
const EXPECT = [
  [899, '435 Trần Hưng Đạo', 3, 18],
  [15819, '18A Nguyễn Xuân Nhĩ', 2, 7],
  [15818, '42 Hà Thị Thân', 2, 6],
  [15818, '3/29 Hà Thị Thân', 3, 5],
  [15817, '57 Nguyễn Công Sáu', 23, 26],
  [11819, '32 Đinh Thị Hòa', 7, 8],
  [15815, '03 Morrison', 5, 11],
  [15815, '213 Chính Hữu', 3, 8],
  [15822, '72 Nguyễn Trọng Nghĩa', 8, 13],
  [15816, '98 Trần Nhân Tông', 7, 7],
  [15821, '107A Lê Hữu Trác', 8, 14],
  [15816, '30 Trần Thánh Tông', 4, 6],
  [11819, '09 Hoàng Bích Sơn', 3, 8]
];
console.log('\nĐối chiếu dữ liệu thật (số hạng phòng, số phòng):');
for (const [bid, site, nClass, nRoom] of EXPECT) {
  const rooms = (far[bid] || []).filter((r) => siteKey(splitName(r.name).site) === siteKey(site));
  const total = rooms.reduce((a, r) => a + (r.totalAvailableRoom || 0), 0);
  eq(rooms.length, nClass, `  ${site}: số hạng phòng`);
  eq(total, nRoom, `  ${site}: số phòng`);
}

console.log(fail ? `\n${fail} kiểm tra FAIL` : '\nTất cả kiểm tra PASS');
process.exit(fail ? 1 : 0);
