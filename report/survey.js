'use strict';
/* 실측 올리기 · 정리 — 2026-12-17
 *  폰  : 사진 한꺼번에 → 찍은 시각 순 → 드라이브 01.실측/02.사진/원본/YYMMDD/  (분류·메모 안 물음)
 *  PC  : 공간 만들기 → 사진 나누기(폴더에 끌어 넣기) → 공간별 사진 옆에서 메모 → 반영하기
 *  서버: dasifill-opensite/SurveyOrg.gs
 *
 *  계측: 주소 끝 &mock=1 이면 가짜 사진 30장으로 서버 없이 돕니다.
 *        콘솔에 실측기록() — 이 화면이 서버를 부른 기록(동작·걸린 시간·결과).
 */
var API = 'https://script.google.com/macros/s/AKfycbym4-GzQSpHY9yEK7nm6NGbXRf1AIZve1-TmeiZsL7PPbU6qllWhdDzGphpLROHsw/exec';
var VER = '2026-12-17n';
var Q = new URLSearchParams(location.search);
var MOCK = Q.get('mock') === '1';
var $ = function (id) { return document.getElementById(id); };
var 기록 = [];
function 실측기록() { console.table(기록.slice(-40)); return 기록.slice(-40); }

// 종류 = 어디로 가는지 (1차). 옵션 = 그 안의 꼬리표 (2차, 노션처럼 만들어 쓰고 서버에 남음)
var TYPES = ['알고 계셔야 할 것', '정해야 할 것', '할 일', '치수', '설비 위치'];
// 저장 값(왼쪽)은 그대로 두고 보이는 이름만 바꿉니다 (12/17 대표 A안) — 이미 적은 메모·서버와 맞추려고
var LABEL = { '알고 계셔야 할 것': '고객 안내', '정해야 할 것': '고객과 결정', '할 일': '우리 할 일', '치수': '치수', '설비 위치': '설비 위치' };
function lab(t) { return LABEL[t] || t; }
// 어디로 가는지 — [실측 사진, 운영 페이지, 보고서]
var GOES = {
  '알고 계셔야 할 것': [1, 0, 1], '정해야 할 것': [2, 1, 1], '할 일': [0, 1, 1], '치수': [0, 1, 1], '설비 위치': [1, 1, 1]
};
var DEST = {
  '알고 계셔야 할 것': '실측 사진에 표기 · 보고서에 들어감',
  '정해야 할 것': '실측 사진에 ⚠️ 표기 · 운영 페이지에 체크로 · 보고서에 들어감',
  '할 일': '운영 페이지에 체크로 · 보고서에 들어감 · 고객에겐 안 보임',
  '치수': '운영 페이지 치수 표에 · 보고서에 들어감 · 고객에겐 안 보임',
  '설비 위치': '실측 사진에 표기 · 운영 페이지 표에 · 보고서에 들어감'
};
var SEED_TAGS = ['철거비 영향', '이동 여부 확인', '자재 확인', '하자·누수 흔적'];
// 마무리 — 집 전체 메모는 공간 이름 「공통」 으로 같은 메모 목록에 둡니다 (내용이 한 곳에만 있게)
var COMMON = '공통';
var COMMON_TAGS = ['단열', '확장', '샷시', '난방·배관', '전기', '층간소음', '관리규약·공사시간'];
var EXTRA_SPACES = ['드레스룸', '대피공간', '주방 발코니', '세탁실', '복도', '침실 3', '분전함 통신함', '실외기실', '기타'];

var S = {
  site: Q.get('site') || '', siteName: '', date: Q.get('date') || '', mode: '',
  photos: [], doc: null, step: 1, sel: [], anchor: null, filter: 'unsorted', open: null, fsel: [],
  cur: null, idx: 0, phrases: [], tags: SEED_TAGS.slice(), curType: '알고 계셔야 할 것', curTag: '', curWhole: false, menuFor: null, menuCtx: 'memo', cType: '알고 계셔야 할 것', cTag: '', defaultSpaces: [], lastSpaces: [], surveys: [], photoRoot: ''
};

// ═════════ 서버 ═════════
function api(action, data, wait) {
  var t = Date.now();
  if (MOCK) return mockApi(action, data).then(function (r) { 기록.push({ 동작: action, ms: Date.now() - t, 결과: r.ok ? 'ok' : r.error }); return r; });
  var ctl = new AbortController();
  var timer = setTimeout(function () { ctl.abort(); }, wait || 90000);
  return fetch(API, {
    method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, signal: ctl.signal,
    body: JSON.stringify({ action: action, key: localStorage.getItem('dsf_key') || '', data: data || {} })
  }).then(function (r) { return r.json(); }).then(function (r) {
    기록.push({ 동작: action, ms: Date.now() - t, 결과: r.ok ? 'ok' : r.error });
    if (r.error === 'unauthorized') { localStorage.removeItem('dsf_key'); throw new Error('접속키가 맞지 않습니다'); }
    if (!r.ok) throw new Error(String(r.error || '처리하지 못했습니다').replace(/^Error:\s*/, ''));
    return r;
  }).catch(function (e) {
    기록.push({ 동작: action, ms: Date.now() - t, 결과: '실패 ' + e.message });
    if (e.name === 'AbortError') throw new Error('서버가 답을 늦게 줍니다. 잠시 뒤 다시 해 주세요');
    if (e instanceof TypeError) throw new Error('인터넷 연결을 확인해 주세요');
    throw e;
  }).finally(function () { clearTimeout(timer); });
}
function thumb(id, w) {
  if (MOCK) return mockThumb(id);
  return 'https://drive.google.com/thumbnail?id=' + encodeURIComponent(id) + '&sz=w' + (w || 400);
}

// ═════════ 공통 ═════════
var ICON = {
  check: '<svg class="ic" viewBox="0 0 24 24"><path d="M20 6 9 17l-5-5"/></svg>',
  x: '<svg class="ic" viewBox="0 0 24 24"><path d="M18 6 6 18"/><path d="m6 6 12 12"/></svg>',
  grip: '<svg class="ic" viewBox="0 0 24 24"><circle cx="9" cy="6" r=".9"/><circle cx="9" cy="12" r=".9"/><circle cx="9" cy="18" r=".9"/><circle cx="15" cy="6" r=".9"/><circle cx="15" cy="12" r=".9"/><circle cx="15" cy="18" r=".9"/></svg>',
  right: '<svg class="ic" viewBox="0 0 24 24"><path d="m9 18 6-6-6-6"/></svg>',
  left: '<svg class="ic" viewBox="0 0 24 24"><path d="m15 18-6-6 6-6"/></svg>',
  out: '<svg class="ic" viewBox="0 0 24 24"><path d="M7 7h10v10"/><path d="M7 17 17 7"/></svg>',
  alert: '<svg class="ic bad" viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M12 8v4"/><path d="M12 16h.01"/></svg>'
};
function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
function p2(n) { return ('0' + n).slice(-2); }
function today() { var d = new Date(); return d.getFullYear() + '-' + p2(d.getMonth() + 1) + '-' + p2(d.getDate()); }
function md(date) { return Number(date.slice(5, 7)) + '월 ' + Number(date.slice(8, 10)) + '일'; }
function toast(m) { var t = $('toast'); t.textContent = m; t.classList.add('show'); clearTimeout(toast.t); toast.t = setTimeout(function () { t.classList.remove('show'); }, 2600); }
function wide() { return window.matchMedia('(min-width:1100px)').matches; }
function setUrl() {
  var u = new URLSearchParams(); u.set('site', S.site); u.set('mode', S.mode); if (S.date && S.mode === 'organize') u.set('date', S.date); if (MOCK) u.set('mock', '1');
  history.replaceState(null, '', '?' + u.toString());
}
function show(view) { ['vUpload', 'vOrg', 'vMsg'].forEach(function (v) { $(v).classList.toggle('hide', v !== view); }); }
function message(html) { show('vMsg'); $('msgBox').innerHTML = html; }

// ═════════ 시작 ═════════
function init() {
  if (!/^[a-f0-9-]{32,36}$/i.test(S.site) && !MOCK) {
    message('<h1>현장을 먼저 고르세요</h1><p>현장 보고 앱에서 현장을 고른 뒤 「실측 올리기 · 정리」로 들어와 주세요.</p><p style="margin-top:16px"><a class="primary" style="display:inline-flex;align-items:center" href="./index.html">현장 보고 열기</a></p>');
    return;
  }
  if (!localStorage.getItem('dsf_key') && !MOCK) {
    message('<h1>접속키</h1><p>현장 보고 앱과 같은 접속키를 넣어 주세요.</p><input id="keyIn" type="password" autocomplete="current-password"><button class="primary" id="keyGo">접속</button>');
    $('keyGo').onclick = function () { var k = $('keyIn').value.trim(); if (k) { localStorage.setItem('dsf_key', k); init(); } };
    return;
  }
  S.mode = Q.get('mode') || (wide() ? 'organize' : 'upload');
  $('navUp').onclick = function () { go('upload'); };
  $('navOrg').onclick = function () { go('organize'); };
  $('backBtn').onclick = function () {
    if (S.mode === 'organize' && !wide()) go('upload');
    else location.href = './index.html';
  };
  // 목록(3~5초)을 기다리지 않고 바로 엽니다 — 올리기 화면은 목록이 필요 없고,
  // 정리 화면은 지난번에 연 날짜를 먼저 엽니다 (12/17 「앱 켜는데 오래 걸린다」)
  if (!S.date) S.date = localStorage.getItem('dsf_survey_last:' + S.site) || '';
  if (S.mode === 'upload' || S.date) { go(S.mode); loadList(); }
  else loadList().then(function () { go(S.mode); });
}

function loadList() {
  return api('surveyOrgList', { sitePageId: S.site }, 45000).then(function (r) {
    S.siteName = (r.siteName || '').replace(/\s*PROJECT\s*$/, '');
    S.surveys = r.surveys || []; S.listed = true;
    S.photoRoot = r.photoRoot || '';
    $('sideSite').textContent = S.siteName; $('crumbSite').textContent = S.siteName;
    document.title = '실측 · ' + S.siteName;
    drawLists();
  }).catch(function (e) {
    $('sideDates').innerHTML = $('upList').innerHTML = '<div class="muted">' + esc(e.message) + '</div>';
  });
}
function drawLists() {
  var rows = S.surveys.map(function (s) {
    return { date: s.date, html: '<b>' + md(s.date) + '</b><span>' + s.photos + '장 · ' + esc(s.status) + '</span>' };
  });
  $('sideDates').innerHTML = rows.length ? rows.map(function (r) {
    return '<a data-date="' + r.date + '" class="' + (S.mode === 'organize' && r.date === S.date ? 'on' : '') + '">' + r.html + '</a>';
  }).join('') : '<div class="muted">' + (S.listed ? '아직 올린 실측이 없습니다' : '불러오는 중') + '</div>';
  $('upList').innerHTML = rows.length ? S.surveys.map(function (s) {
    return '<a data-date="' + s.date + '"><b>' + md(s.date) + '</b><span>사진 ' + s.photos + '장</span><em>' + esc(s.status) + '</em>' + ICON.right + '</a>';
  }).join('') : '<div class="muted">' + (S.listed ? '아직 올린 실측이 없습니다' : '불러오는 중') + '</div>';
  [$('sideDates'), $('upList')].forEach(function (el) {
    el.onclick = function (e) { var a = e.target.closest('[data-date]'); if (a) { S.date = a.dataset.date; go('organize'); } };
  });
}
function go(mode) {
  S.mode = mode;
  $('navUp').classList.toggle('on', mode === 'upload');
  $('navOrg').classList.toggle('on', mode === 'organize');
  $('crumbHere').textContent = mode === 'upload' ? '실측 올리기' : '실측 정리';
  if (mode === 'upload') { setUrl(); drawLists(); show('vUpload'); upReset(); return; }
  if (!S.date) S.date = S.surveys.length ? S.surveys[0].date : '';
  if (!S.date) { message('<h1>올린 실측이 없습니다</h1><p>먼저 폰에서 「실측 올리기」로 사진을 올려 주세요.</p>'); setUrl(); return; }
  setUrl(); drawLists(); orgLoad();
}

