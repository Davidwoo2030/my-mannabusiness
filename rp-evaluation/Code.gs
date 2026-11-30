/**
 * RP 평가표 — Google Apps Script 웹앱
 *
 * - 평가지 종류(마이스토리 · 유통 · 보상 · 문진표 · 333 다이어트)를 골라 평가합니다.
 * - 카톡으로 받은 링크를 누구나 로그인 없이 열고, 시연자 이름을 직접 적어 제출합니다.
 * - 모든 응답은 이 결과 시트(링크를 처음 보낸 사람 소유)에 모입니다.
 * - '평가지' 탭에서 종류별 문항을 고치면 평가 화면에 바로 반영됩니다.
 * - '응답-종류' 탭: 원본, '집계-종류' 탭: 시연자별 평균이 자동 계산됩니다.
 * - 관리자 링크(웹 앱 URL + ?view=result&key=...)로 휴대폰에서 실시간 집계를 봅니다.
 */

const APP_TITLE = 'RP 평가표';
const DEFAULT_FORMS = [
  ['마이스토리', ['발음의 정확도', '이야기 구성(전·후 변화)', '진정성', '감정 전달', '딕션(전달력)',
    '손짓(제스처)', '눈빛·시선 처리', '핵심 메시지', '시간 배분', '마무리·초대 멘트']],
  ['유통', ['발음의 정확도', '기본 요구사항 진행', '자신감 있는 목소리', '신뢰감 있는 목소리', '딕션(전달력)',
    '손짓(제스처)', '눈빛·시선 처리', '도식화 능력', '논리 전개력', '질문 대응력']],
  ['보상', ['발음의 정확도', '보상 플랜 구조 설명', '자신감 있는 목소리', '신뢰감 있는 목소리', '숫자·수익 예시 전달',
    '손짓(제스처)', '눈빛·시선 처리', '도식화 능력', '과장 없는 정직한 설명', '질문 대응력']],
  ['문진표', ['발음의 정확도', '문진표 진행 순서', '경청 태도', '질문 기술', '공감 표현',
    '눈빛·시선 처리', '신뢰감 있는 목소리', '결과 설명 능력', '제품 연결의 자연스러움', '마무리·후속 약속']],
  ['333 다이어트', ['발음의 정확도', '프로그램 구성 설명', '자신감 있는 목소리', '신뢰감 있는 목소리', '딕션(전달력)',
    '손짓(제스처)', '눈빛·시선 처리', '체험 사례 활용', '실천 방법 안내', '질문 대응력']]
];
const SH_FORMS = '평가지';
const SH_SETTINGS = '설정';
const MAX_ITEMS = 30;
const PROPS = PropertiesService.getScriptProperties();

/* ---------- 처음 한 번 실행: 편집기 위쪽 [실행] 버튼 ---------- */

function setup() {
  const ss = ss_();
  withLock_(() => {
    ensureSetup_(ss);
    forms_(ss).forEach(f => respSheet_(ss, f.name, f.items));
  });
  const lines = [
    '준비 완료',
    '결과 시트: ' + ss.getUrl(),
    "→ 결과 시트의 '평가지' 탭에서 종류별 문항을 확인·수정하세요. (1행 = 평가지 이름, 2행부터 = 문항)",
    '→ 다음: 배포 > 배포 관리 > ✏️ > 버전: 새 버전 > 배포 (처음이면 배포 > 새 배포 > 웹 앱, 실행: 나, 액세스: 모든 사용자)',
    "→ 배포 창에 나오는 /exec 로 끝나는 웹 앱 URL이 카톡 공유용 링크입니다. 한 번 열면 결과 시트 '설정' 탭에 관리자 링크가 채워집니다.",
    '관리자 키: ' + adminKey_() + '  (관리자 링크 = 웹 앱 URL + ?view=result&key=' + adminKey_() + ')'
  ];
  console.log(lines.join('\n'));
  alert_('준비 완료', lines.slice(1).join('\n\n'));
}

