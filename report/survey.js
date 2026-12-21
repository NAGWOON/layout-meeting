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
var VER = '2026-12-22a';
var Q = new URLSearchParams(location.search);
var MOCK = Q.get('mock') === '1';
var $ = function (id) { return document.getElementById(id); };
var 기록 = [];
function 실측기록() { console.table(기록.slice(-40)); return 기록.slice(-40); }

// 종류 = 어디로 가는지 (1차). 옵션 = 그 안의 꼬리표 (2차, 노션처럼 만들어 쓰고 서버에 남음)
// 12/22 대표 — 「치수」 뺌 (치수는 실측 때 서면에 다 적음). 옛 치수 메모는 불러올 때 「우리 할 일」로 바꿔 보입니다(글은 그대로)
var TYPES = ['알고 계셔야 할 것', '정해야 할 것', '할 일', '설비 위치'];
// 저장 값(왼쪽)은 그대로 두고 보이는 이름만 바꿉니다 (12/17 대표 A안) — 이미 적은 메모·서버와 맞추려고
var LABEL = { '알고 계셔야 할 것': '고객 안내', '정해야 할 것': '고객과 결정', '할 일': '우리 할 일', '치수': '우리 할 일', '설비 위치': '설비 위치' };
function lab(t) { return LABEL[t] || t; }
// 어디로 가는지 — [실측 사진, 고객 보고서, 앱 할 일]  (12/22 운영 페이지 기록 뺌 · 우리 할 일은 앱 현장 화면으로)
var GOES = {
  '알고 계셔야 할 것': [1, 1, 0], '정해야 할 것': [2, 1, 0], '할 일': [0, 0, 1], '치수': [0, 0, 1], '설비 위치': [1, 1, 0]
};
var DEST = {
  '알고 계셔야 할 것': '실측 사진에 표기 · 보고서 「미리 알아두실 것」에 들어감',
  '정해야 할 것': '실측 사진에 ⚠️ 표기 · 보고서 「함께 정할 것」에 들어감',
  '할 일': '앱 현장 화면 할 일 목록에 체크로 · 고객에겐 안 보임',
  '치수': '앱 현장 화면 할 일 목록에 체크로 · 고객에겐 안 보임',
  '설비 위치': '실측 사진에 표기 · 보고서 「집 전체」 설비 위치에 들어감'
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
// 아이콘 — Framework7 Icons (icons-f7.js). 12/18 대표 「애플스럽게」
var ICON = {
  check: f7('check'), x: f7('x'), grip: f7('grip'), right: f7('fwd'), left: f7('back'), out: f7('out'), alert: f7('alert', 'bad')
};
// 내용 표시 타일 (iOS 설정 앱처럼) — 목차 · 메모 종류 고르기 · AI 교정 묶음 제목에만
var TILE = { head: ['doc', '#8E8E93'], common: ['house', '#8E8E93'], details: ['search', '#007AFF'], notice: ['pin', '#FF9500'], decisions: ['ok', '#34C759'],
  photos: ['photos', '#5856D6'], todo: ['wrench', '#636366'], size: ['ruler', '#5AC8FA'], equip: ['bolt', '#FFCC00'], money: ['', '#FF3B30'], sug: ['pencil', '#007AFF'], check: ['excl', '#FF9500'] };
function tile(k, sm) { var x = TILE[k]; return '<span class="tile' + (sm ? ' sm' : '') + '" style="background:' + x[1] + '">' + (x[0] ? f7(x[0]) : '<b>₩</b>') + '</span>'; }
var TYPE_TILE = { '알고 계셔야 할 것': 'notice', '정해야 할 것': 'decisions', '할 일': 'todo', '치수': 'size', '설비 위치': 'equip' };
Array.prototype.forEach.call(document.querySelectorAll('i[data-f7]'), function (el) { el.outerHTML = f7(el.dataset.f7); });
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
    if (S.mode === 'organize' && S.doc && S.step > 1) { S.step--; orgDraw(); return; }
    if (S.mode === 'organize' && !wide()) go('upload');
    else location.href = './index.html';
  };
  $('fwdBtn').onclick = function () { if (S.mode === 'organize' && S.doc && S.step < 4) { S.step++; orgDraw(); } };
  $('shareBtn').onclick = function () {
    var u = location.href;
    (navigator.clipboard ? navigator.clipboard.writeText(u) : Promise.reject()).then(function () { toast('이 화면 주소를 복사했습니다'); }, function () { prompt('이 화면 주소', u); });
  };
  $('moreBtn').onclick = function () {
    if (!$('moreMenu').classList.contains('hide')) { closeMenus(); return; }
    closeMenus();
    $('moreMenu').innerHTML = '<div class="it" data-m="up"><div class="t"><b>실측 올리기</b></div></div>' +
      (S.photoRoot ? '<div class="it" data-m="drive"><div class="t"><b>드라이브 사진 폴더 열기</b></div></div>' : '') +
      '<div class="it" data-m="home"><div class="t"><b>현장 보고로 돌아가기</b></div></div>';
    placeMenu($('moreMenu'), this);
    var r = this.getBoundingClientRect(); $('moreMenu').style.left = Math.max(10, r.right - $('moreMenu').offsetWidth) + 'px';
  };
  $('moreMenu').onclick = function (e) {
    var it = e.target.closest('[data-m]'); if (!it) return; closeMenus();
    if (it.dataset.m === 'up') go('upload');
    if (it.dataset.m === 'drive') window.open(S.photoRoot, '_blank', 'noopener');
    if (it.dataset.m === 'home') location.href = './index.html';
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
  $('crumbHere').textContent = mode === 'upload' ? '실측 올리기' : (S.date ? md(S.date) + ' 실측' : '실측 정리');
  document.querySelector('.surface').classList.toggle('up', mode !== 'organize');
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
  $('crumbHere').textContent = md(S.date) + ' 실측'; $('orgSub').textContent = '불러오는 중…'; S.doc = null; S.proofTried = false; S.srvNew = false;
  ['s1', 's2', 's3', 's4'].forEach(function (s) { $(s).classList.add('hide'); });
  api('surveyLoad', { sitePageId: S.site, date: S.date }, 60000).then(function (r) {
    S.photos = r.photos || []; $('orgSub').textContent = '';
    S.srvNew = !!r.proof;   // 12/18 서버(AI 교정·새 보고서 초안)가 올라가 있는지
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
    doc.notes.forEach(function (n) { if (n && n.type === '치수') { n.type = '할 일'; n.was = '치수'; } });   // 12/22 옛 치수 메모 → 우리 할 일 (글은 그대로)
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
  var live = d.notes.filter(function (n) { return String(n.text || '').trim() && !n.hide; }).length;
  $('c1').textContent = sp; $('c2').textContent = sorted + '/' + S.photos.length; $('c3').textContent = live || '';
  $('c4').textContent = '';
  $('nextBtn').textContent = d.status === '반영함' ? '고객 보고서에 다시 올리기' : '고객 보고서에 올리기';
  $('backBtn').disabled = false; $('fwdBtn').disabled = S.step >= 4;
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
$('nextBtn').onclick = function () {
  if (!S.doc) return;
  if (S.step < 4) { S.step = 4; orgDraw(); toast('올리기 전에 보고서를 한 번 보세요'); return; }
  if (!S.srvNew) { toast('서버 업데이트 뒤 사용할 수 있어요'); return; }
  openApply();
};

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
      '<i>·</i><button data-mp title="붙은 사진 바꾸기">' + (k >= 0 ? '사진 ' + (k + 1) : '<span class="wh">공간 전체</span>') + '</button><i>·</i><button data-edit>고치기</button>' +
      (n.hide ? '<i>·</i><button data-unhide title="마무리에서 보고서에서 뺀 줄입니다">보고서에서 뺌 — 되돌리기</button>' : '') + '</div>' +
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
  $('guide').innerHTML = '<div class="gh"><span></span><span>실측 사진</span><span>보고서</span><span>앱 할 일</span></div>' +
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
  ['moreMenu'].forEach(function (k) { $(k).classList.add('hide'); });
  ['typeBtn', 'tagBtn'].forEach(function (k) { $(k).classList.remove('open'); });
  S.menuFor = null;
}
function openTypeMenu(anchor, noteId, ctx) {
  closeMenus(); S.menuFor = noteId || null; S.menuCtx = ctx || 'memo';
  var cur = noteId ? noteById(noteId).type : (S.menuCtx === 'common' ? S.cType : S.curType);
  $('typeMenu').innerHTML = '<div class="mhead">어떤 메모인가요</div>' + TYPES.map(function (t) {
    return '<div class="it' + (t === cur ? ' cur' : '') + '" data-v="' + esc(t) + '">' + tile(TYPE_TILE[t], 1) + '<div class="t"><b>' + esc(lab(t)) + '</b><small>' + esc(DEST[t]) + '</small></div>' + ICON.check + '</div>';
  }).join('');
  $('typeMenu').querySelectorAll('.it > .ic').forEach(function (x) { x.classList.add('ck'); });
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
function focusIn(ctx) { var el = $('noteIn'); if (el && el.offsetParent && S.step === 3) el.focus(); }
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
  if (e.target.closest('.menu') || e.target.closest('#moreBtn') || e.target.closest('.pick') || e.target.closest('[data-mt]') || e.target.closest('[data-mg]') || e.target.closest('[data-mp]') || e.target.closest('[data-ct]')) return;
  closeMenus();
});
document.addEventListener('keydown', function (e) { if (e.key === 'Escape') closeMenus(); });
function detect(t) {
  if (/알아보|알아봐|물어보|연락|확인하기|확인 필요/.test(t)) return '할 일';
  if (/정해야|결정|고객(이랑|과)|선택/.test(t)) return '정해야 할 것';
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
  if (e.target.closest('[data-unhide]')) { n.hide = false; delete n.mergedInto; touch(); drawNotes(); return; }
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

// ── 4. 마무리 — 노션 보고서 미리보기 (12/18 대표 승인 시안) ──
//  가운데 종이 = report-model.js 의 rm_모델 — 노션에 올리는 초안(SurveyReport.gs)도 같은 함수로 만듭니다.
//  AI 는 본문 문장을 다시 쓰지 않습니다: 오탈자 고침(파란 밑줄, 누르면 원래 글자) · 다듬기 제안 · 확인할 곳 · 짧은 이름표만.
var DEC = '정해야 할 것', KNOW = '알고 계셔야 할 것', EQUIP = '설비 위치';
function ai() { var A = S.doc.ai = S.doc.ai || {}; A.items = A.items || {}; A.sug = A.sug || []; A.checks = A.checks || []; A.spaces = A.spaces || {}; return A; }
function model() { return rm_모델(S.doc, { siteName: S.siteName, date: S.date }); }
function inReport(n) { return n && !n.hide && rm_글(n) && (n.type === KNOW || n.type === DEC || n.type === EQUIP); }
function fmtDay(d) { return d ? d.replace(/-/g, '. ') : ''; }
/** 바뀐 덩어리 — 글자 단위 LCS 로 [같음 | {a 원래, b 고친}] */
function hunks(a, b) {
  if (a === b) return [{ eq: a }];
  var n = a.length, m = b.length;
  if (n * m > 400000) return [{ a: a, b: b }];
  var L = []; for (var i = 0; i <= n; i++) L.push(new Int16Array(m + 1));
  for (i = n - 1; i >= 0; i--) for (var j = m - 1; j >= 0; j--) L[i][j] = a[i] === b[j] ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1]);
  var out = [], cur = null, i2 = 0, j2 = 0;
  function put(kind, ca, cb) {
    if (kind === 'eq') { if (!cur || cur.eq == null) { cur = { eq: '' }; out.push(cur); } cur.eq += ca; }
    else { if (!cur || cur.eq != null) { cur = { a: '', b: '' }; out.push(cur); } cur.a += ca; cur.b += cb; }
  }
  while (i2 < n || j2 < m) {
    if (i2 < n && j2 < m && a[i2] === b[j2]) { put('eq', a[i2]); i2++; j2++; }
    else if (j2 >= m || (i2 < n && L[i2 + 1][j2] >= L[i2][j2 + 1])) { put('ch', a[i2], ''); i2++; }
    else { put('ch', '', b[j2]); j2++; }
  }
  return out;
}
function fixedItem(n) { var it = n && S.doc.ai && S.doc.ai.items && S.doc.ai.items[n.id]; return it && it.src === rm_글(n) && it.fixed && it.fixed !== it.src ? it : null; }
function lineHtml(id, text) {
  var n = noteById(id), it = fixedItem(n);
  if (!it) return esc(text);
  return hunks(it.src, it.fixed).map(function (h, i) {
    if (h.eq != null) return esc(h.eq);
    return '<u class="fx' + (h.b ? '' : ' gap') + '" data-h="' + i + '" title="원래: ' + esc(h.a ? '「' + h.a + '」' : '없음') + ' — 누르면 원래 글자로">' + esc(h.b) + '</u>';
  }).join('');
}
/** 숫자+단위만 굵게 (노션과 같은 규칙 rm_조각) — 태그 밖 글자에만 */
function nums(html) {
  return html.split(/(<[^>]+>)/).map(function (s) {
    if (!s || s.charAt(0) === '<') return s;
    RM_숫자단위.lastIndex = 0;
    return s.replace(RM_숫자단위, function (m) { return '<b class="num">' + m + '</b>'; });
  }).join('');
}
function ln(l, noMoney) { return '<span class="ln" data-line="' + l.id + '">' + nums(lineHtml(l.id, l.text)) + '</span>' + (l.money && !noMoney ? ' 💰' : ''); }
function lb(id, k, v, ph) { return '<span class="lb' + (v ? '' : ' lbph') + '" data-lid="' + id + '" data-k="' + k + '">' + (v ? esc(v) : (ph || '—')) + '</span>'; }
function sechead(id, name) { return '<h2 class="h2" id="' + id + '">' + esc(name) + '</h2>'; }
function draw4() {
  var R = model();
  drawToc(R); drawPaper(R); drawProof();
  if (S.srvNew && !S.doc.ai && !S.proofTried) { S.proofTried = true; runProof(true); }
}
function drawPaper(R) {
  var open = {}; Array.prototype.forEach.call($('paper').querySelectorAll('details[open][data-k]'), function (d) { open[d.dataset.k] = 1; });
  var S2 = rm_요약(R);
  var h = '<div class="pg-icon">📋</div><h1 class="pg-title" id="sec-head">' + esc(R.title.replace(/ 현장실측 보고서$/, ' · 현장실측 보고서')) + '</h1>' +
    '<p class="pg-meta">실측 ' + esc(String(R.date || '').replace(/-/g, '.')) + ' · 다시필디자인 · 공간 ' + R.spaceCount + ' · 사진 ' + R.photos + '</p>' +
    '<div class="cols top"><div class="callout grey sum"><span class="ce">📋</span><div>' + esc(S2.lead) + '<b>' + esc(S2.dec) + '</b>' + esc(S2.mid) + '<b>' + esc(S2.know) + '</b>' + esc(S2.tail) +
    '<div class="gr">' + esc(S2.stats) + '</div></div></div>' +
    '<div class="ntoc">' + [['sec-common', RM_장.common, R.common.length || R.equip.length], ['sec-details', RM_장.details, R.details.length], ['sec-notice', RM_장.notice, R.notice.length], ['sec-decisions', RM_장.decisions, R.decisions.length]]
      .filter(function (x) { return x[2]; }).map(function (x) { return '<a data-go="' + x[0] + '">' + esc(x[1]) + '</a>'; }).join('') + '</div></div>';
  var any = R.common.length || R.equip.length || R.details.length;
  if (R.common.length || R.equip.length) {
    h += sechead('sec-common', RM_장.common);
    R.common.forEach(function (c) {
      h += '<details class="h3" data-k="c' + c.id + '"' + (open['c' + c.id] ? ' open' : '') + '><summary>' + lb(c.id, 'label', c.title) + (c.money ? ' 💰' : '') + '</summary><div class="tbody">' +
        '<div class="callout blue"><span class="ce">💡</span><div>' + ln({ id: c.id, text: c.text }) + '</div></div></div></details>';
    });
    if (R.equip.length) {
      h += '<details class="h3" data-k="equip"' + (open.equip ? ' open' : '') + '><summary>🔌 설비 위치 <span class="gr">참고 정보</span></summary><div class="tbody"><ul>' +
        R.equip.map(function (e) { return '<li><b>' + esc(e.where) + '</b> — ' + ln(e) + '</li>'; }).join('') + '</ul></div></details>';
    }
  }
  if (R.details.length) {
    h += sechead('sec-details', RM_장.details) + '<p class="gp">항목을 누르면 설명과 사진이 펼쳐집니다.</p>';
    R.details.forEach(function (d) {
      var 글 = d.lines.map(function (l) { return l.money ? '<div class="callout yellow"><span class="ce">💰</span><div>' + ln(l, true) + '</div></div>' : '<ul><li>' + ln(l) + '</li></ul>'; }).join('');
      var A = [], B = [];
      d.photos.forEach(function (id, i) { (i % 2 ? B : A).push('<img src="' + thumb(id, 480) + '" alt="" loading="lazy">'); });
      var body = d.photos.length ? '<div class="cols c' + (B.length ? 3 : 2) + '"><div>' + 글 + '</div><div class="pcol">' + A.join('') + '</div>' + (B.length ? '<div class="pcol">' + B.join('') + '</div>' : '') + '</div>' : 글;
      h += '<details data-k="d' + esc(d.space) + '"' + (open['d' + d.space] ? ' open' : '') + '><summary><span><span class="no">' + d.no + '</span>  ' + (d.emoji ? d.emoji + ' ' : '') + '<b>' + esc(rm_공간이름(d.space)) + '</b> <span class="gr">— ' +
        '<span class="lb" data-sp="' + esc(d.space) + '">' + esc(d.summary) + '</span></span>' + (d.money ? ' 💰' : '') + '</span></summary><div class="tbody">' + body + '</div></details>';
    });
  }
  if (R.notice.length) {
    h += sechead('sec-notice', RM_장.notice) +
      '<table><thead><tr><th>항목</th><th>안내 내용</th></tr></thead><tbody>' + R.notice.map(function (r) {
        return '<tr><td class="c1"><span class="gr">' + esc(r.space) + '</span>  ' + lb(r.id, 'label', r.item) + (r.money ? ' 💰' : '') + '</td><td>' + ln({ id: r.id, text: r.text }) + '</td></tr>';
      }).join('') + '</tbody></table>';
  }
  if (R.decisions.length) {
    var op = R.decisions.some(function (r) { return r.opinion; });
    h += sechead('sec-decisions', RM_장.decisions) +
      '<table class="dec' + (op ? '' : ' noop') + '"><thead><tr><th>정할 것</th><th>선택지</th><th class="opc">다시필 의견' + (op ? '' : ' <small>비어 있으면 노션에선 빠짐</small>') + '</th><th>결정 내용</th></tr></thead><tbody>' + R.decisions.map(function (r) {
        return '<tr><td class="c1"><span class="gr">' + esc(r.space) + '</span>  ' + lb(r.id, 'label', r.name) + (r.money ? ' 💰' : '') + '</td><td>' + lb(r.id, 'options', r.options) + '</td><td class="opc">' + lb(r.id, 'opinion', r.opinion) + '</td><td></td></tr>';
      }).join('') + '</tbody></table>';
  }
  if (!any && !R.notice.length && !R.decisions.length) h += '<p class="empty">메모 단계에서 「고객 안내」 「고객과 결정」 「설비 위치」로 적은 줄이 여기 보고서로 모입니다.</p>';
  h += '<div class="callout grey end" id="sec-photos"><span class="ce">📷</span><div>실측 원본 사진 전체 — <span class="mention">↗ 실측 사진</span><div class="gr">' + esc(RM_다음단계) + '</div></div></div>';
  var keep = $('paperWrap').scrollTop;
  $('paper').innerHTML = h;
  $('paperWrap').scrollTop = keep;
  if (S.hl) { var el = $('paper').querySelector('[data-line="' + S.hl + '"]'); if (el) el.classList.add('hl'); }
}
var TOC = [['sec-head', 'head', '실측 개요'], ['sec-common', 'common', '집 전체'], ['sec-details', 'details', '공간별 실측'], ['sec-notice', 'notice', '미리 알아두실 것'], ['sec-decisions', 'decisions', '함께 정할 것'], ['sec-photos', 'photos', '실측 사진']];
function drawToc(R) {
  var n = { 'sec-head': '', 'sec-common': R.common.length + (R.equip.length ? 1 : 0), 'sec-details': R.details.length, 'sec-notice': R.notice.length, 'sec-decisions': R.decisions.length, 'sec-photos': R.photos };
  $('toc').innerHTML = '<div class="toch">보고서 목차</div>' + TOC.map(function (x) {
    var off = n[x[0]] === 0;
    return '<a data-sec="' + x[0] + '" class="' + (off ? 'off' : '') + (S.tocOn === x[0] ? ' on' : '') + '">' + tile(x[1]) + '<span>' + x[2] + '</span><span class="n">' + n[x[0]] + '</span></a>';
  }).join('') +
    '<div class="outs"><div class="toch">보고서 밖으로</div>' +
    '<a class="plain">' + tile('todo') + '<span>우리 할 일</span><span class="n">' + (R.outside.todo + R.outside.size) + '</span></a>' +
    '<p class="tocnote">앱 현장 화면 할 일 목록으로 갑니다</p></div>';
}
$('toc').onclick = function (e) {
  var a = e.target.closest('[data-sec]'); if (!a || a.classList.contains('off')) return;
  var el = $(a.dataset.sec); if (!el) return;
  S.tocOn = a.dataset.sec; tocMark();
  $('paperWrap').scrollTo({ top: el.offsetTop - 14, behavior: 'smooth' });
};
function tocMark() { Array.prototype.forEach.call($('toc').querySelectorAll('[data-sec]'), function (a) { a.classList.toggle('on', a.dataset.sec === S.tocOn); }); }
$('paperWrap').addEventListener('scroll', function () {
  var top = this.scrollTop + 60, on = 'sec-head';
  TOC.forEach(function (x) { var el = $(x[0]); if (el && el.offsetTop <= top) on = x[0]; });
  if (this.scrollTop + this.clientHeight >= this.scrollHeight - 4) on = 'sec-photos';
  if (on !== S.tocOn) { S.tocOn = on; tocMark(); }
});
$('openAll').onclick = function () {
  var ds = $('paper').querySelectorAll('details'), all = Array.prototype.every.call(ds, function (d) { return d.open; });
  Array.prototype.forEach.call(ds, function (d) { d.open = !all; });
  this.textContent = all ? '모두 펼치기' : '모두 접기';
};

