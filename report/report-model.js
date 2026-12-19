/* ═══════════════════════════════════════════════════════════════
 *  실측 보고서 모델 — 2026-12-18
 *  앱 「마무리」 미리보기와 노션 보고서 초안이 이 함수 하나로 같은 내용을 만듭니다.
 *  ⚠️ 같은 글이 두 곳에 있습니다. 고치면 둘 다 고치십시오 (배포 전 비교):
 *     dasifill-report-webapp/report-model.js
 *     dasifill-opensite/SurveyReport.gs  (맨 위 「모델」 부분)
 *
 *  doc = 실측정리 json (spaces · notes · photos · ai)
 *  doc.ai = AI 교정 캐시
 *    items[id] = { src, fixed, label, options, opinion }   src = 교정할 때의 메모 글
 *    sug[id]   = [{ from, to, why, state }]                state '' | 'took' | 'kept'
 *    checks    = [{ key, ids, kind, msg, state }]          kind cut·dup·type·noask
 *    spaces[이름] = { summary, src }
 * ═══════════════════════════════════════════════════════════════ */
var RM_공통 = '공통', RM_결정 = '정해야 할 것', RM_안내 = '알고 계셔야 할 것', RM_설비 = '설비 위치';
var RM_머리말 = '다시필디자인이 직접 수행한 현장실측 결과입니다. 공사 착수 전 확인이 필요한 사항을 정리했습니다.';   // 12/19 부터 안 씀 (요약 콜아웃으로)
/** 장 이름 — 12/19 대표 확정. 노션 H2 · 앱 목차 · 미리보기가 모두 이것을 씁니다 */
var RM_장 = { common: '📐 집 전체', details: '🔍 공간별 실측', notice: '📌 미리 알아두실 것', decisions: '✅ 함께 정할 것' };
var RM_다음단계 = '다음 단계 · 디자인 미팅에서 「함께 정할 것」을 확정합니다';