function showLinks() {
  const ss = ss_();
  const url = ScriptApp.getService().getUrl();
  const text = '결과 시트: ' + ss.getUrl() + '\n\n' + (url && /\/exec$/.test(url)
    ? '카톡 공유용 평가 링크:\n' + url + '\n\n관리자 집계 링크 (본인만 보관):\n' + adminUrl_(url)
    : "배포 > 배포 관리에 나오는 /exec 로 끝나는 웹 앱 URL이 카톡 공유용 링크입니다.\n(/dev 링크는 본인만 열 수 있는 테스트용입니다.)\n관리자 링크 = 웹 앱 URL + ?view=result&key=" + adminKey_());
  console.log(text);
  alert_('공유 링크', text);
}

/* ---------- 시트 메뉴 (시트에 연결된 경우에만 보입니다) ---------- */

function onOpen() {
  try {
    SpreadsheetApp.getUi().createMenu('RP 평가')
      .addItem('시트 준비하기', 'setup')
      .addItem('공유 링크 보기', 'showLinks')
      .addToUi();
  } catch (e) { /* 편집기에서 실행하면 메뉴를 만들 화면이 없어 건너뜁니다 */ }
}

// 시트 화면이 있으면 안내창을, 없으면(편집기에서 실행) 실행 로그만 남깁니다.
function alert_(title, text) {
  try { SpreadsheetApp.getUi().alert(title, text, SpreadsheetApp.getUi().ButtonSet.OK); } catch (e) { /* 실행 로그 참고 */ }
}

/* ---------- 웹앱 진입점 ---------- */

function doGet(e) {
  try {
    return render_(e);
  } catch (err) {
    const msg = String(err && err.message ? err.message : err).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    return HtmlService.createHtmlOutput(
      '<div style="font:16px/1.6 sans-serif;padding:24px;max-width:640px">' +
      '<h2 style="margin:0 0 8px">평가표를 여는 중 문제가 생겼습니다</h2>' +
      '<p style="color:#c8371e;font-weight:bold">' + msg + '</p>' +
      '<p style="color:#555">이 화면을 캡처해서 평가표를 보낸 분께 전달해 주세요.</p></div>')
      .setTitle(APP_TITLE)
      .addMetaTag('viewport', 'width=device-width, initial-scale=1');
  }
}

function render_(e) {
  const p = (e && e.parameter) || {};
  const ss = ss_();
  withLock_(() => ensureSetup_(ss));
  const url = ScriptApp.getService().getUrl() || '';
  if (url) updateLinks_(ss, url);
  let t;
  try { t = HtmlService.createTemplateFromFile('Index'); } catch (err) { t = HtmlService.createTemplateFromFile('index'); }
  t.boot = JSON.stringify({
    view: p.view === 'result' ? 'result' : 'form',
    t: clean_(p.t, 30),
    key: String(p.key || '').slice(0, 64),
    url: url,
    title: APP_TITLE
  }).replace(/</g, '\\u003c');
  return t.evaluate()
    .setTitle(APP_TITLE)
    .addMetaTag('viewport', 'width=device-width, initial-scale=1');
}

/* ---------- 클라이언트에서 호출하는 함수 ---------- */

// 평가지 목록과, 종류별로 이미 평가된 시연자 이름(입력 자동완성용)을 돌려줍니다.
function getConfig() {
  const ss = ss_();
  const forms = forms_(ss);
  const presenters = {};
  forms.forEach(f => {
    const c = {};
    readTab_(ss, f.name).rows.forEach(r => { c[r.presenter] = (c[r.presenter] || 0) + 1; });
    presenters[f.name] = c;
  });
  return { forms: forms, presenters: presenters };
}