// ── 종이에서 바로 고치기 ──
function itemFor(n) {
  var A = ai(), it = A.items[n.id], t = rm_글(n);
  if (!it) it = A.items[n.id] = { src: t, fixed: t, label: '', options: '', opinion: '' };
  else if (it.src !== t) { it.src = t; it.fixed = t; it.dirty = true; }
  return it;
}
$('paper').addEventListener('click', function (e) {
  if (e.target.closest('[contenteditable="true"], textarea')) return;
  var go = e.target.closest('[data-go]');
  if (go) { var el = $(go.dataset.go); if (el) $('paperWrap').scrollTo({ top: el.offsetTop - 14, behavior: 'smooth' }); return; }
  var fx = e.target.closest('u.fx');
  if (fx) { e.preventDefault(); revertHunk(fx.closest('.ln').dataset.line, +fx.dataset.h); return; }
  var l = e.target.closest('.ln');
  if (l) { e.preventDefault(); editLine(l); return; }
  var b = e.target.closest('.lb');
  if (b) { e.preventDefault(); editLabel(b); }
});
function revertHunk(id, k) {
  var n = noteById(id), it = fixedItem(n); if (!it) return;
  it.fixed = hunks(it.src, it.fixed).map(function (h, i) { return h.eq != null ? h.eq : (i === k ? h.a : h.b); }).join('');
  touch(); draw4();
}
// 본문 한 줄 — 메모 원문을 고칩니다. Enter 저장 · Esc 취소 · 다 지우면 보고서에서 뺌
function editLine(el) {
  var n = noteById(el.dataset.line); if (!n) return;
  var shown = rm_본문(S.doc, n);
  var ta = document.createElement('textarea'); ta.className = 'edit'; ta.rows = 1; ta.value = shown;
  el.replaceWith(ta);
  var fit = function () { ta.style.height = 'auto'; ta.style.height = ta.scrollHeight + 'px'; };
  fit(); ta.focus(); ta.setSelectionRange(ta.value.length, ta.value.length);
  var done = false;
  var finish = function (keep) {
    if (done) return; done = true;
    var v = ta.value.replace(/\s+/g, ' ').trim();
    if (keep && v !== shown) {
      if (!v) { n.hide = true; toast('보고서에서 뺐습니다 — 메모 단계에서 되돌릴 수 있습니다'); }
      else {
        n.text = v;
        var it = itemFor(n);
        if (it.opinion && v.indexOf(it.opinion) < 0) it.opinion = '';
        if (it.options && it.options.split('/').some(function (w) { return v.replace(/\s/g, '').indexOf(w.replace(/\s/g, '')) < 0; })) it.options = '';
        it.dirty = true;
      }
      touch();
    }
    draw4();
  };
  ta.addEventListener('input', fit);
  ta.addEventListener('keydown', function (e) {
    if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); finish(true); }
    if (e.key === 'Escape') { e.preventDefault(); finish(false); }
  });
  ta.addEventListener('blur', function () { finish(true); });
}
// 이름표 · 선택지 · 다시필 의견 · 공간 한 줄 요약
function editLabel(el) {
  var was = el.classList.contains('lbph') ? '' : el.textContent;
  el.textContent = was; el.classList.remove('lbph');
  el.contentEditable = 'true'; el.focus();
  var r = document.createRange(); r.selectNodeContents(el); var s = getSelection(); s.removeAllRanges(); s.addRange(r);
  var done = false;
  var finish = function (keep) {
    if (done) return; done = true;
    var v = el.textContent.replace(/\s+/g, ' ').trim();
    if (keep && v !== was) {
      if (el.dataset.sp) { ai().spaces[el.dataset.sp] = { summary: v, human: true }; }
      else {
        var n = noteById(el.dataset.lid);
        if (n) { var it = itemFor(n); it[el.dataset.k] = v; if (el.dataset.k === 'label') it.human = true; }
      }
      touch();
    }
    draw4();
  };
  el.onkeydown = function (e) {
    if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); finish(true); }
    if (e.key === 'Escape') { e.preventDefault(); finish(false); }
  };
  el.onblur = function () { finish(true); };
}
function focusLine(id) {
  var el = $('paper').querySelector('[data-line="' + id + '"]'); if (!el) return;
  for (var d = el.closest('details'); d; d = d.parentElement && d.parentElement.closest('details')) d.open = true;
  Array.prototype.forEach.call($('paper').querySelectorAll('.hl'), function (x) { x.classList.remove('hl'); });
  el.classList.add('hl'); S.hl = id;
  var w = $('paperWrap'), top = el.getBoundingClientRect().top - w.getBoundingClientRect().top + w.scrollTop;
  w.scrollTo({ top: Math.max(0, top - w.clientHeight / 3), behavior: 'smooth' });
}