// ═════════════════════════════════════════
//  실측 올리기 (폰)
// ═════════════════════════════════════════
var UP = { items: [], folderId: '', existing: [], failed: [] };
function upReset() {
  UP = { items: [], folderId: '', existing: [], failed: [] };
  var m = null; try { m = JSON.parse(localStorage.getItem('dsf_upmark:' + S.site) || 'null'); } catch (e) { }
  var warn = $('upWarn');
  if (m && m.state !== 'done' && Date.now() - m.at < 3 * 864e5) {
    warn.textContent = '지난번 올리기가 ' + m.total + '장 중 ' + m.done + '장에서 멈췄습니다. 같은 사진을 다시 고르시면 이미 올라간 사진은 건너뜁니다.';
    warn.classList.remove('hide');
    if (m.state === 'run') upLog({ total: m.total, done: m.done, failed: m.total - m.done, err: '화면이 중간에 닫히거나 다시 열림', date2: m.date });
    m.state = 'seen'; try { localStorage.setItem('dsf_upmark:' + S.site, JSON.stringify(m)); } catch (e) { }
  } else warn.classList.add('hide');
  $('upPick').classList.remove('hide'); $('upSel').classList.add('hide'); $('upRun').classList.add('hide'); $('upDone').classList.add('hide');
  $('upInput').value = '';
}
$('upInput').addEventListener('change', function () {
  var files = Array.prototype.slice.call(this.files || []).filter(function (f) { return /^image\//.test(f.type) || /\.(heic|jpe?g|png)$/i.test(f.name); });
  if (!files.length) return;
  $('upPick').classList.add('hide'); $('upSel').classList.remove('hide');
  $('upGrid').innerHTML = '<div class="muted">찍은 시각을 읽는 중…</div>';
  Promise.all(files.map(function (f) {
    return readExifTime(f).then(function (t) {
      var d = t || new Date(f.lastModified || Date.now());
      return { file: f, time: d, exif: !!t, on: true, url: '' };
    });
  })).then(function (items) {
    items.sort(function (a, b) { return a.time - b.time; });
    UP.items = items;
    // 실측 날짜 = 사진들이 가장 많이 찍힌 날 (다음 날 올려도 그날로)
    var cnt = {}; items.forEach(function (x) { var k = dstr(x.time); cnt[k] = (cnt[k] || 0) + 1; });
    var best = Object.keys(cnt).sort(function (a, b) { return cnt[b] - cnt[a]; })[0] || today();
    $('upDate').value = best;
    upDraw();
    thumbQueue(items.slice());
  });
});
// 폰은 원본(1,200만 화소)을 여러 장 그리면 메모리가 넘쳐 탭이 조용히 다시 열립니다 (12/17 상록 — 폴더만 생기고 0장).
// 미리보기는 240px 로 줄인 것을 한 장씩 만들어 씁니다.
function thumbQueue(list) {
  var x = list.shift(); if (!x) return;
  smallPic(x.file, 240, 0.7).then(function (u) {
    x.url = u || '';
    var el = $('upGrid').querySelector('[data-i="' + UP.items.indexOf(x) + '"] img');
    if (el && u) el.src = u;
    setTimeout(function () { thumbQueue(list); }, 0);
  });
}
function smallPic(file, side, q) {
  return new Promise(function (done) {
    var ended = false, fin = function (v) { if (!ended) { ended = true; done(v); } };
    var timer = setTimeout(function () { fin(''); }, 8000);
    var url = URL.createObjectURL(file), img = new Image();
    img.onload = function () {
      try {
        var w = img.naturalWidth, h = img.naturalHeight, k = Math.min(1, side / Math.min(w, h));
        var c = document.createElement('canvas'); c.width = Math.round(w * k); c.height = Math.round(h * k);
        c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
        var out = c.toDataURL('image/jpeg', q);
        c.width = c.height = 0; img.src = ''; URL.revokeObjectURL(url); clearTimeout(timer); fin(out);
      } catch (e) { URL.revokeObjectURL(url); clearTimeout(timer); fin(''); }
    };
    img.onerror = function () { URL.revokeObjectURL(url); clearTimeout(timer); fin(''); };
    img.src = url;
  });
}
function dstr(d) { return d.getFullYear() + '-' + p2(d.getMonth() + 1) + '-' + p2(d.getDate()); }
function hms(d) { return p2(d.getHours()) + p2(d.getMinutes()) + p2(d.getSeconds()); }
function upDraw() {
  $('upGrid').innerHTML = UP.items.map(function (x, i) {
    return '<div class="ph' + (x.on ? '' : ' off') + '" data-i="' + i + '"><img src="' + (x.url || 'data:image/gif;base64,R0lGODlhAQABAAAAACwAAAAAAQABAAA=') + '" alt=""><span class="tm">' +
      p2(x.time.getHours()) + ':' + p2(x.time.getMinutes()) + '</span><span class="ck">' + ICON.check + '</span></div>';
  }).join('');
  upCount();
}
function upCount() {
  var on = UP.items.filter(function (x) { return x.on; });
  $('upCount').textContent = on.length + '장';
  $('upRange').textContent = on.length ? p2(on[0].time.getHours()) + ':' + p2(on[0].time.getMinutes()) + ' – ' +
    p2(on[on.length - 1].time.getHours()) + ':' + p2(on[on.length - 1].time.getMinutes()) + ' 촬영' : '';
  $('upGo').textContent = on.length + '장 올리기';
  $('upGo').disabled = !on.length;
}
$('upGrid').addEventListener('click', function (e) {
  var el = e.target.closest('.ph'); if (!el) return;
  var x = UP.items[+el.dataset.i]; x.on = !x.on; el.classList.toggle('off', !x.on); upCount();
});
$('upGo').onclick = function () {
  var date = $('upDate').value || today();
  var list = UP.items.filter(function (x) { return x.on; });
  list.forEach(function (x) { x.name = hms(x.time) + '_' + x.file.name.replace(/\.(heic|heif|png)$/i, '.jpg'); });
  $('upSel').classList.add('hide'); $('upRun').classList.remove('hide'); $('upRetry').classList.add('hide');
  $('upRunTxt').textContent = '준비 중'; $('upRunSub').textContent = '화면을 닫지 말아 주세요';
  api('surveyUploadStart', { sitePageId: S.site, date: date }, 60000).then(function (r) {
    UP.folderId = r.folderId; UP.existing = r.existing || []; UP.date = date;
    return upRun(list);
  }).catch(function (e) { $('upRunTxt').textContent = '시작하지 못했습니다'; $('upRunSub').textContent = e.message; $('upRetry').classList.remove('hide'); UP.failed = list; });
};
$('upRetry').onclick = function () {
  var list = UP.failed.slice();
  if (!UP.folderId) { $('upSel').classList.remove('hide'); $('upRun').classList.add('hide'); return; }
  $('upRetry').classList.add('hide'); upRun(list);
};
function upRun(list) {
  var total = list.length, done = 0, skipped = 0;
  UP.failed = []; UP.lastErr = '';
  var lock = null;
  try { if (navigator.wakeLock) navigator.wakeLock.request('screen').then(function (l) { lock = l; }).catch(function () { }); } catch (e) { }
  function mark(state) { try { localStorage.setItem('dsf_upmark:' + S.site, JSON.stringify({ date: UP.date, total: total, done: done, state: state, at: Date.now() })); } catch (e) { } }
  mark('run');
  var queue = list.slice();
  function tick() {
    $('upBar').style.width = (total ? (done / total) * 100 : 100) + '%';
    $('upRunTxt').textContent = done + ' / ' + total + '장';
    mark('run');
  }
  tick();
  function worker() {
    var x = queue.shift();
    if (!x) return Promise.resolve();
    if (UP.existing.indexOf(x.name) >= 0) { done++; skipped++; tick(); return worker(); }
    return upOne(x, 3).then(function (ok) { if (ok) done++; else UP.failed.push(x); tick(); return worker(); });
  }
  var n = wide() ? 2 : 1;                           // 폰은 한 장씩 (메모리)
  var ws = []; for (var k = 0; k < n; k++) ws.push(worker());
  return Promise.all(ws).then(function () {
    try { if (lock) lock.release(); } catch (e) { }
    upLog({ total: total, done: done, skipped: skipped, failed: UP.failed.length, err: UP.lastErr });
    loadList();
    if (UP.failed.length) {
      mark('failed');
      $('upRunTxt').textContent = done + ' / ' + total + '장 올림';
      $('upRunSub').textContent = UP.failed.length + '장을 못 올렸습니다 — ' + (UP.lastErr || '까닭 모름') + '. 다시 누르면 올라간 사진은 건너뜁니다';
      $('upRetry').classList.remove('hide');
      return;
    }
    mark('done');
    $('upRun').classList.add('hide'); $('upDone').classList.remove('hide');
    $('upDoneTxt').textContent = md(UP.date) + ' 실측 사진 ' + total + '장을 올렸습니다' + (skipped ? ' (이미 있던 ' + skipped + '장 건너뜀)' : '');
  });
}
function upOne(x, tries) {
  return shrink(x.file).then(fileToBase64).then(function (b64) {
    return api('surveyUpload', { sitePageId: S.site, folderId: UP.folderId, filename: x.name, base64: b64 }, 120000);
  }).then(function () { UP.existing.push(x.name); return true; }).catch(function (e) {
    UP.lastErr = String(e && e.message || e).slice(0, 120);
    $('upRunSub').textContent = '다시 시도 중 — ' + UP.lastErr;
    return tries > 1 ? upOne(x, tries - 1) : false;
  });
}
function upLog(r) {
  r.date = UP.date; r.ua = navigator.userAgent.slice(0, 120); r.ver = VER;
  api('surveyUploadLog', { sitePageId: S.site, r: r }, 30000).catch(function () { });
}
function shrink(file) {
  // 긴 변 3000px · 품질 .85 (보고앱과 같음). 못 줄이면 원본 그대로 — 사진을 잃는 것보다 느린 게 낫습니다
  return new Promise(function (done) {
    var ended = false, fin = function (b) { if (!ended) { ended = true; done(b); } };
    var timer = setTimeout(function () { fin(file); }, 8000);
    try {
      var url = URL.createObjectURL(file), img = new Image();
      img.onload = function () {
        try {
          var w = img.naturalWidth, h = img.naturalHeight, k = 3000 / Math.max(w, h);
          if (!w || !h || k >= 1) { clearTimeout(timer); URL.revokeObjectURL(url); return fin(file); }
          var c = document.createElement('canvas'); c.width = Math.round(w * k); c.height = Math.round(h * k);
          c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
          c.toBlob(function (b) { clearTimeout(timer); URL.revokeObjectURL(url); c.width = c.height = 0; img.src = ''; fin(b && b.size && b.size < file.size ? b : file); }, 'image/jpeg', 0.85);
        } catch (e) { clearTimeout(timer); fin(file); }
      };
      img.onerror = function () { clearTimeout(timer); fin(file); };
      img.src = url;
    } catch (e) { clearTimeout(timer); fin(file); }
  });
}
function fileToBase64(b) {
  return new Promise(function (res, rej) { var fr = new FileReader(); fr.onload = function () { res(String(fr.result).split(',')[1] || ''); }; fr.onerror = rej; fr.readAsDataURL(b); });
}
// JPEG EXIF 의 DateTimeOriginal(촬영 시각). 못 읽으면 null → 파일 수정 시각으로
function readExifTime(file) {
  return new Promise(function (res) {
    var fr = new FileReader();
    fr.onload = function () {
      try {
        var v = new DataView(fr.result);
        if (v.getUint16(0) !== 0xFFD8) return res(null);
        var o = 2;
        while (o < v.byteLength - 4) {
          var mk = v.getUint16(o), len = v.getUint16(o + 2);
          if (mk === 0xFFE1 && v.getUint32(o + 4) === 0x45786966) return res(tiffTime(v, o + 10));
          if ((mk & 0xFF00) !== 0xFF00) break;
          o += 2 + len;
        }
      } catch (e) { }
      res(null);
    };
    fr.onerror = function () { res(null); };
    fr.readAsArrayBuffer(file.slice(0, 256 * 1024));
  });
}
function tiffTime(v, t) {
  var le = v.getUint16(t) === 0x4949;
  var u16 = function (p) { return v.getUint16(t + p, le); }, u32 = function (p) { return v.getUint32(t + p, le); };
  function find(ifd, tag) {
    var n = u16(ifd);
    for (var i = 0; i < n; i++) { var e = ifd + 2 + i * 12; if (u16(e) === tag) return e; }
    return -1;
  }
  var ifd0 = u32(4), ex = find(ifd0, 0x8769), str = null;
  var readStr = function (e) { var off = u32(e + 8), s = ''; for (var i = 0; i < 19; i++) s += String.fromCharCode(v.getUint8(t + off + i)); return s; };
  if (ex >= 0) { var sub = u32(ex + 8), e2 = find(sub, 0x9003); if (e2 >= 0) str = readStr(e2); }
  if (!str) { var e0 = find(ifd0, 0x0132); if (e0 >= 0) str = readStr(e0); }
  var m = str && str.match(/^(\d{4}):(\d{2}):(\d{2}) (\d{2}):(\d{2}):(\d{2})/);
  return m ? new Date(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6]) : null;
}

// ═════════════════════════════════════════
//  실측 정리 (PC)
// ═════════════════════════════════════════
function orgLoad() {
  show('vOrg');
  $('orgTitle').textContent = md(S.date) + ' 실측'; $('orgSub').textContent = '불러오는 중…';
  ['s1', 's2', 's3', 's4'].forEach(function (s) { $(s).classList.add('hide'); });
  api('surveyLoad', { sitePageId: S.site, date: S.date }, 60000).then(function (r) {
    S.photos = r.photos || [];
    if (r.siteName && !S.siteName) { S.siteName = r.siteName.replace(/\s*PROJECT\s*$/, ''); $('sideSite').textContent = $('crumbSite').textContent = S.siteName; }
    try { localStorage.setItem('dsf_survey_last:' + S.site, S.date); } catch (e) { }
    S.phrases = r.phrases || [];
    if (r.tags && r.tags.length) S.tags = r.tags;
    S.defaultSpaces = r.defaultSpaces || [];
    S.lastSpaces = r.lastSpaces || [];
    S.photoRoot = r.photoRoot || S.photoRoot;
    var local = null;
    try { local = JSON.parse(localStorage.getItem(lsKey()) || 'null'); } catch (e) { }
    var doc = r.doc;
    // 서버에 못 보낸 변경이 기기에 남아 있으면 그걸 씁니다
    if (local && local.unsent && (!doc || (local.savedAt || '') >= (doc.savedAt || ''))) { doc = local; toast('저장하지 못했던 변경을 이어서 엽니다'); }
    if (!doc) doc = { spaces: S.defaultSpaces.map(function (n) { return { name: n, photoIds: [] }; }), notes: [], status: '정리 중' };
    var ids = {}; S.photos.forEach(function (p) { ids[p.id] = true; });
    doc.spaces = (doc.spaces || []).map(function (s) { return { name: s.name, photoIds: (s.photoIds || []).filter(function (id) { return ids[id]; }) }; });
    doc.notes = doc.notes || [];
    doc.photos = S.photos;
    S.doc = doc; S.sel = []; S.open = null; S.fsel = [];
    var first = !r.doc;
    S.step = first ? 1 : (sortedCount() < S.photos.length ? 2 : 3);
    S.cur = null;
    if (first) save();
    orgDraw();
  }).catch(function (e) { $('orgSub').textContent = e.message; });
}
function lsKey() { return 'dsf_survey:' + S.site + ':' + S.date; }

// 저장 — 바뀌면 1.2초 뒤 한 번. 실패하면 기기에 남겨 다음에 다시
var saveTimer = null, saving = false, again = false;
function touch() { S.doc.status = S.doc.status === '반영함' ? '정리 중' : (S.doc.status || '정리 중'); localBackup(true); $('savedAt').textContent = '저장 대기'; clearTimeout(saveTimer); saveTimer = setTimeout(save, 1200); counts(); }
function localBackup(unsent) { try { var d = JSON.parse(JSON.stringify(S.doc)); d.unsent = unsent; d.savedAt = d.savedAt || ''; localStorage.setItem(lsKey(), JSON.stringify(d)); } catch (e) { } }
function save() {
  if (saving) { again = true; return Promise.resolve(); }
  saving = true; $('savedAt').textContent = '저장 중…';
  var body = JSON.parse(JSON.stringify(S.doc)); delete body.unsent;
  return api('surveySave', { sitePageId: S.site, date: S.date, doc: body }, 60000).then(function (r) {
    S.doc.savedAt = r.savedAt; localBackup(false);
    $('savedAt').textContent = '저장됨 ' + r.savedAt.slice(11, 16);
  }).catch(function (e) {
    $('savedAt').textContent = '저장 못함 · 이 기기에 보관';
    toast('저장하지 못했습니다 — ' + e.message);
  }).finally(function () { saving = false; if (again) { again = false; save(); } });
}
window.addEventListener('beforeunload', function (e) { if (saving || saveTimer && $('savedAt').textContent === '저장 대기') { e.preventDefault(); e.returnValue = ''; } });

function spaceOf(id) { var s = S.doc.spaces.filter(function (x) { return x.photoIds.indexOf(id) >= 0; })[0]; return s ? s.name : ''; }
function sortedCount() { var n = 0; S.doc && S.doc.spaces.forEach(function (s) { n += s.photoIds.length; }); return n; }
function notesOf(name) {
  var l = S.doc.notes.filter(function (n) { return n.space === name; });
  return l.filter(function (n) { return !n.photoId; }).concat(l.filter(function (n) { return n.photoId; }));   // 공간 전체 메모가 맨 위
}
function photoIdx(id) { for (var i = 0; i < S.photos.length; i++) if (S.photos[i].id === id) return i; return -1; }

function counts() {
  var d = S.doc, sp = d.spaces.length, sorted = sortedCount();
  var withPh = d.spaces.filter(function (s) { return s.photoIds.length; });
  var noted = withPh.filter(function (s) { return notesOf(s.name).length; }).length;
  $('c1').textContent = sp; $('c2').textContent = sorted + '/' + S.photos.length; $('c3').textContent = noted + '/' + withPh.length;
  var t = S.photos.filter(function (p) { return p.time; });
  $('orgSub').textContent = S.siteName + ' · 사진 ' + S.photos.length + '장' + (t.length ? ' · ' + t[0].time.slice(0, 5) + '–' + t[t.length - 1].time.slice(0, 5) + ' 촬영' : '') +
    (d.status === '반영함' ? ' · 반영함' : '');
  var dec = d.notes.filter(function (n) { return n.type === '정해야 할 것' && String(n.text || '').trim(); });
  $('c4').textContent = dec.length ? dec.filter(function (n) { return n.ask; }).length + '/' + dec.length : '';
  $('nextBtn').textContent = S.step < 4 ? '다음 단계' : (d.status === '반영함' ? '다시 반영하기' : '반영하기');
  if ($('fU')) { $('fU').textContent = S.photos.length - sorted; $('fA').textContent = S.photos.length; }
}
function orgDraw() {
  ['s1', 's2', 's3', 's4'].forEach(function (s, i) { $(s).classList.toggle('hide', S.step !== i + 1); });
  Array.prototype.forEach.call($('steps').children, function (b) { b.classList.toggle('on', +b.dataset.step === S.step); });
  counts();
  if (S.step === 1) draw1();
  if (S.step === 2) draw2();
  if (S.step === 3) draw3();
  if (S.step === 4) draw4();
}
$('steps').onclick = function (e) { var b = e.target.closest('button'); if (b) { S.step = +b.dataset.step; orgDraw(); } };
$('nextBtn').onclick = function () { if (S.step < 4) { S.step++; orgDraw(); } else openApply(); };

// ── 1. 공간 ──
function draw1() {
  $('spaceList').innerHTML = S.doc.spaces.map(function (s, i) {
    return '<li draggable="true" data-i="' + i + '"><span class="grip">' + ICON.grip + '</span><span class="nm">' + esc(s.name) + '</span>' +
      '<span class="ct">' + (s.photoIds.length ? s.photoIds.length + '장' : '') + '</span><button class="del" data-del="' + i + '" aria-label="지우기">' + ICON.x + '</button></li>';
  }).join('');
  var t = S.photos.filter(function (p) { return p.time; });
  $('iTime').textContent = t.length ? t[0].time.slice(0, 5) + ' – ' + t[t.length - 1].time.slice(0, 5) : '—';
  $('iPhotos').textContent = S.photos.length + '장';
  $('iSpaces').textContent = S.doc.spaces.length + '곳';
  $('startList').value = '';
  $('startList').querySelector('[value=last]').disabled = !S.lastSpaces.length;
}
$('spaceList').addEventListener('click', function (e) {
  var d = e.target.closest('[data-del]'); if (!d) return;
  var s = S.doc.spaces[+d.dataset.del];
  var n = notesOf(s.name).length;
  if ((s.photoIds.length || n) && !confirm('「' + s.name + '」에 사진 ' + s.photoIds.length + '장' + (n ? '과 메모 ' + n + '줄' : '') + '이 있습니다. 지우면 사진은 안 나눈 쪽으로 돌아갑니다' + (n ? ' (메모는 「기타」로)' : '') + '. 지울까요?')) return;
  S.doc.notes.forEach(function (x) { if (x.space === s.name) x.space = '기타'; });
  S.doc.spaces.splice(+d.dataset.del, 1);
  if (n && !S.doc.spaces.some(function (x) { return x.name === '기타'; })) S.doc.spaces.push({ name: '기타', photoIds: [] });
  touch(); draw1();
});
var dragI = null;
$('spaceList').addEventListener('dragstart', function (e) { var li = e.target.closest('li'); if (!li) return; dragI = +li.dataset.i; li.classList.add('dragging'); e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', 'space'); });
$('spaceList').addEventListener('dragover', function (e) {
  if (dragI === null) return; e.preventDefault();
  var li = e.target.closest('li');
  Array.prototype.forEach.call(this.children, function (x) { x.classList.remove('before'); });
  if (li) li.classList.add('before');
});
$('spaceList').addEventListener('dragend', function () { dragI = null; draw1(); });
$('spaceList').addEventListener('drop', function (e) {
  e.preventDefault(); if (dragI === null) return;
  var li = e.target.closest('li'), to = li ? +li.dataset.i : S.doc.spaces.length;
  var item = S.doc.spaces.splice(dragI, 1)[0];
  if (to > dragI) to--;
  S.doc.spaces.splice(to, 0, item); dragI = null; touch(); draw1();
});
$('startList').onchange = function () {
  var v = this.value; if (!v) return;
  var names = v === 'default' ? S.defaultSpaces : v === 'last' ? S.lastSpaces : [];
  var had = S.doc.spaces.filter(function (s) { return s.photoIds.length || notesOf(s.name).length; });
  if (had.length && !confirm('지금 목록을 바꿉니다. 사진이나 메모가 든 공간(' + had.map(function (s) { return s.name; }).join(', ') + ')은 남겨 둡니다.')) { this.value = ''; return; }
  var keep = {}; had.forEach(function (s) { keep[s.name] = s; });
  var out = names.map(function (n) { var k = keep[n]; delete keep[n]; return k || { name: n, photoIds: [] }; });
  Object.keys(keep).forEach(function (n) { out.push(keep[n]); });
  S.doc.spaces = out; touch(); draw1();
};
// 공간 추가 + 자동완성
var popI = -1;
function spaceSugs() {
  var q = $('spaceAdd').value.trim(); if (!q) return [];
  var have = S.doc.spaces.map(function (s) { return s.name; });
  var pool = S.defaultSpaces.concat(EXTRA_SPACES, S.lastSpaces).filter(function (n, i, a) { return a.indexOf(n) === i && have.indexOf(n) < 0; });
  return pool.filter(function (n) { return n.indexOf(q) >= 0 && n !== q; }).slice(0, 6);
}
function drawPop(el, list, q) {
  if (!list.length) { el.classList.add('hide'); return; }
  el.innerHTML = list.map(function (t, i) {
    var k = t.indexOf(q);
    var h = k >= 0 ? esc(t.slice(0, k)) + '<b>' + esc(t.slice(k, k + q.length)) + '</b>' + esc(t.slice(k + q.length)) : esc(t);
    return '<div data-t="' + esc(t) + '" class="' + (i === popI ? 'on' : '') + '">' + h + '</div>';
  }).join('');
  el.classList.remove('hide');
}
$('spaceAdd').addEventListener('input', function () { popI = -1; drawPop($('spacePop'), spaceSugs(), this.value.trim()); });
$('spaceAdd').addEventListener('keydown', function (e) {
  var list = spaceSugs();
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); popI = (popI + (e.key === 'ArrowDown' ? 1 : -1) + list.length + 1) % (list.length + 1) - (0); if (popI >= list.length) popI = -1; drawPop($('spacePop'), list, this.value.trim()); return; }
  if (e.key === 'Escape') { $('spacePop').classList.add('hide'); return; }
  if (e.key !== 'Enter' || e.isComposing) return;
  e.preventDefault();
  addSpace(popI >= 0 && list[popI] ? list[popI] : this.value.trim());
});
$('spacePop').addEventListener('mousedown', function (e) { var d = e.target.closest('[data-t]'); if (d) { e.preventDefault(); addSpace(d.dataset.t); } });
$('spaceAdd').addEventListener('blur', function () { setTimeout(function () { $('spacePop').classList.add('hide'); }, 100); });
function addSpace(name) {
  name = String(name || '').trim(); if (!name) return;
  if (S.doc.spaces.some(function (s) { return s.name === name; })) { toast('「' + name + '」은 이미 있습니다'); return; }
  S.doc.spaces.push({ name: name, photoIds: [] });
  $('spaceAdd').value = ''; popI = -1; $('spacePop').classList.add('hide');
  touch(); draw1();
}

// ── 2. 사진 나누기 ──
function visible() {
  return S.filter === 'all' ? S.photos : S.photos.filter(function (p) { return !spaceOf(p.id); });
}
function draw2() {
  Array.prototype.forEach.call($('filter').children, function (b) { b.classList.toggle('on', b.dataset.f === S.filter); });
  var list = visible();
  $('pgrid').innerHTML = list.length ? list.map(function (p) {
    var sp = spaceOf(p.id);
    return '<div class="ph' + (S.sel.indexOf(p.id) >= 0 ? ' sel' : '') + (S.filter === 'all' && sp ? ' in' : '') + '" draggable="true" data-id="' + esc(p.id) + '">' +
      '<img src="' + thumb(p.id, 400) + '" alt="" loading="lazy">' + (S.filter === 'all' && sp ? '<span class="sp">' + esc(sp) + '</span>' : '') +
      '<span class="tm">' + esc((p.time || '').slice(0, 5)) + '</span><span class="ck">' + ICON.check + '</span></div>';
  }).join('') : '<div class="muted" style="grid-column:1/-1;padding:40px 0;text-align:center">' + (S.photos.length ? '다 나눴습니다. 「정리」로 넘어가세요.' : '올린 사진이 없습니다') + '</div>';
  drawFolders(); pill();
}
function pill() {
  var n = S.sel.length;
  $('pillbar').classList.toggle('hide', !n);
  $('pillN').textContent = n + '장 선택';
  Array.prototype.forEach.call(document.querySelectorAll('.folder'), function (f) { f.classList.toggle('armed', !!n); });
}
$('filter').onclick = function (e) { var b = e.target.closest('button'); if (b) { S.filter = b.dataset.f; S.sel = []; draw2(); } };
$('pillClear').onclick = function () { S.sel = []; draw2(); };
$('pgrid').addEventListener('click', function (e) {
  var el = e.target.closest('.ph'); if (!el) return;
  var id = el.dataset.id, list = visible().map(function (p) { return p.id; });
  if (e.shiftKey && S.anchor && list.indexOf(S.anchor) >= 0) {
    var a = list.indexOf(S.anchor), b = list.indexOf(id), lo = Math.min(a, b), hi = Math.max(a, b);
    list.slice(lo, hi + 1).forEach(function (x) { if (S.sel.indexOf(x) < 0) S.sel.push(x); });
  } else {
    var k = S.sel.indexOf(id);
    if (k >= 0) S.sel.splice(k, 1); else S.sel.push(id);
    S.anchor = id;
  }
  Array.prototype.forEach.call($('pgrid').children, function (c) { if (c.dataset.id) c.classList.toggle('sel', S.sel.indexOf(c.dataset.id) >= 0); });
  pill();
});
$('pgrid').addEventListener('dragstart', function (e) {
  var el = e.target.closest('.ph'); if (!el) return;
  if (S.sel.indexOf(el.dataset.id) < 0) { S.sel = [el.dataset.id]; Array.prototype.forEach.call($('pgrid').children, function (c) { c.classList.toggle('sel', c.dataset.id === el.dataset.id); }); pill(); }
  e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', 'photos');
  var g = $('ghost'); g.textContent = S.sel.length + '장'; e.dataTransfer.setDragImage(g, 20, 15);
  S.dragging = true;
});
$('pgrid').addEventListener('dragend', function () { S.dragging = false; document.querySelectorAll('.folder.over').forEach(function (f) { f.classList.remove('over'); }); });

function drawFolders() {
  var P = $('folderPanel');
  if (S.open !== null && S.doc.spaces[S.open]) return drawOpen();
  S.open = null;
  P.className = 'folders';
  P.innerHTML = '<div class="fhead"><b>공간</b><span>' + (S.sel.length ? '폴더를 누르면 넣습니다' : '폴더를 누르면 열립니다') + '</span></div><div class="fgrid">' +
    S.doc.spaces.map(function (s, i) {
      var pk = s.photoIds.slice(0, 2);
      return '<div class="folder' + (S.sel.length ? ' armed' : '') + '" data-f="' + i + '"><div class="back"></div>' +
        (pk[0] ? '<div class="peek a"><img src="' + thumb(pk[0], 200) + '" alt=""></div>' : '') +
        (pk[1] ? '<div class="peek b"><img src="' + thumb(pk[1], 200) + '" alt=""></div>' : '') +
        '<div class="front"><b>' + esc(s.name) + '</b><span>' + s.photoIds.length + '장</span></div></div>';
    }).join('') + '</div>';
}
function putInto(i) {
  var target = S.doc.spaces[i]; if (!target || !S.sel.length) return;
  var ids = S.sel.slice();
  S.doc.spaces.forEach(function (s) { s.photoIds = s.photoIds.filter(function (x) { return ids.indexOf(x) < 0; }); });
  target.photoIds = target.photoIds.concat(ids).sort(function (a, b) { return photoIdx(a) - photoIdx(b); });
  S.sel = []; touch(); draw2();
  toast(ids.length + '장을 「' + target.name + '」에 넣었습니다');
}
var fp = $('folderPanel');
fp.addEventListener('dragover', function (e) {
  var f = e.target.closest('.folder'); if (!f || !S.dragging) return;
  e.preventDefault(); e.dataTransfer.dropEffect = 'move';
  document.querySelectorAll('.folder.over').forEach(function (x) { if (x !== f) x.classList.remove('over'); });
  f.classList.add('over');
});
fp.addEventListener('dragleave', function (e) { var f = e.target.closest('.folder'); if (f && !f.contains(e.relatedTarget)) f.classList.remove('over'); });
fp.addEventListener('drop', function (e) { var f = e.target.closest('.folder'); if (!f) return; e.preventDefault(); f.classList.remove('over'); putInto(+f.dataset.f); });
fp.addEventListener('click', function (e) {
  var f = e.target.closest('.folder');
  if (f) { if (S.sel.length) putInto(+f.dataset.f); else { S.open = +f.dataset.f; S.fsel = []; drawFolders(); } return; }
  if (e.target.closest('[data-close]')) { S.open = null; S.fsel = []; drawFolders(); return; }
  var ph = e.target.closest('.ph');
  if (ph) { var k = S.fsel.indexOf(ph.dataset.id); if (k >= 0) S.fsel.splice(k, 1); else S.fsel.push(ph.dataset.id); drawOpen(); return; }
  if (e.target.closest('[data-out]')) {
    var s = S.doc.spaces[S.open]; s.photoIds = s.photoIds.filter(function (x) { return S.fsel.indexOf(x) < 0; });
    toast(S.fsel.length + '장을 뺐습니다'); S.fsel = []; touch(); draw2();
  }
});
fp.addEventListener('change', function (e) {
  if (!e.target.matches('[data-move]') || e.target.value === '') return;
  S.sel = S.fsel.slice(); S.fsel = []; var to = +e.target.value; S.open = to; putInto(to);
});
function drawOpen() {
  var s = S.doc.spaces[S.open], P = $('folderPanel');
  P.className = 'folders fopen';
  var n = S.fsel.length;
  P.innerHTML = '<div class="fhead"><button class="backlink" data-close>' + ICON.left + esc(s.name) + '</button><span>' + s.photoIds.length + '장</span></div>' +
    (s.photoIds.length ? '<div class="fgrid2">' + s.photoIds.map(function (id) {
      return '<div class="ph' + (S.fsel.indexOf(id) >= 0 ? ' sel' : '') + '" data-id="' + esc(id) + '"><img src="' + thumb(id, 300) + '" alt=""><span class="ck">' + ICON.check + '</span></div>';
    }).join('') + '</div>' : '<div class="muted">아직 넣은 사진이 없습니다. 왼쪽에서 골라 이 폴더로 끌어 오세요.</div>') +
    '<div class="acts"><button data-out ' + (n ? '' : 'disabled') + '>' + (n ? n + '장 ' : '') + '빼기</button>' +
    '<select data-move ' + (n ? '' : 'disabled') + '><option value="">다른 공간으로…</option>' +
    S.doc.spaces.map(function (x, i) { return i === S.open ? '' : '<option value="' + i + '">' + esc(x.name) + '</option>'; }).join('') + '</select></div>';
}

// ── 3. 정리 ──
function draw3() {
  var sp = S.doc.spaces;
  if (!S.cur || !sp.some(function (s) { return s.name === S.cur; })) {
    var f = sp.filter(function (s) { return s.photoIds.length; })[0] || sp[0];
    S.cur = f ? f.name : null; S.idx = 0;
  }
  $('s3spaces').innerHTML = sp.map(function (s) {
    var n = notesOf(s.name).length;
    return '<a data-s="' + esc(s.name) + '" class="' + (s.name === S.cur ? 'on' : '') + '">' + esc(s.name) + '<span>' + (n ? n : '') + '</span></a>';
  }).join('');
  drawViewer(); drawNotes();
}
function curSpace() { return S.doc.spaces.filter(function (s) { return s.name === S.cur; })[0]; }
function curPhoto() { var s = curSpace(); return s && s.photoIds[S.idx] || null; }
function drawViewer() {
  var s = curSpace(), ids = s ? s.photoIds : [];
  if (S.idx >= ids.length) S.idx = Math.max(0, ids.length - 1);
  var id = ids[S.idx];
  var linked = {}; S.doc.notes.forEach(function (n) { if (n.photoId) linked[n.photoId] = true; });
  $('stage').innerHTML = id ? '<img src="' + thumb(id, 1600) + '" alt=""><button class="nav2 l" data-nav="-1">' + ICON.left + '</button><button class="nav2 r" data-nav="1">' + ICON.right + '</button>'
    : '<div class="empty">' + (s ? '이 공간에 넣은 사진이 없습니다 — 메모만 적어도 됩니다' : '공간을 먼저 만드세요') + '</div>';
  var p = id ? S.photos[photoIdx(id)] : null;
  $('vName').textContent = p ? (p.time ? p.time.slice(0, 5) + ' 촬영' : p.name) : '';
  $('vCount').textContent = ids.length ? (S.idx + 1) + ' / ' + ids.length : '';
  $('strip').innerHTML = ids.map(function (x, i) {
    return '<div class="t' + (i === S.idx ? ' on' : '') + (linked[x] ? ' has' : '') + '" data-k="' + i + '"><img src="' + thumb(x, 200) + '" alt="" loading="lazy"></div>';
  }).join('');
  var on = $('strip').querySelector('.on'); if (on) on.scrollIntoView({ block: 'nearest', inline: 'nearest' });
}
function drawNotes() {
  if (S.wholeFor !== S.cur) { S.wholeFor = S.cur; S.curWhole = false; }   // 공간을 바꾸면 「이 사진」으로 돌아갑니다
  var list = notesOf(S.cur), pid = curPhoto();
  $('memoSpace').textContent = S.cur || '메모';
  $('memoN').textContent = list.length ? list.length + '줄' : '';
  $('notes').innerHTML = list.length ? list.map(function (n) {
    var k = n.photoId ? curSpace() && curSpace().photoIds.indexOf(n.photoId) : -1;
    return '<li data-id="' + n.id + '" class="' + (pid && n.photoId === pid ? 'cur' : '') + (n.photoId ? '' : ' whole') + '"><div class="tx">' + esc(n.text) + '</div>' +
      '<div class="meta"><button data-mt title="어디로 갈지 바꾸기">' + esc(lab(n.type)) + '</button>' +
      (n.tag ? '<i>·</i><button data-mg title="옵션 바꾸기">' + esc(n.tag) + '</button>' : '<button data-mg class="addtag">+ 옵션</button>') +
      '<i>·</i><button data-mp title="붙은 사진 바꾸기">' + (k >= 0 ? '사진 ' + (k + 1) : '<span class="wh">공간 전체</span>') + '</button><i>·</i><button data-edit>고치기</button></div>' +
      '<button class="x" data-del aria-label="지우기">' + ICON.x + '</button></li>';
  }).join('') : '<li class="emptynote">사진을 넘겨 보며 아래에서 메모 종류를 고르고,<br>짧게 한 줄 적은 뒤 Enter.<br>적을 게 없는 공간은 건너뛰셔도 됩니다.</li>';
  drawPick();
}
// 입력부 — 종류·옵션 단추와 맨 아래 안내
function drawPick() {
  var pid = curPhoto();
  $('typeTx').textContent = lab(S.curType);
  $('tagTx').textContent = S.curTag || '옵션';
  $('tagBtn').classList.toggle('has', !!S.curTag);
  var whole = S.curWhole || !pid;
  Array.prototype.forEach.call($('whereSeg').children, function (b) { b.classList.toggle('on', (b.dataset.w === '1') === whole); b.disabled = !pid; });
  $('whereSeg').title = pid ? '' : '이 공간에 사진이 없어 공간 전체 메모로 적습니다';
  var dot = function (v) { return v === 2 ? '●<sup>⚠️</sup>' : v ? '●' : ''; };
  $('guide').innerHTML = '<div class="gh"><span></span><span>실측 사진</span><span>운영 페이지</span><span>보고서</span></div>' +
    TYPES.map(function (t) {
      var g = GOES[t];
      return '<div class="gr' + (t === S.curType ? ' on' : '') + '" data-gt="' + esc(t) + '"><span>' + esc(lab(t)) + '</span><i>' + dot(g[0]) + '</i><i>' + dot(g[1]) + '</i><i>' + dot(g[2]) + '</i></div>';
    }).join('') +
    '<p class="tail">' + (whole ? '사진에 붙이지 않고 「' + esc(S.cur || '') + '」 전체 메모로 맨 위에 들어갑니다' : '지금 보는 사진(' + (S.idx + 1) + '번)에 붙습니다') + ' · 고객 페이지에 공개는 따로 합니다</p>';
}
$('whereSeg').onclick = function (e) { var b = e.target.closest('[data-w]'); if (!b || b.disabled) return; S.curWhole = b.dataset.w === '1'; drawPick(); $('noteIn').focus(); };
$('guide').onclick = function (e) { var t = e.target.closest('[data-gt]'); if (t) { S.curType = t.dataset.gt; drawPick(); $('noteIn').focus(); } };

// ── 고르는 창 (종류 · 옵션) — 입력부와 이미 적은 메모가 같은 창을 씁니다 ──
function noteById(id) { return S.doc.notes.filter(function (x) { return x.id === id; })[0]; }
function placeMenu(m, anchor) {
  m.classList.remove('hide');
  var r = anchor.getBoundingClientRect(), w = m.offsetWidth, hgt = m.offsetHeight;
  var left = Math.max(10, Math.min(r.left, innerWidth - w - 10));
  m.style.left = left + 'px';
  if (innerHeight - r.bottom - 10 > hgt) { m.style.top = (r.bottom + 6) + 'px'; m.style.bottom = 'auto'; }
  else { m.style.bottom = (innerHeight - r.top + 6) + 'px'; m.style.top = 'auto'; }
}
function closeMenus() {
  ['typeMenu', 'tagMenu', 'photoMenu'].forEach(function (k) { $(k).classList.add('hide'); });
  ['typeBtn', 'tagBtn', 'cTypeBtn', 'cTagBtn'].forEach(function (k) { $(k).classList.remove('open'); });
  S.menuFor = null;
}
function openTypeMenu(anchor, noteId, ctx) {
  closeMenus(); S.menuFor = noteId || null; S.menuCtx = ctx || 'memo';
  var cur = noteId ? noteById(noteId).type : (S.menuCtx === 'common' ? S.cType : S.curType);
  $('typeMenu').innerHTML = '<div class="mhead">어떤 메모인가요</div>' + TYPES.map(function (t) {
    return '<div class="it' + (t === cur ? ' cur' : '') + '" data-v="' + esc(t) + '"><div class="t"><b>' + esc(lab(t)) + '</b><small>' + esc(DEST[t]) + '</small></div>' + ICON.check + '</div>';
  }).join('');
  $('typeMenu').querySelectorAll('.ic').forEach(function (x) { x.classList.add('ck'); });
  if (!noteId) anchor.classList.add('open');
  placeMenu($('typeMenu'), anchor);
  S.menuFor = noteId || null; S.menuCtx = ctx || 'memo';
}
$('typeMenu').onclick = function (e) {
  var it = e.target.closest('[data-v]'); if (!it) return;
  var ctx = S.menuCtx;
  if (S.menuFor) { var n = noteById(S.menuFor); if (n) { n.type = it.dataset.v; touch(); redrawNotes(); } }
  else if (ctx === 'common') S.cType = it.dataset.v;
  else S.curType = it.dataset.v;
  closeMenus(); redrawNotes(); focusIn(ctx);
};
function redrawNotes() { if (S.step === 4) draw4(); else { drawNotes(); drawPick(); } }
function focusIn(ctx) { var el = $(ctx === 'common' ? 'comIn' : 'noteIn'); if (el && el.offsetParent) el.focus(); }
// 적은 메모의 사진 바꾸기 — 이 공간 사진 중에서 고르거나 「사진 없이」 (12/17 대표)
function openPhotoMenu(anchor, noteId) {
  closeMenus(); var n = noteById(noteId), sp = curSpace(); if (!n || !sp) return;
  $('photoMenu').innerHTML = '<div class="mhead">이 메모를 붙일 사진</div><div class="pgridm">' +
    sp.photoIds.map(function (id, i) { return '<div class="pm' + (id === n.photoId ? ' cur' : '') + '" data-pid="' + id + '"><img src="' + thumb(id, 200) + '" alt=""><span>' + (i + 1) + '</span></div>'; }).join('') +
    '</div><div class="it none' + (n.photoId ? '' : ' cur') + '" data-pid=""><div class="t"><b>공간 전체 — 사진에 붙이지 않음</b></div>' + ICON.check + '</div>';
  $('photoMenu').querySelectorAll('.it > .ic').forEach(function (x) { x.classList.add('ck'); });
  placeMenu($('photoMenu'), anchor);
  S.menuFor = noteId;
}
$('photoMenu').onclick = function (e) {
  var t = e.target.closest('[data-pid]'); if (!t) return;
  var n = noteById(S.menuFor); if (!n) return;
  n.photoId = t.dataset.pid || null; touch();
  if (n.photoId) { var k = curSpace().photoIds.indexOf(n.photoId); if (k >= 0) S.idx = k; }
  closeMenus(); drawViewer(); drawNotes();
};
var tagI = -1;
function openTagMenu(anchor, noteId, ctx) {
  closeMenus(); S.menuFor = noteId || null; S.menuCtx = ctx || 'memo'; tagI = -1;
  $('tagQ').value = '';
  drawTagList();
  if (!noteId) anchor.classList.add('open');
  placeMenu($('tagMenu'), anchor);
  S.menuFor = noteId || null; S.menuCtx = ctx || 'memo';
  $('tagQ').focus();
}
function tagRows() {
  var q = $('tagQ').value.trim();
  var rows = [{ k: 'none' }];
  var all = S.menuCtx === 'common' ? COMMON_TAGS.concat(S.tags.filter(function (t) { return COMMON_TAGS.indexOf(t) < 0; })) : S.tags;
  all.filter(function (t) { return !q || t.indexOf(q) >= 0; }).forEach(function (t) { rows.push({ k: 'tag', v: t, fixed: S.tags.indexOf(t) < 0 }); });
  if (q && all.indexOf(q) < 0) rows.push({ k: 'make', v: q });
  return rows;
}
function drawTagList() {
  var cur = S.menuFor ? (noteById(S.menuFor).tag || '') : (S.menuCtx === 'common' ? S.cTag : S.curTag);
  var rows = tagRows();
  $('tagList').innerHTML = rows.map(function (r, i) {
    var on = i === tagI ? ' on' : '';
    if (r.k === 'none') return '<div class="it none' + (cur ? '' : ' cur') + on + '" data-i="' + i + '"><div class="t"><b>옵션 없음</b></div>' + ICON.check + '</div>';
    if (r.k === 'make') return '<div class="it make' + on + '" data-i="' + i + '"><div class="t"><b>새로 만들기 <em>' + esc(r.v) + '</em></b></div></div>';
    return '<div class="it' + (r.v === cur ? ' cur' : '') + on + '" data-i="' + i + '"><div class="t"><b>' + esc(r.v) + '</b></div>' + ICON.check +
      (r.fixed ? '' : '<button class="del" data-del title="목록에서 빼기">' + ICON.x + '</button>') + '</div>';
  }).join('');
  $('tagList').querySelectorAll('.it > .ic').forEach(function (x) { x.classList.add('ck'); });
}
function saveTags() {
  try { localStorage.setItem('dsf_survey_tags', JSON.stringify(S.tags)); } catch (e) { }
  api('surveyTags', { sitePageId: S.site, tags: S.tags }, 30000).then(function (r) { if (r.tags) S.tags = r.tags; })
    .catch(function (e) { toast('옵션 목록을 저장하지 못했습니다 — ' + e.message); });
}
function pickTag(i) {
  var r = tagRows()[i]; if (!r) return;
  var v = r.k === 'none' ? '' : r.v;
  if (r.k === 'make') { S.tags.push(v); saveTags(); }
  var ctx = S.menuCtx;
  if (S.menuFor) { var n = noteById(S.menuFor); if (n) { n.tag = v; touch(); } }
  else if (ctx === 'common') S.cTag = v;
  else S.curTag = v;
  closeMenus(); redrawNotes(); focusIn(ctx);
}
$('tagList').onclick = function (e) {
  var it = e.target.closest('[data-i]'); if (!it) return;
  var r = tagRows()[+it.dataset.i];
  if (e.target.closest('[data-del]')) {
    if (!confirm('「' + r.v + '」 옵션을 목록에서 뺄까요? 이미 적은 메모의 옵션은 그대로 남습니다.')) return;
    S.tags.splice(S.tags.indexOf(r.v), 1); saveTags(); if (S.curTag === r.v) S.curTag = ''; if (S.cTag === r.v) S.cTag = ''; drawTagList(); redrawNotes(); return;
  }
  pickTag(+it.dataset.i);
};
$('tagQ').addEventListener('input', function () { tagI = this.value.trim() ? 1 : -1; drawTagList(); });
$('tagQ').addEventListener('keydown', function (e) {
  var n = tagRows().length;
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); tagI = (tagI + (e.key === 'ArrowDown' ? 1 : -1) + n) % n; drawTagList(); return; }
  if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); pickTag(tagI >= 0 ? Math.min(tagI, n - 1) : (this.value.trim() ? n - 1 : 0)); return; }
  if (e.key === 'Escape') { var ctx = S.menuCtx; closeMenus(); focusIn(ctx); }
});
$('typeBtn').onclick = function () { if (this.classList.contains('open')) closeMenus(); else openTypeMenu(this); };
$('tagBtn').onclick = function () { if (this.classList.contains('open')) closeMenus(); else openTagMenu(this); };
document.addEventListener('mousedown', function (e) {
  if (e.target.closest('.menu') || e.target.closest('.pick') || e.target.closest('[data-mt]') || e.target.closest('[data-mg]') || e.target.closest('[data-mp]') || e.target.closest('[data-ct]')) return;
  closeMenus();
});
document.addEventListener('keydown', function (e) { if (e.key === 'Escape') closeMenus(); });
function detect(t) {
  if (/알아보|알아봐|물어보|연락|확인하기|확인 필요/.test(t)) return '할 일';
  if (/정해야|결정|고객(이랑|과)|선택/.test(t)) return '정해야 할 것';
  if (/\d+(\.\d+)?\s*(mm|cm|미리)/i.test(t)) return '치수';
  if (/분배기|차단기|분전함|통신함|양수기|계량기|밸브|전열교환기|실외기|보일러|인터폰|온도조절기|점검구|감지기|소화기/.test(t)) return '설비 위치';
  return '알고 계셔야 할 것';
}
$('s3spaces').onclick = function (e) { var a = e.target.closest('[data-s]'); if (a) { S.cur = a.dataset.s; S.idx = 0; draw3(); $('noteIn').focus(); } };
$('strip').onclick = function (e) { var t = e.target.closest('[data-k]'); if (t) { S.idx = +t.dataset.k; drawViewer(); drawNotes(); } };
$('stage').onclick = function (e) { var b = e.target.closest('[data-nav]'); if (b) step3(+b.dataset.nav); };
function step3(d) { var s = curSpace(); if (!s || !s.photoIds.length) return; S.idx = (S.idx + d + s.photoIds.length) % s.photoIds.length; drawViewer(); drawNotes(); }
$('notes').onclick = function (e) {
  var li = e.target.closest('li[data-id]'); if (!li) return;
  var n = S.doc.notes.filter(function (x) { return x.id === li.dataset.id; })[0]; if (!n) return;
  if (e.target.closest('[data-del]')) { S.doc.notes.splice(S.doc.notes.indexOf(n), 1); touch(); drawNotes(); drawViewer(); draw3list(); return; }
  if (e.target.closest('[data-mt]')) { openTypeMenu(e.target.closest('[data-mt]'), n.id); return; }
  if (e.target.closest('[data-mg]')) { openTagMenu(e.target.closest('[data-mg]'), n.id); return; }
  if (e.target.closest('[data-mp]')) { openPhotoMenu(e.target.closest('[data-mp]'), n.id); return; }
  if (e.target.closest('[data-edit]')) { editNote(li, n); return; }
  if (e.target.closest('.tx') && !e.target.closest('textarea')) {
    var k = curSpace().photoIds.indexOf(n.photoId); if (k >= 0) { S.idx = k; drawViewer(); drawNotes(); }
  }
};
// 적은 메모 고치기 — 「고치기」 또는 글자 두 번 누르기. Enter 저장 · Esc 취소 · 다 지우면 메모 지움 (12/17 대표)
function editNote(li, n, after) {
  var tx = li.querySelector('.tx, .ed'); if (!tx || tx.querySelector('textarea')) return;
  li.classList.add('editing');
  tx.innerHTML = '<textarea rows="1"></textarea>';
  var ta = tx.querySelector('textarea'); ta.value = n.text;
  var fit = function () { ta.style.height = 'auto'; ta.style.height = ta.scrollHeight + 'px'; };
  fit(); ta.focus(); ta.setSelectionRange(ta.value.length, ta.value.length);
  var done = false;
  var finish = function (keep) {
    if (done) return; done = true;
    var v = ta.value.replace(/\s+/g, ' ').trim();
    if (keep && v !== n.text) {
      if (!v) S.doc.notes.splice(S.doc.notes.indexOf(n), 1); else n.text = v;
      touch(); if (S.step === 3) { draw3list(); drawViewer(); }
    }
    if (after) after(); else drawNotes();
  };
  ta.addEventListener('input', fit);
  ta.addEventListener('keydown', function (e) {
    if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); finish(true); }
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); finish(false); }
  });
  ta.addEventListener('blur', function () { finish(true); });
}
$('notes').addEventListener('dblclick', function (e) {
  var li = e.target.closest('li[data-id]'); if (!li || !e.target.closest('.tx')) return;
  var n = noteById(li.dataset.id); if (n) editNote(li, n);
});
function draw3list() { Array.prototype.forEach.call($('s3spaces').children, function (a) { var n = notesOf(a.dataset.s).length; a.querySelector('span').textContent = n || ''; }); }
var npI = -1;
function noteSugs() {
  var q = $('noteIn').value.trim(); if (!q) return [];
  var cnt = {};
  S.phrases.forEach(function (x) { cnt[x.t] = (cnt[x.t] || 0) + (x.n || 1); });
  S.doc.notes.forEach(function (x) { var t = x.text.slice(0, 40); cnt[t] = (cnt[t] || 0) + 1; });
  return Object.keys(cnt).filter(function (t) { return t.indexOf(q) === 0 && t !== q; })
    .sort(function (a, b) { return cnt[b] - cnt[a]; }).slice(0, 5);
}
$('noteIn').addEventListener('input', function () { npI = -1; drawPop($('notePop'), noteSugs(), this.value.trim()); });
$('noteIn').addEventListener('blur', function () { setTimeout(function () { $('notePop').classList.add('hide'); }, 100); });
$('notePop').addEventListener('mousedown', function (e) { var d = e.target.closest('[data-t]'); if (d) { e.preventDefault(); $('noteIn').value = d.dataset.t + ' '; $('notePop').classList.add('hide'); } });
$('noteIn').addEventListener('keydown', function (e) {
  var list = noteSugs(), open = !$('notePop').classList.contains('hide') && list.length;
  if (open && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) {
    e.preventDefault(); npI += e.key === 'ArrowDown' ? 1 : -1; if (npI < -1) npI = list.length - 1; if (npI >= list.length) npI = -1;
    drawPop($('notePop'), list, this.value.trim()); return;
  }
  if (open && e.key === 'Tab' && list.length) { e.preventDefault(); this.value = list[npI >= 0 ? npI : 0] + ' '; $('notePop').classList.add('hide'); return; }
  if (e.key === 'Escape') { $('notePop').classList.add('hide'); return; }
  if (!this.value && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) { e.preventDefault(); step3(e.key === 'ArrowLeft' ? -1 : 1); return; }
  if (e.key !== 'Enter' || e.isComposing) return;
  e.preventDefault();
  var t = (open && npI >= 0 ? list[npI] : this.value).trim(); if (!t || !S.cur) return;
  S.doc.notes.push({ id: 'n' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5), text: t, type: S.curType, tag: S.curTag, space: S.cur, photoId: S.curWhole ? null : curPhoto(), at: new Date().toISOString() });
  S.curTag = '';
  this.value = ''; npI = -1; $('notePop').classList.add('hide');
  touch(); drawNotes(); drawViewer(); draw3list();
  var ul = $('notes'); ul.scrollTop = ul.scrollHeight;
});
document.addEventListener('keydown', function (e) {
  if (S.mode !== 'organize' || S.step !== 3) return;
  var a = document.activeElement; if (a && (a.tagName === 'INPUT' || a.tagName === 'SELECT' || a.tagName === 'TEXTAREA')) return;
  if (e.key === 'ArrowLeft') step3(-1);
  if (e.key === 'ArrowRight') step3(1);
});