function submit(d) {
  d = d || {};
  const formName = clean_(d.form, 30);
  const presenter = clean_(d.presenter, 40);
  const evaluator = clean_(d.evaluator, 40);
  const memo = clean_(d.memo, 300);
  const ss = ss_();
  const form = forms_(ss).filter(f => f.name === formName)[0];
  if (!form) throw new Error('평가지 종류를 다시 선택하세요. (평가지가 바뀌었다면 화면을 새로고침하세요)');
  if (!presenter) throw new Error('RP 시연자 이름을 입력하세요.');
  if (!evaluator) throw new Error('평가자 이름을 입력하세요.');
  const n = form.items.length;
  const s = (Array.isArray(d.scores) ? d.scores : []).map(Number);
  if (s.length !== n) throw new Error('문항이 바뀌었습니다. 화면을 새로고침한 뒤 다시 평가해 주세요.');
  if (s.some(v => !(v >= 1 && v <= 10 && Math.round(v) === v))) throw new Error(n + '개 항목 모두 1~10점을 선택하세요.');
  const total = s.reduce((a, b) => a + b, 0);
  const row = [new Date(), safe_(presenter), safe_(evaluator)].concat(s, [total, safe_(memo)]);
  return withLock_(() => {
    const sh = respSheet_(ss, form.name, form.items);
    const updated = upsert_(sh, row, presenter, evaluator);
    return { ok: true, updated: updated, total: total, max: n * 10 };
  });
}

function getResults(key) {
  if (!key || key !== adminKey_()) throw new Error('관리자 링크가 올바르지 않습니다. 편집기에서 showLinks를 실행해 관리자 링크를 다시 확인하세요.');
  const ss = ss_();
  const forms = forms_(ss).map(f => {
    const tab = readTab_(ss, f.name);
    return { name: f.name, items: tab.rows.length ? tab.items : f.items, rows: tab.rows };
  });
  return { forms: forms, url: ScriptApp.getService().getUrl() || '', sheetUrl: ss.getUrl() };
}

/* ---------- 내부 도우미 ---------- */

// 결과를 모을 스프레드시트: 연결된 시트가 있으면 그 시트, 없으면 새로 만듭니다.
function ss_() {
  const id = PROPS.getProperty('SSID');
  if (id) {
    try { return SpreadsheetApp.openById(id); } catch (e) { /* 지워진 시트면 아래에서 다시 정합니다 */ }
  }
  let ss = null;
  try { ss = SpreadsheetApp.getActiveSpreadsheet(); } catch (e) { ss = null; }
  if (!ss) ss = SpreadsheetApp.create('RP 평가 결과');
  PROPS.setProperty('SSID', ss.getId());
  return ss;
}

function withLock_(fn) {
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try { return fn(); } finally { lock.releaseLock(); }
}

function adminKey_() {
  let k = PROPS.getProperty('ADMIN_KEY');
  if (!k) { k = Utilities.getUuid().replace(/-/g, '').slice(0, 16); PROPS.setProperty('ADMIN_KEY', k); }
  return k;
}

function adminUrl_(url) { return url + '?view=result&key=' + adminKey_(); }

function clean_(v, n) { return String(v == null ? '' : v).replace(/\s+/g, ' ').trim().slice(0, n); }

// 시트가 이름·코멘트를 수식으로 해석하지 않도록 막습니다.
function safe_(v) { return /^[=+\-@]/.test(v) ? "'" + v : v; }