// ── 오른쪽 · AI 교정 ──
function where(id) {
  var n = noteById(id); if (!n) return '';
  var it = S.doc.ai && S.doc.ai.items[id];
  return rm_공간이름(n.space) + ' · ' + (it && it.label ? it.label : rm_이름(S.doc, n));
}
function liveSug() {
  return (S.doc.ai ? S.doc.ai.sug : []).map(function (s, i) { s.i = i; return s; }).filter(function (s) {
    var n = noteById(s.id); return !s.state && inReport(n) && rm_본문(S.doc, n).indexOf(s.from) >= 0;
  });
}
function liveChecks() {
  return (S.doc.ai ? S.doc.ai.checks : []).map(function (c, i) { c.i = i; return c; }).filter(function (c) {
    return !c.state && c.ids.every(function (id) { return inReport(noteById(id)); });
  });
}
function drawProof() {
  var A = S.doc.ai || null, el = $('proof');
  var notes = S.doc.notes.filter(inReport);
  var head = '<div class="pfhead"><div><b>AI 교정</b><span>' + (A && A.at ? esc(A.at) + ' · 메모 ' + (A.lines || notes.length) + '줄' : '메모 ' + notes.length + '줄') + '</span></div>' +
    (S.srvNew ? '<button class="pill" id="pfAgain"' + (S.proofing ? ' disabled' : '') + '>' + (A && A.at ? '다시' : '돌리기') + '</button>' : '') + '</div>';
  if (!S.srvNew) { el.innerHTML = head + '<p class="pfnote">서버 업데이트 뒤 사용할 수 있어요</p>'; return; }
  var fixes = notes.filter(function (n) { return fixedItem(n); }).length, sugs = liveSug(), chks = liveChecks();
  var h = head;
  if (S.proofing) h += '<div class="pfrun"><div class="bar"><i></i></div>메모 ' + notes.length + '줄을 읽고 있습니다 · 1분쯤 걸립니다</div>';
  if (S.proofErr) h += '<p class="pferr">교정하지 못했습니다 — ' + esc(S.proofErr) + '</p>';
  h += '<div class="nums"><div><b>' + fixes + '</b><span>오탈자 고침</span></div><div><b>' + sugs.length + '</b><span>다듬기 제안</span></div><div><b>' + chks.length + '</b><span>확인할 곳</span></div></div>' +
    '<p class="pfhint">고친 글자는 <u>파란 밑줄</u>. 누르면 원래 글자로 돌아갑니다.</p>';
  var more = S.pfMore || {};
  h += '<div class="grp"><div class="gh">' + tile('sug', 1) + '다듬기 <span class="n">' + (sugs.length || '') + '</span></div><div class="glist">' +
    (sugs.length ? sugs.slice(0, more.sug ? 99 : 2).map(function (s) {
      return '<div class="row' + (S.hl === s.id ? ' cur' : '') + '" data-sg="' + s.i + '"><div class="loc">' + esc(where(s.id)) + '</div><div class="was">' + esc(s.from) + '</div><div class="to">' + esc(s.to) + '</div>' +
        (s.why ? '<div class="why">' + esc(s.why) + '</div>' : '') + '<div class="acts"><button class="c" data-act="take">바꾸기</button><button class="t" data-act="keep">그대로</button></div></div>';
    }).join('') + (sugs.length > 2 && !more.sug ? '<div class="more" data-more="sug"><span>' + (sugs.length - 2) + '개 더 보기</span>' + f7('fwd') + '</div>' : '')
      : '<div class="gnone">' + (A && A.at ? '다듬을 곳이 없습니다' : '교정을 돌리면 여기에 나옵니다') + '</div>') + '</div></div>';
  var ACT = {
    cut: function (c) { return c.ids.length > 1 ? [['merge', '한 줄로 합치기'], ['keep', '따로 두기']] : [['edit', '메모 고치기'], ['keep', '그대로']]; },
    dup: function () { return [['merge', '한 줄로 합치기'], ['keep', '따로 두기']]; },
    type: function () { return [['know', '알릴 것으로 옮기기'], ['keep', '그대로']]; },
    noask: function () { return [['edit', '메모 고치기'], ['drop', '빼기']]; }
  };
  h += '<div class="grp"><div class="gh">' + tile('check', 1) + '확인할 곳 <span class="n">' + (chks.length || '') + '</span></div><div class="glist">' +
    (chks.length ? chks.slice(0, more.chk ? 99 : 2).map(function (c) {
      var acts = (ACT[c.kind] || ACT.noask)(c);
      return '<div class="row chk' + (S.hl === c.ids[0] ? ' cur' : '') + '" data-ck="' + c.i + '"><span class="dot"></span><div class="loc">' + esc(where(c.ids[0])) + '</div><div class="cmsg">' + esc(c.msg) + '</div>' +
        '<div class="acts"><button class="c" data-act="' + acts[0][0] + '">' + acts[0][1] + '</button><button class="t" data-act="' + acts[1][0] + '">' + acts[1][1] + '</button></div></div>';
    }).join('') + (chks.length > 2 && !more.chk ? '<div class="more" data-more="chk"><span>' + (chks.length - 2) + '개 더 보기</span>' + f7('fwd') + '</div>' : '')
      : '<div class="gnone">' + (A && A.at ? '확인할 곳이 없습니다' : '교정을 돌리면 여기에 나옵니다') + '</div>') + '</div></div>';
  if (A && A.cost) h += '<p class="pfhint">지난 교정 비용 약 ' + A.cost + '원</p>';
  el.innerHTML = h;
}
$('proof').addEventListener('click', function (e) {
  if (e.target.closest('#pfAgain')) { runProof(false); return; }
  var m = e.target.closest('[data-more]'); if (m) { S.pfMore = S.pfMore || {}; S.pfMore[m.dataset.more] = 1; drawProof(); return; }
  var A = S.doc.ai; if (!A) return;
  var sg = e.target.closest('[data-sg]'), ck = e.target.closest('[data-ck]'), act = e.target.closest('[data-act]');
  if (sg) {
    var s = A.sug[+sg.dataset.sg]; if (!s) return;
    if (!act) { focusLine(s.id); drawProof(); return; }
    if (act.dataset.act === 'take') {
      var n = noteById(s.id), it = itemFor(n), base = rm_본문(S.doc, n);
      if (base.indexOf(s.from) >= 0) { it.fixed = base.replace(s.from, s.to); }
      s.state = 'took';
    } else s.state = 'kept';
    touch(); draw4(); return;
  }
  if (ck) {
    var c = A.checks[+ck.dataset.ck]; if (!c) return;
    if (!act) { focusLine(c.ids[0]); drawProof(); return; }
    var a = act.dataset.act, n1 = noteById(c.ids[0]), n2 = noteById(c.ids[1]);
    if (a === 'keep') c.state = 'kept';
    if (a === 'know' && n1) { n1.type = KNOW; c.state = 'done'; toast('「고객 안내」로 옮겼습니다'); }
    if (a === 'drop' && n1) { n1.hide = true; c.state = 'done'; toast('보고서에서 뺐습니다 — 메모 단계에서 되돌릴 수 있습니다'); }
    if (a === 'merge' && n1 && n2) {
      // 끊긴 줄은 온전한 줄만 남기고, 겹친 줄은 앞 줄에 뒷 줄 글을 (이미 들어 있지 않으면) 이어 붙입니다
      var keep = c.kind === 'cut' ? n2 : n1, drop = c.kind === 'cut' ? n1 : n2;
      var sq = function (x) { return rm_글(x).replace(/\s/g, ''); };
      if (c.kind !== 'cut' && sq(keep).indexOf(sq(drop)) < 0) { keep.text = rm_본문(S.doc, keep) + ' ' + rm_본문(S.doc, drop); itemFor(keep).dirty = true; }
      drop.hide = true; drop.mergedInto = keep.id; c.state = 'done';
      toast('한 줄로 합쳤습니다 — 메모 단계에서 되돌릴 수 있습니다');
    }
    if (a === 'edit') { c.state = 'done'; touch(); draw4(); focusLine(c.ids[0]); var el = $('paper').querySelector('[data-line="' + c.ids[0] + '"]'); if (el) editLine(el); return; }
    touch(); draw4();
  }
});
function runProof(auto) {
  if (S.proofing || !S.srvNew) return;
  var A = ai(), notes = S.doc.notes.filter(inReport);
  var redo = function (n) { var it = A.items[n.id]; return !it || it.src !== rm_글(n) || !!it.dirty || !it.done; };
  var lines = notes.map(function (n) { return { id: n.id, space: n.space, type: n.type, text: rm_글(n), redo: redo(n) }; });
  var R = model();
  var want = R.details.filter(function (d) {
    var s = A.spaces[d.space]; if (s && s.human) return false;
    return !s || !s.summary || d.lines.some(function (l) { return redo(noteById(l.id)); });
  }).map(function (d) { return d.space; });
  if (!lines.some(function (l) { return l.redo; }) && !want.length) { if (!auto) toast('바뀐 줄이 없습니다 — 지난 교정 그대로입니다'); return; }
  S.proofing = true; S.proofErr = ''; drawProof();
  var sent = {}; lines.forEach(function (l) { if (l.redo) sent[l.id] = l.text; });
  api('surveyProof', { lines: lines, spaces: want }, 240000).then(function (r) {
    (r.items || []).forEach(function (x) {
      var n = noteById(x.id); if (!n || rm_글(n) !== x.src) return;    // 그사이 고친 줄은 버립니다
      var old = A.items[x.id] || {};
      A.items[x.id] = { src: x.src, fixed: x.fixed, label: old.human ? old.label : (x.label || old.label || ''), human: old.human, options: x.options, opinion: x.opinion, done: 1 };
    });
    Object.keys(sent).forEach(function (id) { var it = A.items[id]; if (it && it.src === sent[id]) { it.dirty = false; it.done = 1; } });
    A.sug = A.sug.filter(function (s) { return !sent[s.id]; }).concat((r.sug || []).map(function (s) { return { id: s.id, from: s.from, to: s.to, why: s.why || '', state: '' }; }));
    A.checks = A.checks.filter(function (c) { return !c.ids.some(function (id) { return sent[id]; }); })
      .concat((r.checks || []).map(function (c) { return { ids: c.ids, kind: c.kind, msg: c.msg, state: '' }; }));
    (r.spaces || []).forEach(function (s) { if (!(A.spaces[s.space] && A.spaces[s.space].human)) A.spaces[s.space] = { summary: s.summary }; });
    var d = new Date(); A.at = p2(d.getHours()) + ':' + p2(d.getMinutes()); A.lines = lines.length;
    if (r.usage) A.cost = Math.round((r.usage.input * 5 + r.usage.output * 25) / 1e6 * 1450);
    S.pfMore = {};
    touch();
  }).catch(function (e) { S.proofErr = e.message; }).finally(function () { S.proofing = false; if (S.step === 4) draw4(); });
}

