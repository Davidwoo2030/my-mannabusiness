/**
 * 유통 (Distribution) RP 평가표 — Google Apps Script 웹앱
 *
 * - 카톡으로 받은 링크를 누구나 로그인 없이 열어 평가를 제출합니다.
 * - 모든 응답은 이 스프레드시트(링크를 처음 보낸 사람 소유)에 모입니다.
 * - '집계' 탭: 시연자별 평균이 자동 계산됩니다.
 * - 'RP-이름' 탭: 시연자별 응답과 항목 평균이 자동으로 정리됩니다.
 * - 관리자 링크(?view=result&key=...)로 휴대폰에서 실시간 집계를 봅니다.
 */

const TITLE = '유통 (Distribution) RP 평가표';
const ITEMS = [
  '발음의 정확도', '기본 요구사항 진행', '자신감 있는 목소리', '신뢰감 있는 목소리', '딕션(전달력)',
  '손짓(제스처)', '눈빛·시선 처리', '도식화 능력', '논리 전개력', '질문 대응력'
];
const SHORT = ['발음', '요구사항', '자신감', '신뢰감', '딕션', '제스처', '시선', '도식화', '논리', '질문대응'];
const SH = { presenters: '시연자', responses: '응답', summary: '집계', settings: '설정' };
const NCOL = 15; // A 제출시각, B 시연자, C 평가자, D~M 항목 1~10, N 합계, O 코멘트
const RESP_HEAD = ['제출시각', '시연자', '평가자'].concat(ITEMS.map((t, i) => (i + 1) + '. ' + t), ['합계', '코멘트']);
const PROPS = PropertiesService.getScriptProperties();

/* ---------- 처음 한 번 실행: 편집기 위쪽 [실행] 버튼 ---------- */

function setup() {
  const ss = ss_();
  withLock_(() => ensureSetup_(ss));
  const lines = [
    '준비 완료',
    '결과 시트: ' + ss.getUrl(),
    "→ 결과 시트의 '시연자' 탭 A2부터 시연자 이름을 한 줄에 한 명씩 적으세요.",
    '→ 다음: 배포 > 새 배포(또는 배포 관리 > 새 버전) > 웹 앱 (실행: 나, 액세스: 모든 사용자)',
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
      .setTitle(TITLE)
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
    p: clean_(p.p, 40),
    key: String(p.key || '').slice(0, 64),
    url: url,
    title: TITLE,
    items: ITEMS,
    short: SHORT
  }).replace(/</g, '\\u003c');
  return t.evaluate()
    .setTitle(TITLE)
    .addMetaTag('viewport', 'width=device-width, initial-scale=1');
}

/* ---------- 클라이언트에서 호출하는 함수 ---------- */

function getConfig() {
  const ss = ss_();
  const counts = {};
  readRows_(ss).forEach(r => { counts[r.presenter] = (counts[r.presenter] || 0) + 1; });
  return { presenters: presenters_(ss), counts: counts };
}

function submit(d) {
  d = d || {};
  const presenter = clean_(d.presenter, 40);
  const evaluator = clean_(d.evaluator, 40);
  const memo = clean_(d.memo, 300);
  const s = (Array.isArray(d.scores) ? d.scores : []).slice(0, 10).map(Number);
  if (!presenter) throw new Error('시연자를 선택하세요.');
  if (!evaluator) throw new Error('평가자 이름을 입력하세요.');
  if (s.length !== 10 || s.some(v => !(v >= 1 && v <= 10 && Math.round(v) === v))) {
    throw new Error('10개 항목 모두 1~10점을 선택하세요.');
  }
  const ss = ss_();
  const list = presenters_(ss);
  if (list.length && list.indexOf(presenter) < 0) throw new Error('등록되지 않은 시연자입니다.');
  const total = s.reduce((a, b) => a + b, 0);
  const row = [new Date(), safe_(presenter), safe_(evaluator)].concat(s, [total, safe_(memo)]);
  return withLock_(() => {
    ensureSetup_(ss);
    presenterSheet_(ss, presenter);
    const updated = upsert_(ss.getSheetByName(SH.responses), row, presenter, evaluator);
    return { ok: true, updated: updated, total: total };
  });
}