// ── 4. 마무리 — 안건 카드 · 공간별 안내 · 보고서 준비 (12/17 개편) ──
var DEC = '정해야 할 것', KNOW = '알고 계셔야 할 것';
function spaceOrder() { var o = {}; o[COMMON] = -1; S.doc.spaces.forEach(function (s, i) { o[s.name] = i; }); return o; }
function rowsOf(type) {
  var o = spaceOrder();
  return S.doc.notes.filter(function (n) { return n.type === type && String(n.text || '').trim(); })
    .sort(function (a, b) { return (o[a.space] == null ? 999 : o[a.space]) - (o[b.space] == null ? 999 : o[b.space]); });
}
function spName(n) { return n.space === COMMON ? '집 전체' + (n.tag ? ' · ' + n.tag : '') : n.space; }
function photoNo(n) { var sp = S.doc.spaces.filter(function (s) { return s.name === n.space; })[0]; return n.photoId && sp ? sp.photoIds.indexOf(n.photoId) : -1; }
// 바뀐 글자만 밑줄 — 글자 단위 LCS
function diffMark(a, b) {
  a = a || ''; b = b || '';
  var n = a.length, m = b.length;
  if (!n) return '<u>' + esc(b) + '</u>';
  if (n * m > 400000) return esc(b);
  var L = []; for (var i = 0; i <= n; i++) { L.push(new Array(m + 1).fill(0)); }
  for (i = n - 1; i >= 0; i--) for (var j = m - 1; j >= 0; j--) L[i][j] = a[i] === b[j] ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1]);
  var out = '', run = '', i2 = 0, j2 = 0;
  function flush() { if (run) { out += '<u>' + esc(run) + '</u>'; run = ''; } }
  while (j2 < m) {
    if (i2 < n && a[i2] === b[j2]) { flush(); out += esc(b[j2]); i2++; j2++; }
    else if (i2 < n && L[i2 + 1][j2] >= L[i2][j2 + 1]) i2++;
    else { run += b[j2]; j2++; }
  }
  flush();
  return out;
}
function fixOf(n) {
  var f = S.polish && S.polish[n.id]; if (!f) return null;
  if (f.cut) return f;
  var ch = f.text !== n.text || (f.ask || '') !== (n.ask || '') || (f.opinion || '') !== (n.opinion || '') || f.todo;
  return ch ? f : null;
}
function fixField(label, was, now) {
  if ((was || '') === (now || '')) return now ? '<div class="fixrow"><span class="flab">' + label + '</span><div>' + esc(now) + '</div></div>' : '';
  return '<div class="fixrow"><span class="flab">' + label + '</span><div>' + (was ? '<span class="was">' + esc(was) + '</span>' : '') + diffMark(was, now) + '</div></div>';
}
function fixActs(f) {
  return (f.todo ? '<div class="fixtodo">우리 할 일로 <b>' + esc(f.todo) + '</b><button data-fx="todo">할 일에 넣기</button></div>' : '') +
    (f.cut ? '<span class="fixcut">문장이 중간에 끊긴 것 같습니다 — 「고치기」로 마저 적어 주세요</span><div class="fixact"><button class="yes" data-fx="edit">고치기</button><button data-fx="keep">그대로</button></div>'
      : '<div class="fixact"><button class="yes" data-fx="take">바꾸기</button><button data-fx="keep">그대로</button></div>');
}
function decCard(n) {
  var k = photoNo(n), f = fixOf(n);
  var meta = '<div class="dmeta"><span class="go" data-go title="메모 단계에서 보기">' + esc(spName(n)) + '</span><i>·</i><span>' + (k >= 0 ? '사진 ' + (k + 1) : '공간 전체') + '</span>' +
    (n.tag && n.space !== COMMON ? '<i>·</i><span>' + esc(n.tag) + '</span>' : '') +
    (n.ask ? '' : '<button class="addask" data-addask>+ 정할 것 한 줄</button>') + '</div>';
  var body;
  if (f && !f.cut) {
    body = meta + fixField('정할 것', n.ask, f.ask) + fixField('근거', n.text, f.text) + fixField('다시필 제안', n.opinion, f.opinion) + fixActs(f);
  } else {
    body = meta +
      '<div class="dask ed"' + (n.ask ? '' : ' hidden') + ' data-f="ask">' + esc(n.ask || '') + '</div>' +
      '<div class="dtx ed" data-f="text">' + esc(n.text) + '</div>' + (f ? fixActs(f) : '') +
      '<div class="dsug"><span>다시필 제안</span><span class="ed' + (n.opinion ? '' : ' empty') + '" data-f="opinion">' + (n.opinion ? esc(n.opinion) : '+ 추천이 있으면 적기') + '</span></div>';
  }
  return '<article class="dcard card4' + (f && !f.cut ? ' fix' : '') + '" data-id="' + n.id + '"><div class="db">' + body + '</div>' +
    (k >= 0 ? '<img class="dthumb" data-go src="' + thumb(n.photoId, 240) + '" alt="" loading="lazy">' : '') +
    '<button class="x" data-del aria-label="이 안건 빼기">' + ICON.x + '</button></article>';
}
function knowLine(n) {
  var f = fixOf(n);
  var tg = n.tag && n.space !== COMMON ? ' <span class="tg">' + esc(n.tag) + '</span>' : '';
  if (f && !f.cut) return '<div class="kline fix" data-id="' + n.id + '">' + fixField('내용', n.text, f.text) + fixActs(f) + '</div>';
  return '<div class="kline" data-id="' + n.id + '"><div class="ed" data-f="text">' + esc(n.text) + tg + '</div>' + (f ? fixActs(f) : '') +
    '<button class="x" data-del aria-label="이 줄 빼기">' + ICON.x + '</button></div>';
}
function draw4() {
  var dec = rowsOf(DEC), know = rowsOf(KNOW);
  var asked = dec.filter(function (n) { return n.ask; }).length;
  $('dN').textContent = dec.length ? dec.length + '건 · 다음 미팅 안건' + (asked ? ' · 질문 정리 ' + asked + '/' + dec.length : '') : '';
  $('kN').textContent = know.length ? know.length + '건' : '';
  $('decRows').innerHTML = dec.length ? dec.map(decCard).join('') : '<div class="card4 s4empty">메모 단계에서 「고객과 결정」으로 적은 줄이 여기 안건으로 모입니다.</div>';
  var groups = [], by = {};
  know.forEach(function (n) { var k = spName(n); if (!by[k]) { by[k] = { name: k, list: [], first: n }; groups.push(by[k]); } by[k].list.push(n); });
  $('knowRows').className = 'kcard card4';
  $('knowRows').innerHTML = groups.length ? groups.map(function (g) {
    return '<div class="kgroup"><div class="ksp" data-go data-id="' + g.first.id + '">' + esc(g.name) + '</div><div>' + g.list.map(knowLine).join('') + '</div></div>';
  }).join('') : '<div class="s4empty">메모 단계에서 「고객 안내」로 적은 줄이 여기 모입니다.</div>';
  drawPrep();
  drawCommon();
  drawPolishBar();
  counts();
}
// 보고서 준비 — 반영 전에 볼 것. 누르면 그 줄로 갑니다
function prepItems() {
  var dec = rowsOf(DEC), all = S.doc.notes.filter(function (n) { return String(n.text || '').trim(); });
  var out = [];
  var noask = dec.filter(function (n) { return !n.ask; });
  if (noask.length) out.push({ t: '정할 것이 질문으로 정리 안 된 안건', s: '「문장까지 다듬기」가 질문·근거·제안으로 나눠 드립니다', ids: noask, top: true });
  var cut = S.polish ? Object.keys(S.polish).filter(function (id) { return S.polish[id].cut && noteById(id); }).map(noteById) : [];
  if (cut.length) out.push({ t: '중간에 끊긴 문장', s: cut.map(spName).join(' · '), ids: cut });
  var todo = S.polish ? Object.keys(S.polish).filter(function (id) { return S.polish[id].todo && noteById(id); }).map(noteById) : [];
  if (todo.length) out.push({ t: '우리 할 일로 뺄 만한 줄', s: todo.map(function (n) { return S.polish[n.id].todo; }).join(' · '), ids: todo });
  var demo = all.filter(function (n) { return /철거비/.test(n.tag || ''); });
  if (demo.length) out.push({ t: '철거비 영향 — 견적에 넣었는지', s: demo.map(spName).join(' · '), ids: demo });
  var mine = all.filter(function (n) { return n.type === '할 일'; });
  if (mine.length) out.push({ t: '우리 할 일 — 운영 페이지 체크로 갑니다', s: mine.map(function (n) { return n.text; }).join(' · '), ids: mine, go3: true, quiet: true });
  var bare = S.doc.spaces.filter(function (sp) { return sp.photoIds.length && !notesOf(sp.name).length; });
  if (bare.length) out.push({ t: '메모 없는 공간', s: bare.map(function (sp) { return sp.name; }).join(' · ') + ' — 사진만 나갑니다', space: bare[0].name, quiet: true });
  return out;
}
function drawPrep() {
  var list = prepItems();
  S.prepList = list;
  $('prep').innerHTML = list.length ? list.map(function (x, i) {
    return '<li class="' + (x.top ? 'top' : '') + (x.quiet ? ' quiet' : '') + '" data-p="' + i + '"><div class="t">' + esc(x.t) + '<small>' + esc(x.s) + '</small></div><b>' + (x.ids ? x.ids.length : 1) + '</b></li>';
  }).join('') : '<li class="ok">반영 전에 볼 것이 없습니다.</li>';
}
$('prep').onclick = function (e) {
  var li = e.target.closest('[data-p]'); if (!li) return;
  var x = S.prepList[+li.dataset.p]; if (!x) return;
  if (x.space || x.go3) { S.step = 3; S.cur = x.space || x.ids[0].space; S.idx = 0; orgDraw(); return; }
  var el = document.querySelector('#s4main [data-id="' + x.ids[0].id + '"]');
  if (!el) return;
  el.scrollIntoView({ block: 'center', behavior: 'smooth' });
  var card = el.closest('.dcard, .kline') || el;
  card.classList.add('flash'); setTimeout(function () { card.classList.remove('flash'); }, 1400);
};
function drawCommon() {
  var list = S.doc.notes.filter(function (n) { return n.space === COMMON; });
  $('comN').textContent = list.length ? list.length + '줄' : '집 전체 이야기';
  $('comNotes').innerHTML = list.map(function (n) {
    return '<li data-id="' + n.id + '"><div class="tx">' + esc(n.text) + '</div>' +
      '<div class="meta"><button data-mt data-ct>' + esc(lab(n.type)) + '</button><i>·</i>' +
      (n.tag ? '<button data-mg data-ct>' + esc(n.tag) + '</button>' : '<button data-mg data-ct class="addtag">+ 주제</button>') +
      '<i>·</i><button data-edit>고치기</button></div>' +
      '<button class="x" data-del aria-label="지우기">' + ICON.x + '</button></li>';
  }).join('');
  $('cTypeTx').textContent = lab(S.cType);
  $('cTagTx').textContent = S.cTag || '주제';
  $('cTagBtn').classList.toggle('has', !!S.cTag);
  $('comHint').textContent = lab(S.cType) + ' — ' + DEST[S.cType];
}
// 칸 하나 고치기 — 정할 것 · 근거 · 제안 (Enter 저장 · Esc 취소 · 밖을 누르면 저장)
function editField(el, n, field) {
  if (el.querySelector('textarea')) return;
  var was = n[field] || '';
  el.classList.remove('empty');
  el.innerHTML = '<textarea rows="1"></textarea>';
  var ta = el.querySelector('textarea'); ta.value = was;
  var fit = function () { ta.style.height = 'auto'; ta.style.height = ta.scrollHeight + 'px'; };
  fit(); ta.focus(); ta.setSelectionRange(ta.value.length, ta.value.length);
  var done = false;
  var finish = function (keep) {
    if (done) return; done = true;
    var v = ta.value.replace(/\s+/g, ' ').trim();
    if (keep && v !== was) {
      if (field === 'text' && !v) { if (confirm('이 줄을 뺄까요?')) S.doc.notes.splice(S.doc.notes.indexOf(n), 1); }
      else n[field] = v;
      touch();
    }
    draw4();
  };
  ta.addEventListener('input', fit);
  ta.addEventListener('keydown', function (e) {
    if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); finish(true); }
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); finish(false); }
  });
  ta.addEventListener('blur', function () { finish(true); });
}
// 카드·줄 — 글자 누르면 고치기 · 공간/사진 누르면 메모 단계로 · × 빼기 · 고칠 안 고르기
$('s4main').addEventListener('click', function (e) {
  var row = e.target.closest('[data-id]'); if (!row || e.target.closest('textarea')) return;
  var n = noteById(row.dataset.id); if (!n) return;
  var fx = e.target.closest('[data-fx]');
  if (fx) { polishOne(n, fx.dataset.fx); return; }
  if (e.target.closest('[data-del]')) {
    if (!confirm('「' + n.text.slice(0, 30) + (n.text.length > 30 ? '…' : '') + '」 줄을 뺄까요? 메모 단계에서도 지워집니다.')) return;
    S.doc.notes.splice(S.doc.notes.indexOf(n), 1); touch(); draw4(); return;
  }
  if (e.target.closest('[data-go]')) {
    if (n.space === COMMON) { $('comIn').focus(); return; }
    S.step = 3; S.cur = n.space; var k = photoNo(n); S.idx = k >= 0 ? k : 0; orgDraw(); return;
  }
  if (e.target.closest('[data-addask]')) { var q = row.querySelector('[data-f="ask"]'); q.hidden = false; editField(q, n, 'ask'); return; }
  var ed = e.target.closest('[data-f]');
  if (ed) editField(ed, n, ed.dataset.f);
});