function tabSafe_(name) { return name.replace(/[\[\]\*\?:\/\\']/g, ''); }
function respName_(form) { return ('응답-' + tabSafe_(form)).slice(0, 90); }
function sumName_(form) { return ('집계-' + tabSafe_(form)).slice(0, 90); }
function head_(items) { return ['제출시각', '시연자', '평가자'].concat(items.map((t, i) => (i + 1) + '. ' + t), ['합계', '코멘트']); }

function col_(n) {
  let s = '';
  while (n > 0) { const m = (n - 1) % 26; s = String.fromCharCode(65 + m) + s; n = Math.floor((n - 1) / 26); }
  return s;
}

function ensureSetup_(ss) {
  let sh = ss.getSheetByName(SH_FORMS);
  if (!sh) {
    sh = ss.insertSheet(SH_FORMS, 0);
    const rows = Math.max.apply(null, DEFAULT_FORMS.map(f => f[1].length)) + 1;
    const grid = [];
    for (let r = 0; r < rows; r++) grid.push(DEFAULT_FORMS.map(f => r === 0 ? f[0] : (f[1][r - 1] || '')));
    sh.getRange(1, 1, rows, DEFAULT_FORMS.length).setValues(grid);
    sh.getRange(1, 1, 1, DEFAULT_FORMS.length).setFontWeight('bold').setBackground('#f1ede7');
    sh.getRange(1, DEFAULT_FORMS.length + 2).setValue('← 1행은 평가지 이름, 2행부터 문항입니다. 칸을 고치면 평가 화면에 바로 반영됩니다. 열을 추가하면 평가지가 늘어납니다.').setFontColor('#777777');
    for (let c = 1; c <= DEFAULT_FORMS.length; c++) sh.setColumnWidth(c, 190);
    sh.setFrozenRows(1);
  }
  sh = ss.getSheetByName(SH_SETTINGS);
  if (!sh) {
    sh = ss.insertSheet(SH_SETTINGS);
    sh.getRange('A1:B3').setValues([
      ['항목', '값'],
      ['평가 링크 (카톡 공유용)', '웹 앱 배포 후 링크를 한 번 열면 자동으로 채워집니다'],
      ['관리자 집계 링크 (본인만 보관)', '웹 앱 배포 후 링크를 한 번 열면 자동으로 채워집니다']
    ]);
    sh.getRange('A1:B1').setFontWeight('bold');
    sh.setColumnWidth(1, 220);
    sh.setColumnWidth(2, 640);
  }
  ['Sheet1', '시트1'].forEach(n => {
    const s = ss.getSheetByName(n);
    if (s && ss.getSheets().length > 1 && s.getLastRow() === 0) ss.deleteSheet(s);
  });
}

function updateLinks_(ss, url) {
  const sh = ss.getSheetByName(SH_SETTINGS);
  if (!sh || !/\/exec$/.test(url)) return;
  const want = [[url], [adminUrl_(url)]];
  const cur = sh.getRange('B2:B3').getValues();
  if (cur[0][0] !== want[0][0] || cur[1][0] !== want[1][0]) sh.getRange('B2:B3').setValues(want);
}

// '평가지' 탭: 1행 = 평가지 이름, 2행부터 = 문항
function forms_(ss) {
  const sh = ss.getSheetByName(SH_FORMS);
  if (!sh || sh.getLastRow() < 2 || sh.getLastColumn() < 1) return [];
  const v = sh.getRange(1, 1, sh.getLastRow(), sh.getLastColumn()).getDisplayValues();
  const out = [], seen = {};
  for (let c = 0; c < v[0].length; c++) {
    const name = clean_(v[0][c], 30);
    if (!name || name.charAt(0) === '←' || seen[name]) continue;
    const items = [];
    for (let r = 1; r < v.length && items.length < MAX_ITEMS; r++) { const t = clean_(v[r][c], 60); if (t) items.push(t); }
    if (items.length) { seen[name] = true; out.push({ name: name, items: items }); }
  }
  return out;
}

// 평가지별 응답 탭. 문항이 바뀌었는데 기존 응답이 있으면 예전 탭을 '(이전 날짜)'로 보관하고 새 탭을 만듭니다.
function respSheet_(ss, form, items) {
  const name = respName_(form);
  const head = head_(items);
  let sh = ss.getSheetByName(name);
  if (sh) {
    const cur = sh.getRange(1, 1, 1, Math.max(sh.getLastColumn(), 1)).getDisplayValues()[0];
    if (cur.join('\u0001') === head.join('\u0001')) return sh;
    if (sh.getLastRow() > 1) {
      const stamp = Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'yyMMdd-HHmm');
      sh.setName((name + ' (이전 ' + stamp + ')').slice(0, 99));
      const old = ss.getSheetByName(sumName_(form));
      if (old) old.setName((sumName_(form) + ' (이전 ' + stamp + ')').slice(0, 99));
      sh = null;
    } else {
      sh.clear();
    }
  }
  if (!sh) sh = ss.insertSheet(name);
  sh.getRange(1, 1, 1, head.length).setValues([head]).setFontWeight('bold').setBackground('#f1ede7');
  sh.getRange('A:A').setNumberFormat('yyyy-mm-dd hh:mm');
  sh.setFrozenRows(1);
  writeSummary_(ss, form, items);
  return sh;
}

// '집계-종류' 탭: 시연자별 평가 수, 평균 합계, 항목별 평균 (높은 점수 순)
function writeSummary_(ss, form, items) {
  const n = items.length;
  const totalCol = col_(4 + n), lastCol = col_(5 + n);
  const itemCols = [];
  for (let i = 0; i < n; i++) itemCols.push(col_(4 + i));
  const lab = s => String(s).replace(/['"]/g, '');
  const q = 'select B, count(' + totalCol + '), avg(' + totalCol + '), ' + itemCols.map(c => 'avg(' + c + ')').join(', ') +
    ' where B is not null group by B order by avg(' + totalCol + ') desc' +
    " label B '시연자', count(" + totalCol + ") '평가 수', avg(" + totalCol + ") '평균 합계(" + (n * 10) + ")', " +
    itemCols.map((c, i) => 'avg(' + c + ") '" + (i + 1) + '.' + lab(items[i]) + "'").join(', ') +
    " format avg(" + totalCol + ") '0.0', " + itemCols.map(c => 'avg(' + c + ") '0.0'").join(', ');
  const name = sumName_(form);
  let sh = ss.getSheetByName(name);
  if (!sh) sh = ss.insertSheet(name);
  sh.clear();
  sh.getRange('A1').setFormula('=IFERROR(QUERY(\'' + respName_(form) + '\'!A2:' + lastCol + ',"' + q + '",0),"아직 응답이 없습니다")');
  sh.getRange('1:1').setFontWeight('bold');
  sh.setFrozenRows(1);
}

// 같은 시연자 + 같은 평가자 이름이면 기존 행을 고칩니다.
function upsert_(sh, row, presenter, evaluator) {
  const last = sh.getLastRow();
  if (last >= 2) {
    const keys = sh.getRange(2, 2, last - 1, 2).getDisplayValues();
    const p = presenter.toLowerCase(), ev = evaluator.toLowerCase();
    for (let i = 0; i < keys.length; i++) {
      if (clean_(keys[i][0], 40).toLowerCase() === p && clean_(keys[i][1], 40).toLowerCase() === ev) {
        sh.getRange(i + 2, 1, 1, row.length).setValues([row]);
        return true;
      }
    }
  }
  sh.getRange(Math.max(last, 1) + 1, 1, 1, row.length).setValues([row]);
  return false;
}

// 응답 탭을 읽습니다. 문항 이름은 탭 머리글에서 가져옵니다.
function readTab_(ss, form) {
  const sh = ss.getSheetByName(respName_(form));
  if (!sh || sh.getLastRow() < 2) return { items: [], rows: [] };
  const w = sh.getLastColumn();
  const head = sh.getRange(1, 1, 1, w).getDisplayValues()[0];
  const n = Math.max(head.length - 5, 0);
  const items = head.slice(3, 3 + n).map(h => String(h).replace(/^\d+\.\s*/, ''));
  const rows = sh.getRange(2, 1, sh.getLastRow() - 1, w).getValues()
    .filter(r => String(r[1]).trim() !== '')
    .map(r => ({
      at: r[0] instanceof Date ? r[0].getTime() : 0,
      presenter: clean_(r[1], 40),
      evaluator: clean_(r[2], 40),
      s: r.slice(3, 3 + n).map(v => Number(v) || 0),
      total: Number(r[3 + n]) || 0,
      memo: String(r[4 + n] || '')
    }));
  return { items: items, rows: rows };
}