function getResults(key) {
  if (!key || key !== adminKey_()) throw new Error('관리자 링크가 올바르지 않습니다. 시트 메뉴 RP 평가 > 공유 링크 보기에서 다시 확인하세요.');
  const ss = ss_();
  return {
    presenters: presenters_(ss),
    rows: readRows_(ss),
    url: ScriptApp.getService().getUrl() || '',
    sheetUrl: ss.getUrl()
  };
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
  if (!ss) ss = SpreadsheetApp.create('유통 RP 평가 결과');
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

function ensureSetup_(ss) {
  let sh = ss.getSheetByName(SH.presenters);
  if (!sh) {
    sh = ss.insertSheet(SH.presenters, 0);
    sh.getRange('A1:B1').setValues([['시연자 이름', '← A2부터 한 줄에 한 명씩 입력하세요. 비워 두면 평가자가 이름을 직접 적습니다.']]);
    sh.getRange('A1').setFontWeight('bold');
    sh.getRange('B1').setFontColor('#777777');
    sh.setColumnWidth(1, 180);
    sh.setFrozenRows(1);
  }
  sh = ss.getSheetByName(SH.responses);
  if (!sh) {
    sh = ss.insertSheet(SH.responses);
    sh.getRange(1, 1, 1, NCOL).setValues([RESP_HEAD]).setFontWeight('bold').setBackground('#f1ede7');
    sh.getRange('A:A').setNumberFormat('yyyy-mm-dd hh:mm');
    sh.setFrozenRows(1);
  }
  sh = ss.getSheetByName(SH.summary);
  if (!sh) {
    sh = ss.insertSheet(SH.summary, 1);
    const avgCols = 'DEFGHIJKLM'.split('');
    const sel = 'select B, count(N), avg(N), ' + avgCols.map(c => 'avg(' + c + ')').join(', ');
    const label = " label B '시연자', count(N) '평가 수', avg(N) '평균 합계(100)', " +
      avgCols.map((c, i) => 'avg(' + c + ") '" + (i + 1) + '.' + SHORT[i] + "'").join(', ');
    const fmt = " format avg(N) '0.0', " + avgCols.map(c => 'avg(' + c + ") '0.0'").join(', ');
    const q = sel + ' where B is not null group by B order by avg(N) desc' + label + fmt;
    sh.getRange('A1').setFormula('=IFERROR(QUERY(\'' + SH.responses + '\'!A2:O,"' + q + '",0),"아직 응답이 없습니다")');
    sh.getRange('1:1').setFontWeight('bold');
    sh.setFrozenRows(1);
  }
  sh = ss.getSheetByName(SH.settings);
  if (!sh) {
    sh = ss.insertSheet(SH.settings);
    sh.getRange('A1:B3').setValues([
      ['항목', '값'],
      ['평가 링크 (카톡 공유용)', '웹 앱 배포 후 링크를 한 번 열면 자동으로 채워집니다'],
      ['관리자 집계 링크 (본인만 보관)', '웹 앱 배포 후 링크를 한 번 열면 자동으로 채워집니다']
    ]);
    sh.getRange('A1:B1').setFontWeight('bold');
    sh.setColumnWidth(1, 220);
    sh.setColumnWidth(2, 640);
  }
  presenters_(ss).forEach(name => presenterSheet_(ss, name));
  ['Sheet1', '시트1'].forEach(n => {
    const s = ss.getSheetByName(n);
    if (s && ss.getSheets().length > 1 && s.getLastRow() === 0) ss.deleteSheet(s);
  });
}

function updateLinks_(ss, url) {
  const sh = ss.getSheetByName(SH.settings);
  if (!sh) return;
  const want = [[url], [adminUrl_(url)]];
  const cur = sh.getRange('B2:B3').getValues();
  if (cur[0][0] !== want[0][0] || cur[1][0] !== want[1][0]) sh.getRange('B2:B3').setValues(want);
}

function presenters_(ss) {
  const sh = ss.getSheetByName(SH.presenters);
  if (!sh || sh.getLastRow() < 2) return [];
  const seen = {};
  return sh.getRange(2, 1, sh.getLastRow() - 1, 1).getDisplayValues()
    .map(r => clean_(r[0], 40))
    .filter(n => n && !seen[n] && (seen[n] = true));
}

function presenterSheet_(ss, name) {
  const tab = ('RP-' + name.replace(/[\[\]\*\?:\/\\']/g, '')).slice(0, 90);
  let sh = ss.getSheetByName(tab);
  if (sh) return sh;
  sh = ss.insertSheet(tab);
  sh.getRange('A1').setValue('시연자');
  sh.getRange('B1').setValue(safe_(name));
  sh.getRange('A2').setValue('평균');
  sh.getRange('C2').setFormula('=COUNT(N4:N)&"건"');
  const cols = 'DEFGHIJKLMN'.split('');
  sh.getRange('D2:N2').setFormulas([cols.map(c => '=IFERROR(ROUND(AVERAGE(' + c + '4:' + c + '),1),"")')]);
  sh.getRange(3, 1, 1, NCOL).setValues([RESP_HEAD]);
  sh.getRange('A4').setFormula('=IFERROR(FILTER(\'' + SH.responses + '\'!A2:O,\'' + SH.responses + '\'!B2:B=$B$1),"")');
  sh.getRange('A1:O3').setFontWeight('bold');
  sh.getRange('A2:O2').setBackground('#fbe3dd');
  sh.getRange('A3:O3').setBackground('#f1ede7');
  sh.getRange('A:A').setNumberFormat('yyyy-mm-dd hh:mm');
  sh.setFrozenRows(3);
  return sh;
}

// 같은 시연자 + 같은 평가자 이름이면 기존 행을 고칩니다.
function upsert_(sh, row, presenter, evaluator) {
  const last = sh.getLastRow();
  if (last >= 2) {
    const keys = sh.getRange(2, 2, last - 1, 2).getDisplayValues();
    const ev = evaluator.toLowerCase();
    for (let i = 0; i < keys.length; i++) {
      if (clean_(keys[i][0], 40) === presenter && clean_(keys[i][1], 40).toLowerCase() === ev) {
        sh.getRange(i + 2, 1, 1, NCOL).setValues([row]);
        return true;
      }
    }
  }
  sh.getRange(Math.max(last, 1) + 1, 1, 1, NCOL).setValues([row]);
  return false;
}

function readRows_(ss) {
  const sh = ss.getSheetByName(SH.responses);
  if (!sh || sh.getLastRow() < 2) return [];
  return sh.getRange(2, 1, sh.getLastRow() - 1, NCOL).getValues()
    .filter(r => String(r[1]).trim() !== '')
    .map(r => ({
      at: r[0] instanceof Date ? r[0].getTime() : 0,
      presenter: clean_(r[1], 40),
      evaluator: clean_(r[2], 40),
      s: r.slice(3, 13).map(v => Number(v) || 0),
      total: Number(r[13]) || 0,
      memo: String(r[14] || '')
    }));
}
