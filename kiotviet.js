/* Mon Fiori — đồng bộ phòng trống từ KiotViet Hotel Public API
 * Dữ liệu đọc trực tiếp, không ghi booking. Khách đặt qua Zalo.
 * Nguồn: https://www.kiotviet.vn/huong-dan-su-dung-kiotviet/hotel-ket-noi-api/ket-noi-api
 */
(function () {
  'use strict';

  var API = 'https://api-integration-hotel.kiotviet.vn/public';
  // PublicApiKey do KiotViet cấp cho kết nối "Kết nối 01" (chỉ quyền đọc).
  // ponytail: key nằm trong file tĩnh — ai xem source cũng đọc được.
  // KiotViet dùng chung key này cho mọi site tích hợp nên rủi ro thấp,
  // nhưng nếu muốn kín hơn thì dựng backend proxy và dùng GitHub Secret.
  var KEY = 'MTE=.MjAwMDk5MzA1.adaf11d694204bc38723fa745cf2970f';

  // 13 branch id trả về từ /public/branches. Mỗi branch KiotViet gộp nhiều cơ sở.
  var BRANCHES = [
    { id: 899, name: '435 Trần Hưng Đạo' },
    { id: 15819, name: '18A Nguyễn Xuân Nhĩ' },
    { id: 15818, name: '42 Hà Thị Thân' },
    { id: 15818, name: '3/29 Hà Thị Thân' },
    { id: 15817, name: '57 Nguyễn Công Sáu' },
    { id: 11819, name: '32 Đinh Thị Hòa' },
    { id: 15815, name: '03 Morrison' },
    { id: 15815, name: '213 Chính Hữu' },
    { id: 15822, name: '72 Nguyễn Trọng Nghĩa' },
    { id: 15816, name: '98 Trần Nhân Tông' },
    { id: 15821, name: '107A Lê Hữu Trác' },
    { id: 15816, name: '30 Trần Thánh Tông' },
    { id: 11819, name: '09 Hoàng Bích Sơn' }
  ];

  var ZALO = '0888268826';
  var cache = {};          // branchId -> danh sách hạng phòng (gộp mọi cơ sở)
  var bySite = {};         // 'id|địa chỉ' -> {branchId, site, rooms:[]}

  function ymd(d) {
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  }
  function addDays(ymdStr, n) {
    var p = ymdStr.split('-').map(Number);
    return ymd(new Date(p[0], p[1] - 1, p[2] + n));
  }

  function api(path) {
    return fetch(API + path, { headers: { PublicApiKey: KEY, Accept: 'application/json' } })
      .then(function (r) { return r.json(); })
      .then(function (j) {
        if (!j || !j.result) throw new Error((j && j.responseStatus && j.responseStatus.message) || 'API lỗi');
        return j.result;
      });
  }

  // Tách địa chỉ ra khỏi tên hạng phòng: "COZY NEST - 435 Trần Hưng Đạo, An Hải" -> "435 Trần Hưng Đạo"
  // Lưu ý: một số tên trong KiotViet viết không có khoảng trắng ("CLOUDY ROOM- 18A ...")
  function splitName(roomName) {
    var m = String(roomName).match(/^(.*?)\s+-\s+(.+)$/) || String(roomName).match(/^(.*?)-\s+(.+)$/);
    if (!m) return { title: String(roomName).trim(), site: '' };
    return { title: m[1].trim(), site: m[2].split(/[,.]/)[0].trim() };
  }

  function norm(s) {
    return String(s || '').toLowerCase().replace(/\s+/g, ' ').trim();
  }
  // "3/29 Hà Thị Thân" <-> "K3 Hà Thị Thân" : chuẩn hoá số nhà về dạng "3/29"
  // "Lô 32 Đinh Thị Hòa" <-> "32 Đinh Thị Hòa" : bỏ tiền tố "lô"
  function siteKey(site) {
    var s = norm(site).replace(/^lô\s+/, '').replace(/^k(?=\d)/, '');
    return s.replace(/\s*\/\s*/g, '/').replace(/\s+/g, '');
  }

  // Ảnh phòng do chủ nhà cung cấp trên Google Drive, nạp từ rooms-data.js
  // (window.MONFIORI_IMAGES: { "cơ sở|tên phòng": [url...] }).
  // Phòng chưa có ảnh Drive thì rơi về ảnh KiotViet.
  function albumOf(site, roomTitle) {
    var data = window.MONFIORI_IMAGES;
    if (!data) return [];
    return data[site + '|' + roomTitle] || [];
  }

  function findSite(branchId, site) {
    for (var i = 0; i < BRANCHES.length; i++) {
      var b = BRANCHES[i];
      if (b.id === branchId && siteKey(b.name) === siteKey(site)) return b;
    }
    return null;
  }

  // Gọi 1 branch, gom hạng phòng theo cơ sở (lấy địa chỉ trong tên phòng).
  // startDate/endDate: chuỗi "YYYY-MM-DDTHH:mm:ss" — API tính tồn phòng theo đúng giờ.
  function loadBranch(branchId, startDate, endDate) {
    var key = branchId + '|' + startDate + '|' + endDate;
    if (cache[key]) return cache[key];
    var url = '/room-class?branchIds=' + branchId +
      '&startDate=' + encodeURIComponent(startDate) +
      '&endDate=' + encodeURIComponent(endDate) +
      '&pageSize=100&pageIndex=1';
    cache[key] = api(url).then(function (res) {
      var out = [];
      (res.data || []).forEach(function (rc) {
        var parts = splitName(rc.name);
        var b = findSite(branchId, parts.site);
        if (!b) return;                      // cơ sở không thuộc 13 cơ sở công bố
        out.push({
          branchId: branchId,
          site: b.name,
          title: parts.title,
          desc: rc.description || '',
          priceNight: rc.pricePerNight || 0,
          priceDay: rc.pricePerDay || 0,
          priceHour: rc.pricePerHour || 0,
          avail: typeof rc.totalAvailableRoom === 'number' ? rc.totalAvailableRoom : null,
          adult: rc.roomClassAttribute ? rc.roomClassAttribute.standardAdult : null,
          child: rc.roomClassAttribute ? rc.roomClassAttribute.standardChildren : null,
          maxAdult: rc.roomClassAttribute ? rc.roomClassAttribute.maxAdult : null,
          maxChild: rc.roomClassAttribute ? rc.roomClassAttribute.maxChildren : null,
          img: rc.productImages && rc.productImages.length ? rc.productImages[0].image : '',
          images: albumOf(b.name, parts.title)
        });
      });
      return out;
    });
    return cache[key];
  }

  function loadAll(startDate, endDate) {
    var ids = BRANCHES.filter(function (b, i, arr) {
      return arr.findIndex(function (x) { return x.id === b.id; }) === i;
    }).map(function (b) { return b.id; });
    return Promise.all(ids.map(function (id) {
      return loadBranch(id, startDate, endDate).catch(function () { return []; });
    })).then(function (lists) {
      var all = [];
      lists.forEach(function (l) { all = all.concat(l); });
      return all;
    });
  }

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  // ---------- UI ----------
  var listEl = document.getElementById('roomList');
  var panelEl = document.getElementById('roomsPanel');
  var titleEl = document.getElementById('panelTitle');
  var statusEl = document.getElementById('availStatus');
  var gridEl = document.getElementById('branchGrid');
  var form = document.getElementById('searchForm');
  var dateIn = document.getElementById('checkIn');
  var dateOut = document.getElementById('checkOut');
  var timeIn = document.getElementById('inTime');
  var timeOut = document.getElementById('outTime');
  var nightEl = document.getElementById('nightCount');
  var searchBtn = document.getElementById('searchBtn');

  var today = ymd(new Date());
  if (dateIn) dateIn.value = today;
  if (dateOut) dateOut.value = addDays(today, 1);

  var mode = 'day';           // hour | day | night | month
  var guests = { adult: 2, child: 0 };

  function setStatus(text, kind) {
    if (!statusEl) return;
    statusEl.textContent = text;
    statusEl.className = 'avail-status' + (kind ? ' ' + kind : '');
  }

  // Ngày + giờ đầy đủ cho API
  function range() {
    var d1 = dateIn && dateIn.value ? dateIn.value : today;
    var d2 = dateOut && dateOut.value ? dateOut.value : addDays(d1, 1);
    var t1 = timeIn && timeIn.value ? timeIn.value : '14:00';
    var t2 = timeOut && timeOut.value ? timeOut.value : '12:00';
    var start = d1 + 'T' + t1 + ':00';
    var end = d2 + 'T' + t2 + ':00';
    if (end <= start) end = addDays(d1, 1) + 'T' + t2 + ':00';
    return { start: start, end: end, d1: d1, d2: d2, t1: t1, t2: t2 };
  }

  function nights(r) {
    var a = new Date(r.d1 + 'T00:00:00'), b = new Date(r.d2 + 'T00:00:00');
    return Math.round((b - a) / 86400000);
  }

  function updateNightLabel() {
    if (!nightEl) return;
    var r = range(), n = nights(r);
    if (mode === 'hour') {
      nightEl.textContent = Math.max(1, Math.round((new Date(r.end) - new Date(r.start)) / 3600000)) + ' giờ';
    } else if (n <= 0) {
      nightEl.textContent = 'Trong ngày';
    } else {
      nightEl.textContent = n + ' đêm';
    }
  }

  // Đổi giờ mặc định theo chế độ
  function applyMode(m) {
    mode = m;
    if (m === 'hour') { timeIn.value = '14:00'; timeOut.value = '18:00'; dateOut.value = dateIn.value; }
    else if (m === 'day') { timeIn.value = '14:00'; timeOut.value = '12:00'; dateOut.value = addDays(dateIn.value, 1); }
    else if (m === 'night') { timeIn.value = '20:00'; timeOut.value = '10:00'; dateOut.value = addDays(dateIn.value, 1); }
    else if (m === 'month') { timeIn.value = '14:00'; timeOut.value = '12:00'; dateOut.value = addDays(dateIn.value, 30); }
    updateNightLabel();
  }

  function fmtPrice(v) {
    if (!v) return '';
    return v.toLocaleString('vi-VN');
  }

  // Giá hiển thị theo chế độ. KiotViet không có giá giờ/tháng cho hạng phòng nào,
  // nên thiếu giá theo chế độ thì rơi về giá đêm — và nhãn phải theo giá thật, không theo tab.
  function priceOf(r) {
    if (mode === 'hour' && r.priceHour) return { v: r.priceHour, unit: '/giờ' };
    if (mode === 'day' && r.priceDay) return { v: r.priceDay, unit: '/ngày' };
    return { v: r.priceNight, unit: '/đêm' };
  }

  function roomCardHtml(r) {
    var cap = [];
    if (r.adult) cap.push(r.adult + ' người lớn');
    if (r.child) cap.push(r.child + ' trẻ em');
    var p = priceOf(r), price = fmtPrice(p.v);
    var availTxt, availCls;
    if (r.avail === null) { availTxt = 'Chưa xác nhận'; availCls = 'unknown'; }
    else if (r.avail > 0) { availTxt = 'Còn ' + r.avail + ' phòng'; availCls = 'in'; }
    else { availTxt = 'Hết phòng'; availCls = 'out'; }

    // Ảnh bìa ưu tiên ảnh KiotViet như cũ; phòng nào KiotViet không có ảnh thì mới lấy ảnh Drive.
    var cover = r.img || (r.images && r.images[0]) || '';
    return '<div class="room-card" data-site="' + esc(r.site) + '" data-title="' + esc(r.title) + '" data-idx="' + r._i + '" role="button" tabindex="0">' +
      (cover
        ? '<div class="room-card-img"><img src="' + esc(cover) + '" alt="' + esc(r.title) + '" loading="lazy"></div>'
        : '<div class="room-card-img room-card-img--none"></div>') +
      '<div class="room-card-info">' +
        '<h4>' + esc(r.title) + '</h4>' +
        (cap.length ? '<div class="room-capacity">' + cap.join(', ') + '</div>' : '') +
        '<div class="room-site">' + esc(r.site) + '</div>' +
      '</div>' +
      '<div class="room-card-right">' +
        (price ? '<div class="room-price">' + price + ' <span class="price-unit">' + p.unit + '</span></div>' : '') +
        '<div class="room-avail ' + availCls + '">' + availTxt + '</div>' +
        '<div class="room-actions">' +
          '<button type="button" class="room-detail-btn">Xem chi tiết</button>' +
          (r.avail > 0
            ? '<a class="room-book-btn" href="#">Đặt phòng</a>'
            : '<span class="room-sold-out">Hết phòng</span>') +
        '</div>' +
      '</div></div>';
  }

  // ---------- Khung xem phòng ----------
  var modal = document.getElementById('roomModal');
  var shown = [];          // các phòng đang hiển thị, để lấy lại theo data-idx
  var mSlide = 0;
  var mRoom = null;        // phòng đang mở trong khung

  function zaloUrl(r) {
    var rr = range();
    var msg = 'Chào Mon Fiori! Mình muốn đặt phòng ' + r.title + ' tại ' + r.site +
      '. Nhận ' + rr.t1 + ' ' + rr.d1 + ' - trả ' + rr.t2 + ' ' + rr.d2 +
      '. ' + guests.adult + ' người lớn' + (guests.child ? ', ' + guests.child + ' trẻ em' : '') + '.' +
      ' Nhờ chủ nhà kiểm tra phòng trống và hỗ trợ đặt giúp ạ.';
    return 'https://zalo.me/' + ZALO + '?text=' + encodeURIComponent(msg);
  }

  // Ảnh của một phòng: ưu tiên album Drive, không có thì dùng ảnh KiotViet.
  function photosOf(r) {
    return r.images && r.images.length ? r.images : (r.img ? [r.img] : []);
  }

  function paintSlide(r) {
    var imgs = photosOf(r);
    var box = document.getElementById('modalImg');
    if (!imgs.length) { box.innerHTML = ''; return; }
    var total = imgs.length;
    var src = imgs[mSlide];
    box.innerHTML =
      '<img src="' + esc(src) + '" alt="' + esc(r.title) + '">' +
      (total > 1
        ? '<button class="m-nav m-prev" data-dir="-1" aria-label="Ảnh trước">‹</button>' +
          '<button class="m-nav m-next" data-dir="1" aria-label="Ảnh sau">›</button>' +
          '<span class="m-count">' + (mSlide + 1) + ' / ' + total + '</span>'
        : '');
    box.querySelectorAll('.m-nav').forEach(function (b) {
      b.addEventListener('click', function (e) {
        e.stopPropagation();
        mSlide = (mSlide + Number(b.dataset.dir) + total) % total;
        paintSlide(r);
      });
    });
  }

  function openModal(r) {
    if (!modal || !r) return;
    mSlide = 0;
    mRoom = r;
    var rr = range();
    var cap = [];
    if (r.adult) cap.push(r.adult + ' người lớn');
    if (r.child) cap.push(r.child + ' trẻ em');
    document.getElementById('modalSite').textContent = r.site;
    document.getElementById('modalTitle').textContent = r.title;
    document.getElementById('modalCap').textContent = cap.join(', ');
    var p = priceOf(r);
    document.getElementById('modalPrice').innerHTML = p.v
      ? fmtPrice(p.v) + ' <span class="price-unit">' + p.unit + '</span>' : '';
    var av = document.getElementById('modalAvail');
    if (r.avail === null) { av.textContent = 'Chưa xác nhận'; av.className = 'room-modal-avail unknown'; }
    else if (r.avail > 0) { av.textContent = 'Còn ' + r.avail + ' phòng'; av.className = 'room-modal-avail in'; }
    else { av.textContent = 'Hết phòng'; av.className = 'room-modal-avail out'; }
    document.getElementById('modalDates').textContent =
      'Nhận ' + rr.t1 + ' ' + rr.d1 + ' · Trả ' + rr.t2 + ' ' + rr.d2 +
      ' · ' + guests.adult + ' người lớn' + (guests.child ? ', ' + guests.child + ' trẻ em' : '');
    document.getElementById('modalZalo').href = zaloUrl(r);
    paintSlide(r);
    modal.hidden = false;
    document.body.style.overflow = 'hidden';
    document.getElementById('modalClose').focus();
  }

  function closeModal() {
    if (!modal) return;
    modal.hidden = true;
    mRoom = null;
    document.body.style.overflow = '';
  }

  function bindBookButtons() {
    listEl.querySelectorAll('.room-card').forEach(function (card) {
      var r = shown[Number(card.dataset.idx)];
      // Bấm cả thẻ (trừ nút Đặt phòng) → mở khung xem phòng
      card.addEventListener('click', function (e) {
        if (e.target.closest('.room-book-btn')) return;
        openModal(r);
      });
      card.addEventListener('keydown', function (e) {
        if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openModal(r); }
      });
    });

    // Nút Xem chi tiết: mở thẳng khung xem ảnh phòng
    listEl.querySelectorAll('.room-detail-btn').forEach(function (btn) {
      btn.addEventListener('click', function (e) {
        e.preventDefault();
        e.stopPropagation();
        openModal(shown[Number(btn.closest('.room-card').dataset.idx)]);
      });
    });

    listEl.querySelectorAll('.room-book-btn').forEach(function (btn) {
      btn.addEventListener('click', function (e) {
        e.preventDefault();
        e.stopPropagation();
        var card = btn.closest('.room-card');
        var rr = range();
        var msg = 'Chào Mon Fiori! Mình muốn đặt phòng ' + card.dataset.title +
          ' tại ' + card.dataset.site +
          '. Nhận ' + rr.t1 + ' ' + rr.d1 + ' - trả ' + rr.t2 + ' ' + rr.d2 +
          '. ' + guests.adult + ' người lớn' + (guests.child ? ', ' + guests.child + ' trẻ em' : '') + '.' +
          ' Nhờ chủ nhà kiểm tra phòng trống và hỗ trợ đặt giúp ạ.';
        window.open('https://zalo.me/' + ZALO + '?text=' + encodeURIComponent(msg), '_blank', 'noopener');
      });
    });
  }

  function appendCard(r) {
    r._i = shown.push(r) - 1;          // chỉ số để khung xem phòng lấy lại đúng dữ liệu
    var w = document.createElement('div');
    w.innerHTML = roomCardHtml(r);
    listEl.appendChild(w.firstChild);
  }

  function renderSearch(rooms) {
    var ok = rooms.filter(function (x) { return x.avail > 0; });
    listEl.innerHTML = '';
    shown = [];
    if (!ok.length) {
      titleEl.textContent = 'Không có phòng phù hợp';
      listEl.innerHTML = '<p class="room-empty">Không còn phòng trống đúng yêu cầu. Thử đổi ngày hoặc nhắn Zalo để chủ nhà tư vấn.</p>';
      return;
    }
    titleEl.textContent = ok.length + ' hạng phòng còn trống';
    var bySite = {};
    ok.forEach(function (r) { (bySite[r.site] = bySite[r.site] || []).push(r); });
    Object.keys(bySite).forEach(function (site) {
      var h = document.createElement('div');
      h.className = 'result-site';
      h.textContent = site;
      listEl.appendChild(h);
      bySite[site].forEach(appendCard);
    });
    bindBookButtons();
  }

  function renderSite(rooms, site) {
    listEl.innerHTML = '';
    shown = [];
    if (!rooms.length) {
      titleEl.textContent = site;
      listEl.innerHTML = '<p class="room-empty">Chưa có dữ liệu phòng cho cơ sở này.</p>';
      return;
    }
    // Phòng còn trống lên đầu, hết phòng xuống cuối — để khách thấy lựa chọn trước.
    var sorted = rooms.slice().sort(function (a, b) {
      return (b.avail || 0) - (a.avail || 0);
    });
    var free = sorted.filter(function (r) { return r.avail > 0; });
    var sold = sorted.filter(function (r) { return !(r.avail > 0); });
    titleEl.textContent = free.length
      ? site + ' · còn ' + free.reduce(function (a, r) { return a + r.avail; }, 0) + ' phòng'
      : site + ' · hết phòng';

    free.forEach(appendCard);
    if (sold.length) {
      var h = document.createElement('div');
      h.className = 'result-site';
      h.textContent = free.length ? 'Đã kín (' + sold.length + ' hạng phòng)' : 'Tất cả ' + sold.length + ' hạng phòng đã kín';
      listEl.appendChild(h);
      sold.forEach(appendCard);
    }
    bindBookButtons();
  }

  // Lọc theo số khách
  function fitGuests(r) {
    var maxA = r.maxAdult || r.adult || 0;
    var maxC = r.maxChild || r.child || 0;
    return guests.adult <= maxA && guests.child <= maxC;
  }

  function search() {
    var rr = range();
    if (searchBtn) searchBtn.disabled = true;
    setStatus('Đang tìm phòng ' + rr.t1 + ' ' + rr.d1 + ' → ' + rr.t2 + ' ' + rr.d2 + '…', 'loading');
    listEl.innerHTML = '<p class="room-empty">Đang tải…</p>';
    panelEl.classList.add('open');
    return loadAll(rr.start, rr.end).then(function (rooms) {
      var fit = rooms.filter(fitGuests);
      var ok = fit.filter(function (x) { return x.avail > 0; });
      var total = ok.reduce(function (a, x) { return a + x.avail; }, 0);
      setStatus(
        'Tìm thấy ' + ok.length + ' hạng phòng · ' + total + ' phòng trống · ' +
        guests.adult + ' người lớn' + (guests.child ? ', ' + guests.child + ' trẻ em' : ''),
        ok.length ? 'ok' : 'warn'
      );
      renderSearch(fit);
      paintBranchCounts(rooms);
      return rooms;
    }).catch(function (err) {
      setStatus('Không tải được dữ liệu KiotViet (' + err.message + '). Nhắn Zalo để chủ nhà xác nhận.', 'warn');
      listEl.innerHTML = '<p class="room-empty">Không tải được dữ liệu. Vui lòng nhắn Zalo để được xác nhận phòng trống.</p>';
    }).then(function (v) {
      if (searchBtn) searchBtn.disabled = false;
      return v;
    });
  }

  function paintBranchCounts(rooms) {
    if (!gridEl) return;
    var counts = {};
    rooms.forEach(function (x) {
      var k = x.branchId + '|' + x.site;
      counts[k] = (counts[k] || 0) + (x.avail || 0);
    });
    gridEl.querySelectorAll('.branch-card').forEach(function (card) {
      var n = counts[Number(card.dataset.branchId) + '|' + card.dataset.site] || 0;
      var el = card.querySelector('.room-count');
      if (!el) return;
      el.textContent = n > 0 ? n + ' phòng trống' : 'Hết phòng';
      el.classList.toggle('has-rooms', n > 0);
    });
  }

  function openBranch(card) {
    var rr = range();
    var bid = Number(card.dataset.branchId);
    var site = card.dataset.site;
    listEl.innerHTML = '<p class="room-empty">Đang tải…</p>';
    panelEl.classList.add('open');
    setTimeout(function () { panelEl.scrollIntoView({ behavior: 'smooth', block: 'center' }); }, 80);
    loadBranch(bid, rr.start, rr.end).then(function (rooms) {
      renderSite(rooms.filter(function (x) { return x.site === site; }), site);
    }).catch(function () {
      listEl.innerHTML = '<p class="room-empty">Không tải được dữ liệu phòng. Vui lòng nhắn Zalo để được xác nhận.</p>';
    });
  }

  // ---------- Khởi tạo ----------
  function init() {
    document.querySelectorAll('.branch-card').forEach(function (card) {
      card.addEventListener('click', function () { openBranch(card); });
    });

    document.querySelectorAll('.search-tabs button').forEach(function (b) {
      b.addEventListener('click', function () {
        document.querySelectorAll('.search-tabs button').forEach(function (x) {
          x.classList.remove('active'); x.setAttribute('aria-selected', 'false');
        });
        b.classList.add('active'); b.setAttribute('aria-selected', 'true');
        applyMode(b.dataset.mode);
      });
    });

    document.querySelectorAll('.stepper button').forEach(function (b) {
      b.addEventListener('click', function () {
        var k = b.dataset.step, d = Number(b.dataset.delta);
        var min = k === 'adult' ? 1 : 0;
        guests[k] = Math.max(min, Math.min(k === 'adult' ? 8 : 4, guests[k] + d));
        document.getElementById(k + 'Val').textContent = guests[k];
      });
    });

    [dateIn, dateOut, timeIn, timeOut].forEach(function (el) {
      if (el) el.addEventListener('change', updateNightLabel);
    });

    if (form) form.addEventListener('submit', function (e) { e.preventDefault(); search(); });

    // Đóng khung xem phòng: nút X, bấm nền, phím Esc
    if (modal) {
      document.getElementById('modalClose').addEventListener('click', closeModal);
      modal.querySelectorAll('[data-close]').forEach(function (b) {
        b.addEventListener('click', closeModal);
      });
      document.addEventListener('keydown', function (e) {
        if (modal.hidden || !mRoom) return;
        if (e.key === 'Escape') { closeModal(); return; }
        if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
        var total = (mRoom.images && mRoom.images.length) || 0;
        if (total < 2) return;
        mSlide = (mSlide + (e.key === 'ArrowRight' ? 1 : -1) + total) % total;
        paintSlide(mRoom);
      });
    }

    applyMode('day');
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();