// ── 맞춤법·문장 다듬기 — 서버는 고칠 안만 줍니다. 저장은 「바꾸기」를 누른 것만 ──
function polishLeft() { return S.polish ? Object.keys(S.polish).filter(function (id) { var n = noteById(id); return n && fixOf(n); }) : []; }
function drawPolishBar() {
  var bar = $('polishBar');
  if (S.polishing) { bar.classList.remove('hide'); bar.innerHTML = '<span class="spin"></span><span class="sp">' + esc(S.polishing) + '</span>'; return; }
  if (!S.polish) { bar.classList.add('hide'); return; }
  bar.classList.remove('hide');
  var left = polishLeft();
  var fixes = left.filter(function (id) { return !S.polish[id].cut; }).length, cuts = left.length - fixes;
  bar.innerHTML = left.length
    ? '<span class="sp">' + [fixes ? '<b>고칠 안 ' + fixes + '건</b>' : '', cuts ? '<b>끊긴 문장 ' + cuts + '건</b>' : ''].filter(Boolean).join(' · ') + (fixes ? ' — 카드마다 고르시거나' : ' — 카드에서 「고치기」로 마저 적어 주세요') + '</span>' +
      (fixes ? '<button class="go" id="pAll">모두 바꾸기</button>' : '') + '<button class="ghost" id="pClose">닫기</button>'
    : '<span class="sp">' + esc(S.polishMsg || '고칠 것이 없습니다.') + '</span><button class="ghost" id="pClose">닫기</button>';
  if ($('pAll')) $('pAll').onclick = function () {
    left.forEach(function (id) { var n = noteById(id), f = S.polish[id]; if (n && !f.cut) takeFix(n, f, false); });
    S.polishMsg = '모두 바꿨습니다. 할 일 제안은 카드에서 따로 넣으실 수 있습니다.'; touch(); draw4();
  };
  $('pClose').onclick = function () { S.polish = null; S.polishMsg = ''; draw4(); };
}
function takeFix(n, f, withTodo) {
  n.text = f.text;
  if (f.ask != null) n.ask = f.ask;
  if (f.opinion != null) n.opinion = f.opinion;
  if (withTodo && f.todo) addTodo(n, f.todo);
  if (f.todo) { f.text = n.text; f.ask = n.ask; f.opinion = n.opinion; } else delete S.polish[n.id];
}
function addTodo(n, t) {
  S.doc.notes.push({ id: 'n' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5), text: t, type: '할 일', tag: '', space: n.space, photoId: n.photoId || null, at: new Date().toISOString() });
}
function polishOne(n, how) {
  var f = S.polish && S.polish[n.id]; if (!f) return;
  if (how === 'take') { takeFix(n, f, false); touch(); }
  else if (how === 'todo') { addTodo(n, f.todo); f.todo = ''; if (!fixOf(n)) delete S.polish[n.id]; touch(); toast('우리 할 일에 넣었습니다 — 운영 페이지 체크로 갑니다'); }
  else if (how === 'keep' || how === 'edit') { if (f.todo && how === 'keep' && !f.cut) { f.text = n.text; f.ask = n.ask || ''; f.opinion = n.opinion || ''; } else delete S.polish[n.id]; }
  if (!polishLeft().length) S.polishMsg = '다 보셨습니다.';
  draw4();
  if (how === 'edit') { var el = document.querySelector('#s4main [data-id="' + n.id + '"] [data-f="text"]'); if (el) editField(el, n, 'text'); }
}
function runPolish(mode) {
  var list = rowsOf(DEC).concat(rowsOf(KNOW));
  if (!list.length) { toast('다듬을 줄이 없습니다'); return; }
  if (S.polishing) return;
  S.polishing = (mode === 'full' ? '문장까지 다듬는 중' : '맞춤법 보는 중') + ' — ' + list.length + '줄, 30초~1분 걸립니다';
  $('polishSpell').disabled = $('polishFull').disabled = true;
  drawPolishBar();
  api('surveyPolish', { mode: mode, items: list.map(function (n) { return { id: n.id, type: n.type, space: spName(n), text: n.text, ask: n.ask || '', opinion: n.opinion || '' }; }) }, 240000).then(function (r) {
    S.polish = {}; S.polishMsg = '';
    (r.items || []).forEach(function (x) { S.polish[x.id] = x; });
    기록.push({ 동작: '다듬기 ' + mode, 모델: r.model, 토큰: r.usage, 줄: list.length, 고칠안: (r.items || []).length });
  }).catch(function (e) { toast('다듬지 못했습니다 — ' + e.message); })
    .finally(function () {
      S.polishing = ''; $('polishSpell').disabled = $('polishFull').disabled = false;
      draw4(); $('s4main').scrollTop = 0;
    });
}
$('polishSpell').onclick = function () { runPolish('spell'); };
$('polishFull').onclick = function () { runPolish('full'); };