function rm_글(n) { return String(n && n.text || '').replace(/\s+/g, ' ').trim(); }
function rm_항목(doc, id) { var a = doc.ai && doc.ai.items; return a && a[id] || null; }
/** 보고서에 나갈 글 — 교정 뒤 메모가 안 바뀌었으면 교정본, 바뀌었으면 메모 그대로 */
function rm_본문(doc, n) {
  var it = rm_항목(doc, n.id), t = rm_글(n);
  return it && it.src === t && it.fixed ? it.fixed : t;
}
/** 짧은 이름표 — AI 가 만든 것, 없으면 메모 앞부분 */
function rm_이름(doc, n) {
  var it = rm_항목(doc, n.id);
  if (it && it.label) return it.label;
  var t = rm_글(n).replace(/^\(.*?\)\s*/, '');
  var cut = t.split(/[,.(·]|\s[-—]\s/)[0].trim();
  if (cut.length > 16) cut = cut.slice(0, 15).trim() + '…';
  return cut || t.slice(0, 15);
}
/** 선택지·다시필 의견 — 메모가 그 뒤로 바뀌었으면 안 씁니다 (엉뚱한 의견이 남지 않게) */
function rm_필드(doc, n, k) { var it = rm_항목(doc, n.id); return it && it.src === rm_글(n) ? String(it[k] || '') : ''; }
function rm_공간이름(name) { return name === RM_공통 ? '집 전체' : name; }
/** 공간 이모지 — 보고서 세부 내용 토글 앞. 모르는 공간은 없이 (12/18 대표) */
function rm_이모지(name) {
  var s = String(name || '');
  var L = [[/공통|집\s*전체/, '🏠'], [/욕실|화장실/, '🛁'], [/베란다|발코니|대피/, '🪴'], [/현관/, '🚪'], [/거실/, '🛋️'], [/주방|부엌/, '🍳'],
    [/드레스/, '👔'], [/서재/, '📚'], [/안방|침실|방$/, '🛏️'], [/설비|분전|통신/, '⚡']];
  for (var i = 0; i < L.length; i++) if (L[i][0].test(s)) return L[i][1];
  return '';
}
/** 「철거비 영향」 옵션이 붙은 줄 — 보고서 문장 끝과 안내 표 항목에 💰 */
function rm_돈(n) { return /철거비/.test(String(n && n.tag || '')); }
function rm_두자리(i) { return (i < 9 ? '0' : '') + (i + 1); }
/** 굵게는 숫자+단위에만 (12/19) — [[글, 굵게?], …] 로 나눕니다. 노션 rich_text 와 미리보기 HTML 이 같이 씁니다 */
var RM_숫자단위 = /\d[\d,.]*(\s*[~∼-]\s*\d[\d,.]*)?\s*(mm|cm|m²|㎡|m|℃|°C|˚C|˚c|°c|도|곳|개|대|장|평|%|년|층|kg|T|미리)(?![A-Za-z])/g;
function rm_조각(s) {
  s = String(s || ''); var out = [], last = 0, m;
  RM_숫자단위.lastIndex = 0;
  while ((m = RM_숫자단위.exec(s))) {
    if (m.index > last) out.push([s.slice(last, m.index), false]);
    out.push([m[0], true]); last = m.index + m[0].length;
  }
  if (last < s.length) out.push([s.slice(last), false]);
  return out;
}
/** 맨 위 요약 — 「M월 D일에 직접 실측한 결과입니다 …」 */
function rm_요약(R) {
  var d = String(R.date || '').split('-');
  var day = d.length === 3 ? (+d[1]) + '월 ' + (+d[2]) + '일에 ' : '';
  return { lead: day + '직접 실측한 결과입니다. 공사 전에 ', dec: '함께 정할 것 ' + R.decisions.length + '가지', mid: '와 ',
    know: '미리 알아두실 것 ' + R.notice.length + '가지', tail: '를 정리했습니다.',
    stats: '💰 비용에 영향 ' + R.money + ' · ✅ 함께 정할 것 ' + R.decisions.length + ' · 📌 미리 알아두실 것 ' + R.notice.length };
}

function rm_모델(doc, opt) {
  opt = opt || {};
  var spaces = (doc.spaces || []).map(function (s) { return { name: String(s.name || '').trim() || '기타', photoIds: (s.photoIds || []).slice() }; });
  var order = {}; spaces.forEach(function (s, i) { if (order[s.name] == null) order[s.name] = i; });
  var photoAt = function (n) {
    var sp = spaces.filter(function (s) { return s.name === n.space; })[0];
    return n.photoId && sp ? sp.photoIds.indexOf(n.photoId) : -1;
  };
  var notes = (doc.notes || []).filter(function (n) { return n && rm_글(n) && !n.hide; });
  // 공간 순서 → 공간 전체 메모 → 사진 순서 → 적은 순서
  notes = notes.map(function (n, i) { return { n: n, i: i }; }).sort(function (a, b) {
    var oa = a.n.space === RM_공통 ? -1 : (order[a.n.space] == null ? 999 : order[a.n.space]);
    var ob = b.n.space === RM_공통 ? -1 : (order[b.n.space] == null ? 999 : order[b.n.space]);
    if (oa !== ob) return oa - ob;
    var pa = photoAt(a.n), pb = photoAt(b.n);
    if (pa !== pb) return pa - pb;
    return a.i - b.i;
  }).map(function (x) { return x.n; });

  var R = {
    title: (opt.siteName || '') + ' 현장실측 보고서',
    date: doc.date || opt.date || '',
    photos: (doc.photos || []).length || spaces.reduce(function (k, s) { return k + s.photoIds.length; }, 0),
    spaceCount: 0, intro: RM_머리말,
    common: [], equip: [], details: [], notice: [], decisions: [],
    outside: { todo: 0, size: 0 }, money: 0
  };
  var 고객 = function (n) { return n.type === RM_안내 || n.type === RM_결정; };

  notes.forEach(function (n) {
    if (n.type === '할 일') R.outside.todo++;
    else if (n.type === '치수') R.outside.size++;
    else if (n.type === RM_설비) R.equip.push({ id: n.id, where: rm_공간이름(n.space), text: rm_본문(doc, n) });
    else if (n.space === RM_공통 && 고객(n)) R.common.push({ id: n.id, title: rm_이름(doc, n), text: rm_본문(doc, n), money: rm_돈(n) });
  });

  // 세부 내용 — 공간마다 한 토글 (공통 빼고)
  var bySpace = {}, listOrder = [];
  notes.forEach(function (n) {
    if (n.space === RM_공통 || !고객(n)) return;
    if (!bySpace[n.space]) { bySpace[n.space] = []; listOrder.push(n.space); }
    bySpace[n.space].push(n);
  });
  var noOf = {};
  listOrder.forEach(function (name, i) {
    var list = bySpace[name], seen = {}, photos = [];
    list.forEach(function (n) { if (n.photoId && !seen[n.photoId]) { seen[n.photoId] = 1; photos.push(n.photoId); } });
    var ai = doc.ai && doc.ai.spaces && doc.ai.spaces[name];
    var summary = ai && ai.summary ? ai.summary : list.slice(0, 2).map(function (n) { return rm_이름(doc, n); }).join(' · ');
    noOf[name] = rm_두자리(i);
    R.details.push({ no: noOf[name], space: name, summary: summary, emoji: rm_이모지(name), money: list.some(rm_돈), lines: list.map(function (n) { return { id: n.id, text: rm_본문(doc, n), type: n.type, money: rm_돈(n) }; }), photos: photos.slice(0, 12) });
  });

  notes.forEach(function (n) {
    if (n.type === RM_안내) R.notice.push({ id: n.id, space: rm_공간이름(n.space), no: n.space === RM_공통 ? '' : (noOf[n.space] || ''), item: rm_이름(doc, n), text: rm_본문(doc, n), money: rm_돈(n) });
    if (n.type === RM_결정) R.decisions.push({ id: n.id, space: rm_공간이름(n.space), name: rm_이름(doc, n), options: rm_필드(doc, n, 'options'), opinion: rm_필드(doc, n, 'opinion'), money: rm_돈(n) });
    if (고객(n) && rm_돈(n)) R.money++;
  });

  var used = {};
  notes.forEach(function (n) { used[n.space] = 1; });
  R.spaceCount = spaces.filter(function (s) { return s.photoIds.length || used[s.name]; }).length;
  return R;
}