// ═════════ 반영하기 ═════════
function plan() {
  // 서버 so_계획 과 같은 셈 — 확인 창 숫자용
  var spaces = S.doc.spaces.filter(function (s) { return s.photoIds.length || notesOf(s.name).length; });
  var rest = S.photos.length - sortedCount();
  var notes = S.doc.notes.filter(function (n) { return n.text.trim(); });
  var todo = notes.filter(function (n) { return n.type === '할 일' || n.type === '치수'; }).length;
  var folders = spaces.length + (rest && !spaces.some(function (s) { return s.name === '기타'; }) ? 1 : 0);
  return { notes: notes.length, photos: S.photos.length, todo: todo, folders: folders, rest: rest };
}
function openApply() {
  var p = plan();
  // 12/21 — 운영 페이지 초안 없이 고객 「📋 현장실측 보고서」 본문을 바로 바꿉니다 (대표 결정)
  var again = S.doc.status === '반영함';
  $('mTitle').textContent = again ? '이미 올린 보고서를 덮어씁니다' : '고객 보고서에 올릴까요?';
  $('mSub').textContent = again
    ? '고객 페이지 「📋 현장실측 보고서」를 지금 내용으로 바꿉니다. 지난 내용은 노션 「페이지 기록」에 남습니다.'
    : '고객 페이지 「📋 현장실측 보고서」 본문이 이 보고서로 바뀝니다(전에 있던 안내 문구 포함). 고객은 링크를 받아야 볼 수 있습니다.';
  $('mRows').innerHTML =
    '<li><span>고객 실측 보고서 <small>📋 고객 페이지</small></span><b>' + p.notes + '줄</b></li>' +
    '<li><span>실측 사진 <small>노션</small></span><b>' + p.photos + '장</b></li>' +
    '<li><span>우리 할 일 <small>앱 현장 화면</small></span><b>' + p.todo + '줄</b></li>' +
    '<li><span>드라이브 공간 폴더</span><b>' + p.folders + '</b></li>' +
    (p.rest ? '<li><span><small>안 나눈 사진 ' + p.rest + '장은 「기타」로 들어갑니다</small></span></li>' : '');
  $('mBtns').innerHTML = '<button class="ghost" id="mCancel">취소</button><button class="primary" id="mGo">' + (again ? '덮어쓰기' : '올리기') + '</button>';
  $('mCancel').onclick = closeModal; $('mGo').onclick = runApply;
  $('modal').classList.remove('hide');
}
function closeModal() { if (!S.applying) $('modal').classList.add('hide'); }
$('modal').addEventListener('click', function (e) { if (e.target === this) closeModal(); });
var STEPS = [['drive', '드라이브 공간 폴더'], ['notion', '노션 실측 사진'], ['draft', '고객 실측 보고서']];   // 12/22 운영 페이지 실측 기록 뺌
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
  $('mTitle').textContent = '올리는 중'; $('mSub').textContent = '창을 닫지 말아 주세요. 사진이 많으면 몇 분 걸립니다.';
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
    .then(function () {
      S.doc.status = '반영함'; localBackup(false); counts(); loadList();
      if (localStorage.getItem('dsf_owner') && localStorage.getItem('dsf_owner') !== '대표' && !MOCK) { st.draft = { state: 'ok', note: '대표 키로만 만듭니다' }; row(); return; }
      st.draft = { state: 'run', note: '미리보기와 같은 모양으로 쓰는 중' }; row();
      return api('surveyDraft', data, 360000).then(function (r) {
        if (r.reportUrl) links.draft = r.reportUrl;
        st.draft = { state: 'ok', note: r.blocks ? (r.removed ? '덮어씀' : '새로 씀') : '' }; row();
      }).catch(fail('draft'));
    })
    .catch(function (e) { if (e.pre) toast(e.message); })
    .finally(function () {
      S.applying = false;
      $('mTitle').textContent = failed ? '일부를 올리지 못했습니다' : '고객 보고서에 올렸습니다';
      $('mSub').textContent = failed ? '빨간 줄의 까닭을 보시고 다시 눌러 주세요. 고객 페이지는 쓰다 멈추면 원래대로 둡니다.' : '고객 페이지 「📋 현장실측 보고서」에 들어갔습니다. 고칠 곳은 노션에서 바로 고치시면 됩니다.';
      $('mBtns').innerHTML = (failed ? '<button class="ghost" id="mGo">다시 올리기</button>' : '') +
        (!failed && links.draft ? '<button class="ghost" id="mCancel">닫기</button><a class="primary" href="' + esc(links.draft) + '" target="_blank" rel="noopener">보고서 열기</a>' : '<button class="primary" id="mCancel">닫기</button>');
      $('mCancel').onclick = closeModal; if ($('mGo')) $('mGo').onclick = runApply;
      row();
    });
}