// 줄 추가 — 공간 고르고 한 줄
Array.prototype.forEach.call(document.querySelectorAll('.addrow'), function (b) {
  b.onclick = function () {
    var grid = b.previousElementSibling, type = b.dataset.add;
    if (grid.querySelector('.newrow')) { grid.querySelector('.newrow input').focus(); return; }
    var opts = [COMMON].concat(S.doc.spaces.map(function (s) { return s.name; }));
    var el = document.createElement('div'); el.className = 'newrow' + (type === DEC ? ' card4' : '');
    el.innerHTML = '<select aria-label="공간">' + opts.map(function (o) { return '<option value="' + esc(o) + '">' + esc(o === COMMON ? '집 전체' : o) + '</option>'; }).join('') + '</select>' +
      '<input type="text" placeholder="' + (type === DEC ? '정할 것' : '알고 계셔야 할 것') + ' — Enter로 추가, Esc로 닫기" aria-label="내용">';
    grid.appendChild(el);
    var inp = el.querySelector('input'); inp.focus();
    inp.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') { el.remove(); return; }
      if (e.key !== 'Enter' || e.isComposing) return;
      e.preventDefault();
      var t = inp.value.trim(); if (!t) return;
      S.doc.notes.push({ id: 'n' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5), text: t, type: type, tag: '', space: el.querySelector('select').value, photoId: null, at: new Date().toISOString() });
      touch(); draw4();
    });
  };
});
// 공통 사항 입력부
$('cTypeBtn').onclick = function () { if (this.classList.contains('open')) closeMenus(); else openTypeMenu(this, null, 'common'); };
$('cTagBtn').onclick = function () { if (this.classList.contains('open')) closeMenus(); else openTagMenu(this, null, 'common'); };
$('comIn').addEventListener('keydown', function (e) {
  if (e.key !== 'Enter' || e.isComposing) return;
  e.preventDefault();
  var t = this.value.trim(); if (!t) return;
  S.doc.notes.push({ id: 'n' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5), text: t, type: S.cType, tag: S.cTag, space: COMMON, photoId: null, at: new Date().toISOString() });
  this.value = ''; S.cTag = '';
  touch(); draw4();
  var ul = $('comNotes'); ul.scrollTop = ul.scrollHeight;
});
$('comNotes').addEventListener('click', function (e) {
  var li = e.target.closest('li[data-id]'); if (!li) return;
  var n = noteById(li.dataset.id); if (!n) return;
  if (e.target.closest('[data-del]')) { S.doc.notes.splice(S.doc.notes.indexOf(n), 1); touch(); draw4(); return; }
  if (e.target.closest('[data-mt]')) { openTypeMenu(e.target.closest('[data-mt]'), n.id, 'common'); return; }
  if (e.target.closest('[data-mg]')) { openTagMenu(e.target.closest('[data-mg]'), n.id, 'common'); return; }
  if (e.target.closest('[data-edit]')) editNote(li, n, draw4);
});
$('comNotes').addEventListener('dblclick', function (e) {
  var li = e.target.closest('li[data-id]'); if (!li || !e.target.closest('.tx')) return;
  var n = noteById(li.dataset.id); if (n) editNote(li, n, draw4);
});

// ═════════ 반영하기 ═════════
function plan() {
  // 서버 so_계획 과 같은 셈 — 확인 창 숫자용
  var spaces = S.doc.spaces.filter(function (s) { return s.photoIds.length || notesOf(s.name).length; });
  var rest = S.photos.length - sortedCount();
  var notes = S.doc.notes.filter(function (n) { return n.text.trim(); });
  var rec = notes.filter(function (n) { return n.type !== '알고 계셔야 할 것'; }).length;
  var folders = spaces.length + (rest && !spaces.some(function (s) { return s.name === '기타'; }) ? 1 : 0);
  return { notes: notes.length, photos: S.photos.length, rec: rec, folders: folders, rest: rest };
}
function openApply() {
  var p = plan();
  $('mTitle').textContent = S.doc.status === '반영함' ? '다시 반영할까요?' : '반영할까요?';
  $('mSub').textContent = S.doc.status === '반영함' ? '같은 날짜의 노션 기록과 드라이브 정리 폴더를 지금 내용으로 바꿔 씁니다.' : '아래 네 곳에 한 번에 들어갑니다. 고객 페이지에 새로 공개되는 것은 없습니다.';
  $('mRows').innerHTML =
    '<li><span>보고서 초안</span><b>' + p.notes + '줄</b></li>' +
    '<li><span>실측 사진 <small>노션</small></span><b>' + p.photos + '장</b></li>' +
    '<li><span>실측 기록 <small>운영 페이지</small></span><b>' + p.rec + '</b></li>' +
    '<li><span>드라이브 공간 폴더</span><b>' + p.folders + '</b></li>' +
    (p.rest ? '<li><span><small>안 나눈 사진 ' + p.rest + '장은 「기타」로 들어갑니다</small></span></li>' : '');
  $('mBtns').innerHTML = '<button class="ghost" id="mCancel">취소</button><button class="primary" id="mGo">반영하기</button>';
  $('mCancel').onclick = closeModal; $('mGo').onclick = runApply;
  $('modal').classList.remove('hide');
}
function closeModal() { if (!S.applying) $('modal').classList.add('hide'); }
$('modal').addEventListener('click', function (e) { if (e.target === this) closeModal(); });
var STEPS = [['drive', '드라이브 공간 폴더'], ['notion', '노션 실측 사진'], ['ops', '운영 페이지 실측 기록'], ['draft', '실측 보고서 초안']];
function runApply() {
  S.applying = true;
  var st = {}, links = {};
  function row() {
    $('mRows').innerHTML = STEPS.map(function (s) {
      var x = st[s[0]] || {};
      var icon = x.state === 'ok' ? ICON.check.replace('class="ic"', 'class="ic ok"') : x.state === 'bad' ? ICON.alert : x.state === 'run' ? '<span class="spin"></span>' : '';
      var link = links[s[0]] ? '<a href="' + esc(links[s[0]]) + '" target="_blank" rel="noopener">열기' + ICON.out + '</a>' : (x.note ? '<small>' + esc(x.note) + '</small>' : '');
      return '<li><span class="st">' + icon + '</span><span>' + s[1] + (x.err ? '<span class="err">' + esc(x.err) + '</span>' : '') + '</span>' + link + '</li>';
    }).join('');
  }
  $('mTitle').textContent = '반영하는 중'; $('mSub').textContent = '창을 닫지 말아 주세요. 사진이 많으면 몇 분 걸립니다.';
  $('mBtns').innerHTML = '';
  row();
  var data = { sitePageId: S.site, date: S.date };
  function drive(from) {
    st.drive = { state: 'run', note: '' }; row();
    return api('surveyApply', Object.assign({ step: 'drive', from: from }, data), 360000).then(function (r) {
      st.drive.note = r.next + ' / ' + r.total + '장'; row();
      if (!r.done) return drive(r.next);
      links.drive = r.folderUrl; st.drive.state = 'ok';
    });
  }
  function one(name) {
    st[name] = { state: 'run' }; row();
    return api('surveyApply', Object.assign({ step: name }, data), 360000).then(function (r) {
      st[name].state = 'ok'; links[name] = r.pageUrl || r.opsUrl;
    });
  }
  var failed = null;
  function fail(name) { return function (e) { st[name] = { state: 'bad', err: e.message }; failed = failed || name; row(); throw e; }; }
  clearTimeout(saveTimer);
  save().then(function () {
    if ($('savedAt').textContent.indexOf('저장 못함') === 0) throw Object.assign(new Error('먼저 저장이 돼야 반영할 수 있습니다'), { pre: true });
    return drive(0).catch(fail('drive'));
  }).then(function () { return one('notion').catch(fail('notion')); })
    .then(function () { return one('ops').catch(fail('ops')); })
    .then(function () {
      S.doc.status = '반영함'; localBackup(false); counts(); loadList();
      if (localStorage.getItem('dsf_owner') && localStorage.getItem('dsf_owner') !== '대표' && !MOCK) { st.draft = { state: 'ok', note: '대표 키로만 만듭니다' }; row(); return; }
      st.draft = { state: 'run', note: 'AI가 정리하는 중' }; row();
      return api('surveyDraft', data, 360000).then(function (r) {
        if (r.draftUrl) links.draft = r.draftUrl;
        st.draft = { state: 'ok', note: r.skip ? r.skip : r.pan + '판 · 운영 페이지 아래' }; row();
      }).catch(fail('draft'));
    })
    .catch(function (e) { if (e.pre) toast(e.message); })
    .finally(function () {
      S.applying = false;
      $('mTitle').textContent = failed ? '일부를 반영하지 못했습니다' : '반영했습니다';
      $('mSub').textContent = failed ? '빨간 줄의 까닭을 보시고 다시 눌러 주세요. 다시 반영하면 같은 날짜 내용을 바꿔 씁니다.' : '고객 페이지에는 아직 공개되지 않았습니다. 보고서 초안은 운영 페이지에서 고친 뒤 발행하세요.';
      $('mBtns').innerHTML = (failed ? '<button class="ghost" id="mGo">다시 반영하기</button>' : '') +
        (!failed && links.draft ? '<button class="ghost" id="mCancel">닫기</button><a class="primary" href="' + esc(links.draft) + '" target="_blank" rel="noopener">보고서 초안 열기</a>' : '<button class="primary" id="mCancel">닫기</button>');
      $('mCancel').onclick = closeModal; if ($('mGo')) $('mGo').onclick = runApply;
      row();
    });
}