// ═════════ 가짜 서버 (?mock=1) — 화면 확인용 ═════════
var MOCKDB = window.MOCK_SEED || null;   // 화면 시험 때 실제 모양 자료를 미리 넣을 수 있게
function mockApi(action, d) {
  if (!MOCKDB) {
    var ph = [];
    for (var i = 0; i < 30; i++) { var mm = 2 + Math.floor(i * 3.3), hh = 10 + Math.floor(mm / 60); mm %= 60; ph.push({ id: 'p' + i, name: p2(hh) + p2(mm) + p2(i * 7 % 60) + '_IMG_' + (5700 + i) + '.jpg', time: p2(hh) + ':' + p2(mm) + ':' + p2(i * 7 % 60) }); }
    MOCKDB = { photos: ph, doc: null, phrases: [{ t: '천장 몰딩 간섭 있음', n: 5 }, { t: '천장고 2300mm', n: 4 }, { t: '분배기 9구 수동식', n: 3 }, { t: '고객이랑 타일 색 정해야 함', n: 2 }] };
  }
  var r;
  if (action === 'surveyOrgList') r = { ok: true, siteName: '상록 라이프2차 PROJECT', surveys: [{ date: '2026-12-17', photos: 30, status: MOCKDB.doc ? MOCKDB.doc.status : '정리 전' }, { date: '2026-11-30', photos: 12, status: '반영함' }] };
  else if (action === 'surveyLoad') r = { ok: true, proof: 1, siteName: '상록 라이프2차', photos: MOCKDB.photos, doc: MOCKDB.doc, phrases: MOCKDB.phrases, tags: SEED_TAGS,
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
  else if (action === 'surveyProof') r = mockProof(d);
  else if (action === 'surveyUploadStart') r = { ok: true, folderId: 'f', existing: [] };
  else if (action === 'surveyUpload') r = { ok: true, fileId: 'x' };
  else if (action === 'surveyApply') r = d.step === 'drive' ? { ok: true, next: Math.min(30, (d.from || 0) + 15), total: 30, done: (d.from || 0) + 15 >= 30, folderUrl: '#' } : { ok: true, pageUrl: '#', opsUrl: '#' };
  else if (action === 'surveyDraft') r = { ok: true, reportUrl: '#', blocks: 30, removed: 3 };
  else r = { ok: false, error: 'mock: ' + action };
  return new Promise(function (res) { setTimeout(function () { res(r); }, action === 'surveyApply' ? 500 : action === 'surveyProof' ? 1800 : 120); });
}
// 가짜 AI 교정 — 화면 확인용 (실제 서버는 SurveyReport.gs surveyProof)
function mockProof(d) {
  var items = [], sug = [], checks = [], fix = [[/필용/g, '필요'], [/되있/g, '돼 있'], [/2˚c/g, '2℃'], [/재 단열/g, '재단열'], [/들어가는게/g, '들어가는 게'], [/덧방에 의심되는/g, '덧방이 의심되는'], [/해석이였/g, '해석이었']];
  d.lines.forEach(function (l) {
    if (!l.redo) return;
    var f = l.text; fix.forEach(function (x) { f = f.replace(x[0], x[1]); });
    var lab = l.text.replace(/^\(.*?\)\s*/, '').split(/[,.(]/)[0].replace(/(을|를|이|가|은|는|에서|으로)\s.*$/, '').trim().slice(0, 12);
    var m = l.type === '정해야 할 것' && f.match(/[^.,]*(추천|좋을 것 같습니다|필요할 것으로 보입니다)[^.]*\.?/);
    var opts = l.type === '정해야 할 것' && /\(1\)/.test(l.text) ? l.text.split(/\(\d\)\s*/).slice(1).map(function (s) { return s.replace(/ㅡ.*$|[,.]\s*$/, '').trim(); }).join(' / ') : '';
    items.push({ id: l.id, src: l.text, fixed: f, label: lab, options: opts, opinion: m ? m[0].trim() : '' });
    if (/타 포인트대비/.test(f)) sug.push({ id: l.id, from: '타 포인트대비', to: '다른 곳보다', why: '쉬운 말로' });
    if (/의 경우/.test(f) && sug.length < 4) sug.push({ id: l.id, from: f.match(/\S+의 경우/)[0], to: f.match(/(\S+)의 경우/)[1] + '은', why: '짧게' });
    if (/까지$/.test(l.text)) checks.push({ ids: [l.id], kind: 'cut', msg: '문장이 「' + l.text.slice(-6) + '」에서 끊겼습니다' });
    if (l.type === '정해야 할 것' && /예정/.test(l.text)) checks.push({ ids: [l.id], kind: 'type', msg: '이미 정한 일로 보입니다 — 고객 안내가 맞을까요?' });
    if (l.type === '정해야 할 것' && /현관턱/.test(l.text)) checks.push({ ids: [l.id], kind: 'noask', msg: '고객이 무엇을 정할지가 문장에 없습니다' });
  });
  var byText = {};
  d.lines.forEach(function (l) { if (l.type === '정해야 할 것' && /확장/.test(l.text)) { if (byText.x) checks.push({ ids: [byText.x, l.id], kind: 'dup', msg: '집 전체의 「거실 확장」과 같은 안건입니다' }); else byText.x = l.id; } });
  return { ok: true, items: items, sug: sug, checks: checks, spaces: (d.spaces || []).map(function (s) { return { space: s, summary: s + ' 요약' }; }), usage: { input: 9000, output: 4000 } };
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