// ═════════ 가짜 서버 (?mock=1) — 화면 확인용 ═════════
var MOCKDB = null;
function mockApi(action, d) {
  if (!MOCKDB) {
    var ph = [];
    for (var i = 0; i < 30; i++) { var mm = 2 + Math.floor(i * 3.3), hh = 10 + Math.floor(mm / 60); mm %= 60; ph.push({ id: 'p' + i, name: p2(hh) + p2(mm) + p2(i * 7 % 60) + '_IMG_' + (5700 + i) + '.jpg', time: p2(hh) + ':' + p2(mm) + ':' + p2(i * 7 % 60) }); }
    MOCKDB = { photos: ph, doc: null, phrases: [{ t: '천장 몰딩 간섭 있음', n: 5 }, { t: '천장고 2300mm', n: 4 }, { t: '분배기 9구 수동식', n: 3 }, { t: '고객이랑 타일 색 정해야 함', n: 2 }] };
  }
  var r;
  if (action === 'surveyOrgList') r = { ok: true, siteName: '상록 라이프2차 PROJECT', surveys: [{ date: '2026-12-17', photos: 30, status: MOCKDB.doc ? MOCKDB.doc.status : '정리 전' }, { date: '2026-11-30', photos: 12, status: '반영함' }] };
  else if (action === 'surveyLoad') r = { ok: true, siteName: '상록 라이프2차', photos: MOCKDB.photos, doc: MOCKDB.doc, phrases: MOCKDB.phrases, tags: SEED_TAGS,
    defaultSpaces: ['현관', '복도', '거실·주방', '거실욕실', '침실 1', '침실 2', '안방', '안방욕실', '드레스룸', '발코니', '다용도실', '창호', '분전함·통신함', '설비', '기타'], lastSpaces: ['현관', '거실·주방', '안방'] };
  else if (action === 'surveySave') { MOCKDB.doc = JSON.parse(JSON.stringify(d.doc)); r = { ok: true, savedAt: new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 19) }; }
  else if (action === 'surveyTags') r = { ok: true, tags: d.tags };
  else if (action === 'surveyPolish') r = { ok: true, model: 'mock', usage: { input: 0, output: 0 }, items: d.items.map(function (x) {
    if (/까지$/.test(x.text)) return { id: x.id, text: x.text, ask: x.ask, opinion: x.opinion, todo: '', cut: true };
    var t = x.text.replace(/있음\.?$/, '있습니다.').replace(/필용/g, '필요').replace(/재 단열/g, '재단열');
    var ask = x.ask, op = x.opinion, todo = '';
    if (d.mode === 'full' && x.type === '정해야 할 것') {
      ask = ask || x.text.replace(/[,.(].*$/, '').slice(0, 18) + ' — 할지';
      var m = t.match(/[^.]*(추천|필요할 것으로 보입니다|좋을 것 같습니다)[^.]*\.?/);
      if (m && !op) { op = m[0].trim(); t = t.replace(m[0], '').trim() || t; }
    }
    if (d.mode === 'full' && /확인이 선행/.test(x.text)) todo = '호환 인터폰 모델 확인';
    return t === x.text && ask === x.ask && op === x.opinion && !todo ? null : { id: x.id, text: t, ask: ask, opinion: op, todo: todo, cut: false };
  }).filter(Boolean) };
  else if (action === 'surveyUploadStart') r = { ok: true, folderId: 'f', existing: [] };
  else if (action === 'surveyUpload') r = { ok: true, fileId: 'x' };
  else if (action === 'surveyApply') r = d.step === 'drive' ? { ok: true, next: Math.min(30, (d.from || 0) + 15), total: 30, done: (d.from || 0) + 15 >= 30, folderUrl: '#' } : { ok: true, pageUrl: '#', opsUrl: '#' };
  else if (action === 'surveyDraft') r = { ok: true, pan: 1, draftUrl: '#' };
  else r = { ok: false, error: 'mock: ' + action };
  return new Promise(function (res) { setTimeout(function () { res(r); }, action === 'surveyApply' ? 500 : 120); });
}
function mockThumb(id) {
  var n = +String(id).replace(/\D/g, '') || 0;
  var hues = [32, 28, 210, 200, 40, 18, 220, 35];
  var h = hues[n % hues.length], l = 72 + (n * 7) % 14;
  var svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 300"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="hsl(' + h + ',22%,' + (l + 8) + '%)"/><stop offset="1" stop-color="hsl(' + h + ',18%,' + (l - 14) + '%)"/></linearGradient></defs>' +
    '<rect width="400" height="300" fill="url(#g)"/><rect x="' + (40 + n * 13 % 200) + '" y="60" width="120" height="170" fill="rgba(255,255,255,.35)"/><rect x="0" y="230" width="400" height="70" fill="rgba(0,0,0,.08)"/></svg>';
  return 'data:image/svg+xml,' + encodeURIComponent(svg);
}

console.log('실측 정리 ' + VER + (MOCK ? ' · 가짜 서버' : ''));
init();
