// 생활 속 약물 정보 앱 자동 점검 (E2E)
//
// 1부: 실제 PubChem API로 상비약 10종, 검색, 요청 속도를 확인한다(인터넷 필요).
// 2부: PubChem 응답을 가짜로 바꿔(page.route) 서버 오류·연결 끊김·원문 변경·늦은 응답·악성 문자열을 확인한다.
//
// 준비: npm install  (playwright-core, PC에 Chrome 필요)
// 실행: 앱 폴더에서 python -m http.server 8000 → npm test -- http://localhost:8000/

const { chromium } = require('playwright-core');
const fs = require('fs');
const path = require('path');

const BASE = process.argv[2] || 'http://localhost:8000/';
const SHOTS = process.argv[3] || path.join(__dirname, 'shots');
fs.mkdirSync(SHOTS, { recursive: true });

const results = [];
function check(name, cond, detail) {
  results.push({ name, ok: !!cond, detail: detail || '' });
}

// 내용이 다 그려지고, 구조 그림도 다 받았거나(또는 실패 안내로 바뀌었을) 때까지
const LOADED = () => document.querySelector('article.drug') && !document.querySelector('.loading') && !document.querySelector('.skeleton')
  && [...document.querySelectorAll('.structure img')].every((img) => img.complete);
const CORS = { 'Access-Control-Allow-Origin': '*' };
const json = (route, status, body) => route.fulfill({ status, headers: CORS, contentType: 'application/json', body: JSON.stringify(body) });

async function openDrug(page, hash) {
  await page.evaluate((hsh) => { location.hash = hsh; }, hash);
  await page.waitForSelector('article.drug', { timeout: 10000 });
  await page.waitForFunction(LOADED, null, { timeout: 60000 });
}

(async () => {
  const browser = await chromium.launch({ channel: 'chrome', headless: true });

  /* ===================== 1부: 실제 PubChem ===================== */
  const ctx = await browser.newContext({ viewport: { width: 1200, height: 900 }, locale: 'ko-KR' });
  const page = await ctx.newPage();
  const errors = [];
  const pubchemReqs = [];
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  page.on('console', (m) => {
    // 없는 이름 검색에서 PubChem이 돌려주는 404는 정상 동작이라 제외한다
    if (m.type() === 'error' && !/status of 404/.test(m.text())) errors.push('console: ' + m.text());
  });
  page.on('request', (r) => { if (r.url().startsWith('https://pubchem.ncbi.nlm.nih.gov/')) pubchemReqs.push({ t: Date.now(), url: r.url() }); });

  await page.goto(BASE, { waitUntil: 'networkidle' });
  const drugs = await page.evaluate(() => window.DRUGS);
  check('처음 화면: 상비약 카드 10개', (await page.$$('.drug-card')).length === 10);
  const homeOrder = await page.$$eval('main h2', (hs) => hs.map((x) => x.textContent));
  check('처음 화면 흐름: 상비약 목록 → 목록에 없는 약 찾기', JSON.stringify(homeOrder) === JSON.stringify(['상비약 10종', '목록에 없는 약 찾기']), homeOrder.join(' → '));
  await page.screenshot({ path: path.join(SHOTS, '01_home.png'), fullPage: true });

  for (const d of drugs.list) {
    const reqFrom = pubchemReqs.length;
    await openDrug(page, `#/drug/${d.id}`);
    const sent = pubchemReqs.slice(reqFrom).map((r) => r.url);
    const v = await page.evaluate(() => ({
      h1: document.querySelector('h1').textContent,
      meta: document.querySelector('.meta').textContent,
      rows: [...document.querySelectorAll('.props tr')].map((tr) => tr.querySelector('td').textContent),
      img: (document.querySelector('.structure img') || {}).naturalWidth || 0,
      ko: (document.querySelector('.desc-ko') || {}).textContent || '',
      trNote: [...document.querySelectorAll('.tr-note')].map((x) => x.textContent).join(' '),
      en: (document.querySelector('.desc-en') || {}).textContent || '',
      src: (document.querySelector('.src') || {}).textContent || '',
      ghs: document.querySelectorAll('.ghs-card').length,
      ghsNone: /GHS 분류 정보가 없어요/.test(document.body.textContent),
      errors: [...document.querySelectorAll('.error')].map((e) => e.textContent),
      sections: [...document.querySelectorAll('article.drug h2')].map((x) => x.textContent),
      descOrder: [...document.querySelectorAll('.desc > *')].map((x) => x.className || x.tagName),
      figcaption: (document.querySelector('.structure figcaption') || {}).textContent,
      labels: /번역 \(참고용\)|원문 \(영어\)/.test(document.querySelector('.desc').textContent),
      apiPanel: /이 화면에 쓰인 API 요청/.test(document.body.textContent),
      ghsNotes: (() => {
        const panel = [...document.querySelectorAll('.panel')].find((x) => x.querySelector('h2').textContent === '안전성 분류 (GHS)');
        const note = panel && panel.querySelector('.panel-note');
        return { first: note ? note.textContent : '', points: panel ? panel.querySelectorAll('.panel-points li').length : 0 };
      })(),
      krNote: document.querySelector('.kr-note') ? { text: document.querySelector('.kr-note').textContent, href: document.querySelector('.kr-note a').getAttribute('href') } : null,
      // 화면에 'null'·'undefined'라는 글자 조각이 끼어들지 않았는지
      junk: (() => {
        const w = document.createTreeWalker(document.querySelector('main'), NodeFilter.SHOW_TEXT);
        let n = 0;
        while (w.nextNode()) { const t = w.currentNode.textContent.trim(); if (t === 'null' || t === 'undefined') n++; }
        return n;
      })(),
      docTitle: document.title,
      ghsScope: /복용은 제품 설명서/.test(document.body.textContent),
      signalText: [...document.querySelectorAll('.signal')].map((s) => s.textContent).join(' '),
    }));
    check(`${d.ko}: 화면에 'null'·'undefined' 글자 없음`, v.junk === 0, `${v.junk}개`);
    check(`${d.ko}: 탭 제목`, v.docTitle.startsWith(d.ko), v.docTitle);
    if (v.ghs > 0) {
      check(`${d.ko}: GHS는 복용 안전성과 기준이 다르다는 안내`, v.ghsScope);
      check(`${d.ko}: 신호어는 작은따옴표로 표시`, !/[「」]/.test(v.signalText) && /신호어 '/.test(v.signalText), v.signalText.slice(0, 80));
    }
    check(`${d.ko}: 국내 허가사항 참고 ${d.krNote ? '표시' : '없음'}`,
      d.krNote ? (v.krNote && v.krNote.text.includes(d.krNote.text) && v.krNote.href === d.krNote.url) : !v.krNote, JSON.stringify(v.krNote));
    check(`${d.ko}: 제목`, v.h1.includes(d.ko), v.h1);
    check(`${d.ko}: CID ${d.cid}`, v.meta.includes(`CID ${d.cid}`), v.meta);
    check(`${d.ko}: 기본 특성 9행 (분자식 있음)`, v.rows.length === 9 && /^C\d/.test(v.rows[0]), v.rows.join(' | '));
    check(`${d.ko}: 구조 그림 로드`, v.img > 0);
    check(`${d.ko}: 번역 표시`, v.ko === d.desc.ko);
    // 번역 기준 원문이 지금 PubChem 원문과 같으면 경고가 없어야 한다
    check(`${d.ko}: 번역 기준 원문 = 지금 PubChem 원문(바뀜 경고 없음)`,
      !/달라졌어요/.test(v.trNote) && v.en.replace(/\s+/g, ' ').trim() === d.desc.original, v.trNote || '(안내 없음)');
    check(`${d.ko}: 출처 줄 "출처: ${d.desc.source}"`, v.src.startsWith('출처: ') && v.src.includes(d.desc.source), v.src);
    check(`${d.ko}: 안전성 분류 표시(카드 또는 '정보 없음')`, v.ghs > 0 || v.ghsNone, `cards=${v.ghs}`);
    check(`${d.ko}: 오류 상자 없음`, v.errors.length === 0, v.errors.join(' | '));
    // 약 하나를 처음 열면 PubChem 요청 4건: 이름→특성, 구조 그림, 설명, GHS
    const kinds = ['/property/', '/PNG', 'heading=Record+Description', 'heading=GHS+Classification'];
    check(`${d.ko}: PubChem 요청 4건(특성·구조 그림·설명·GHS)`,
      sent.length === 4 && kinds.every((k) => sent.some((u) => u.includes(k))), sent.map((u) => u.replace(/^https:\/\/pubchem\.ncbi\.nlm\.nih\.gov/, '')).join(' | '));
    if (d.id === 'acetaminophen') {
      check('약물 화면 흐름: 구조·설명 → 기본 특성 → 안전성 분류 (API 요청 패널 없음)',
        JSON.stringify(v.sections) === JSON.stringify(['어떤 약인가요?', '기본 특성', '안전성 분류 (GHS)']) && !v.apiPanel, v.sections.join(' → '));
      const order = v.descOrder.filter((c) => /desc-ko|desc-en|src/.test(c));
      check('설명 흐름: 번역 → 원문 → 출처', JSON.stringify(order) === JSON.stringify(['desc-ko', 'desc-en', 'src']), v.descOrder.join(' → '));
      check("설명: '번역 (참고용)'·'원문 (영어)' 이름표 없음, 번역 안내 문장 없음", !v.labels && !/원문 기준으로 이 앱에서/.test(v.trNote), v.trNote);
      check("구조 그림 설명은 '2D 분자 구조'", v.figcaption === '2D 분자 구조', v.figcaption);
      check('GHS 안내: 첫 문장은 한 줄(참고용), 주의할 점은 항목 2개',
        v.ghsNotes.first === 'PubChem에 실린 출처별 분류를 원문 그대로 보여 줘요(참고용).' && v.ghsNotes.points === 2, JSON.stringify(v.ghsNotes));
    }
    if (d.id === 'acetaminophen') await page.screenshot({ path: path.join(SHOTS, '02_acetaminophen.png'), fullPage: true });
  }

  // 목록 밖 약물: 영어 자유 검색
  await page.evaluate(() => { location.hash = '#/'; });
  await page.fill('#q', 'melatonin');
  await page.click('.search button[type=submit]');
  await page.waitForSelector('article.drug');
  await page.waitForFunction(LOADED, null, { timeout: 60000 });
  const mel = await page.evaluate(() => ({
    h1: document.querySelector('h1').textContent,
    ko: !!document.querySelector('.desc-ko'),
    note: [...document.querySelectorAll('.tr-note')].map((x) => x.textContent).join(' '),
    en: !!document.querySelector('.desc-en'),
  }));
  check('자유 검색(melatonin): PubChem 이름으로 제목', /melatonin/i.test(mel.h1), mel.h1);
  check('자유 검색: 원문만 보이고 번역 없음 안내', mel.en && !mel.ko && /10종만/.test(mel.note), JSON.stringify(mel));
  await page.screenshot({ path: path.join(SHOTS, '03_melatonin.png'), fullPage: true });

  // 한글 검색: 목록에 있으면 그 약으로, 없으면 안내(요청을 보내지 않음)
  await page.evaluate(() => { location.hash = '#/'; });
  await page.fill('#q', '아스피린');
  await page.click('.search button[type=submit]');
  const toAspirin = await page.waitForFunction(() => location.hash === '#/drug/aspirin', null, { timeout: 5000 }).then(() => true, () => false);
  check('한글 검색(아스피린) → 목록의 아스피린 화면', toAspirin);

  // 한글 한 글자('로')는 바로 넘어가지 않고 후보를 보여 준다
  await page.evaluate(() => { location.hash = '#/'; });
  await page.waitForSelector('#q');
  await page.fill('#q', '로');
  await page.click('.search button[type=submit]');
  const ro = await page.waitForSelector('.form-msg', { timeout: 3000 }).then((el) => el.evaluate((x) => ({ text: x.textContent, links: x.querySelectorAll('a').length })), () => null);
  check("한글 한 글자('로') → 후보 목록을 보여 주고 바로 넘어가지 않음",
    ro && /들어간 약/.test(ro.text) && ro.links >= 2 && (await page.evaluate(() => location.hash)) === '#/', JSON.stringify(ro));
  // 두 글자 이상이 한 약에만 들어맞으면('프로펜') 그 약으로 (위 확인이 실패해 화면이 넘어갔어도 처음 화면에서 이어 간다)
  await page.evaluate(() => { location.hash = '#/'; });
  await page.waitForSelector('#q');
  await page.fill('#q', '프로펜');
  await page.click('.search button[type=submit]');
  const toIbu = await page.waitForFunction(() => location.hash === '#/drug/ibuprofen', null, { timeout: 5000 }).then(() => true, () => false);
  check("한글 일부('프로펜') → 이부프로펜 화면", toIbu);
  await page.evaluate(() => { location.hash = '#/'; });
  await page.waitForSelector('#q');
  const before = pubchemReqs.length;
  await page.fill('#q', '타이레놀');
  await page.click('.search button[type=submit]');
  const msgEl = await page.waitForSelector('.form-msg', { timeout: 3000 }).catch(() => null);
  const msg = msgEl ? await msgEl.textContent() : '(안내 문구 없음)';
  check('목록에 없는 한글 이름 → 안내 문구, PubChem 요청 안 함', /영어 이름으로 검색/.test(msg) && pubchemReqs.length === before, `${msg} / 요청 ${pubchemReqs.length - before}회`);
  check('안내 후 입력한 글자가 남아 있음', (await page.$('#q')) && (await page.inputValue('#q')) === '타이레놀');

  // 없는 이름
  await page.evaluate(() => { location.hash = `#/search/${encodeURIComponent('notarealdrugxyz')}`; });
  await page.waitForSelector('.error', { timeout: 30000 });
  const nf = await page.textContent('.error');
  check('없는 이름 → 찾지 못했다는 안내, 다시 시도 버튼 없음', /찾지 못했어요/.test(nf) && !(await page.$('.error button')), nf);
  const nfv = await page.evaluate(() => ({
    h1: document.querySelector('h1').textContent,
    title: document.title,
    typed: (document.querySelector('#q') || {}).value,
    backLinks: [...document.querySelectorAll('article.drug a')].filter((a) => /목록으로/.test(a.textContent)).length,
  }));
  check('없는 이름 → 제목은 "검색 결과 없음"(잘못 친 이름을 제목으로 쓰지 않음)', nfv.h1 === '검색 결과 없음' && nfv.title.startsWith('검색 결과 없음'), JSON.stringify(nfv));
  check('없는 이름 → 바로 다시 검색할 수 있는 검색창(입력값 유지), "목록으로" 링크는 하나', nfv.typed === 'notarealdrugxyz' && nfv.backLinks === 1, JSON.stringify(nfv));

  // 오류 화면의 검색창: 같은 이름으로 다시 검색하면 실제로 다시 찾아본다
  await page.evaluate(() => { document.querySelector('article.drug').dataset.marker = 'old'; });
  const beforeRetry = pubchemReqs.length;
  await page.click('.search button[type=submit]');
  await page.waitForFunction(() => { const a = document.querySelector('article.drug'); return a && !a.dataset.marker && document.querySelector('.error'); }, null, { timeout: 30000 }).catch(() => {});
  check('오류 화면에서 같은 이름으로 다시 검색 → 다시 요청하고 화면을 새로 그림',
    pubchemReqs.length === beforeRetry + 1 && !(await page.evaluate(() => (document.querySelector('article.drug') || { dataset: {} }).dataset.marker)), `요청 ${pubchemReqs.length - beforeRetry}회`);
  // 오류 화면에서 한글(목록 밖)을 넣으면 처음 화면으로: 주소와 탭 제목도 처음 화면
  await page.fill('#q', '타이레놀');
  await page.click('.search button[type=submit]');
  const errToHome = await page.waitForSelector('.form-msg', { timeout: 3000 }).then(() => page.evaluate(() => ({ hash: location.hash, title: document.title, grid: !!document.querySelector('.drug-grid') })), () => null);
  check('오류 화면에서 한글 입력 → 처음 화면으로, 주소 #/·탭 제목도 처음 화면', errToHome && errToHome.hash === '#/' && errToHome.grid && !/검색 결과 없음/.test(errToHome.title), JSON.stringify(errToHome));

  // 목록 약 이름이 둘 들어 있으면 고르게 한다
  await page.fill('#q', '아스피린 이부프로펜');
  await page.click('.search button[type=submit]');
  const two = await page.waitForSelector('.form-msg', { timeout: 3000 }).then((el) => el.evaluate((x) => ({ text: x.textContent, links: x.querySelectorAll('a').length })), () => null);
  check("목록 약 둘('아스피린 이부프로펜') → 두 약 링크로 고르게 함", two && /여러 개/.test(two.text) && two.links === 2, JSON.stringify(two));

  // 목록 약 이름 그대로 들어온 주소(#/search/aspirin) → 목록 항목, "같은 물질" 안내는 붙이지 않음
  await page.evaluate(() => { location.hash = '#/search/aspirin'; });
  await page.waitForSelector('article.drug');
  await page.waitForFunction(LOADED, null, { timeout: 60000 });
  const asp = await page.evaluate(() => ({ h1: document.querySelector('h1').textContent, meta: document.querySelector('.meta').textContent }));
  check('#/search/aspirin → 목록의 아스피린, "같은 물질" 안내 없음', asp.h1.includes('아스피린') && !/같은 물질/.test(asp.meta), JSON.stringify(asp));
  // 약물 화면 아래쪽에서 로고를 눌러 처음 화면으로 가면 맨 위부터 보인다.
  // 창이 처음 화면보다 크면 스크롤할 곳이 없어 저절로 맨 위가 되므로, 이 확인은 낮은 창(500px)에서 한다.
  await page.setViewportSize({ width: 1200, height: 500 });
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  const scrolledFrom = await page.evaluate(() => window.scrollY);
  await page.click('.brand');
  await page.waitForSelector('.drug-grid');
  const homeCanScroll = await page.evaluate(() => document.documentElement.scrollHeight > window.innerHeight);
  const homeY = await page.evaluate(() => window.scrollY);
  check('약물 화면 아래에서 로고 → 처음 화면이 맨 위부터', scrolledFrom > 0 && homeCanScroll && homeY === 0, `출발 ${scrolledFrom}px, 처음 화면 스크롤 가능 ${homeCanScroll}, 도착 ${homeY}px`);
  await page.setViewportSize({ width: 1200, height: 900 });

  // 다른 이름(paracetamol)으로 찾아도 목록 약(아세트아미노펜)과 같은 물질이면 번역까지 보여 준다
  await page.evaluate(() => { location.hash = '#/search/paracetamol'; });
  await page.waitForSelector('article.drug');
  await page.waitForFunction(LOADED, null, { timeout: 60000 });
  const para = await page.evaluate(() => ({
    h1: document.querySelector('h1').textContent,
    meta: document.querySelector('.meta').textContent,
    ko: !!document.querySelector('.desc-ko'),
    tag: (document.querySelector('.drug-head .tag') || {}).textContent,
  }));
  check('paracetamol 검색 → 목록의 아세트아미노펜으로 연결(제목·꼬리표·번역)', para.h1.includes('아세트아미노펜') && para.ko && para.tag === '진통·해열제' && /같은 물질/.test(para.meta), JSON.stringify(para));

  // 주소창에 한글을 직접 넣어도 PubChem으로 보내지 않는다(#/search/프로펜 → 이부프로펜)
  const beforeHangul = pubchemReqs.length;
  await page.evaluate(() => { location.hash = `#/search/${encodeURIComponent('프로펜')}`; });
  const toIbu2 = await page.waitForFunction(() => location.hash === '#/drug/ibuprofen', null, { timeout: 5000 }).then(() => true, () => false);
  await page.waitForTimeout(500);
  const hangulSent = pubchemReqs.slice(beforeHangul).filter((r) => /%E[A-D]%/i.test(r.url)).length;
  check('주소창 #/search/프로펜 → 한글을 PubChem에 보내지 않고 이부프로펜으로', toIbu2 && hangulSent === 0, `이동 ${toIbu2}, 한글 요청 ${hangulSent}회`);
  await page.waitForFunction(LOADED, null, { timeout: 60000 });

  // 맞는 화면이 없는 주소
  await page.evaluate(() => { location.hash = '#/drug/no-such-drug'; });
  const notice = await page.waitForSelector('.notice', { timeout: 3000 }).then((el) => el.textContent(), () => null);
  check('잘못된 주소 → 처음 화면과 안내', !!notice && !!(await page.$('.drug-grid')), notice);

  // 빠르게 여러 약을 오가는 경우: 처음 보는 약 8개를 0.08초 간격으로 연달아 연다.
  // 간격 장치가 없으면 이 순간에 요청이 몰려 초당 5회를 넘는다.
  const burstFrom = pubchemReqs.length;
  for (const name of ['diphenhydramine', 'famotidine', 'pseudoephedrine', 'guaifenesin', 'cimetidine', 'omeprazole', 'simethicone', 'ranitidine']) {
    await page.evaluate((n) => { location.hash = `#/search/${n}`; }, name);
    await page.waitForTimeout(80);
  }
  await page.waitForFunction(LOADED, null, { timeout: 60000 });
  await page.waitForTimeout(500);

  // 요청 속도: 어떤 1초 구간에도 5회 이하, 1분에 400회 이하
  const maxInOneSecond = (list) => {
    let max = 0;
    for (let i = 0; i < list.length; i++) {
      let n = 0;
      for (let j = i; j < list.length && list[j] - list[i] < 1000; j++) n++;
      max = Math.max(max, n);
    }
    return max;
  };
  const ts = pubchemReqs.map((r) => r.t);
  const burstTs = ts.slice(burstFrom);
  check('빠르게 8개 약을 오갈 때: 어떤 1초 구간에도 요청 5회 이하', burstTs.length >= 8 && maxInOneSecond(burstTs) <= 5,
    `최대 ${maxInOneSecond(burstTs)}회/초, 이 구간 요청 ${burstTs.length}회`);
  check('PubChem 규칙: 전체에서 어떤 1초 구간에도 요청 5회 이하', maxInOneSecond(ts) <= 5, `최대 ${maxInOneSecond(ts)}회/초, 총 ${ts.length}회`);
  // 앱은 모든 요청을 0.3초 간격으로 줄 세운다. 타이머 오차를 감안해 0.2초(초당 5회 간격) 이상인지 본다.
  const gaps = ts.slice(1).map((t, i) => t - ts[i]);
  check('요청 간격 장치: 연속 요청 사이가 모두 0.2초 이상', Math.min(...gaps) >= 200, `가장 짧은 간격 ${Math.min(...gaps)}ms`);
  const maxInWindow = (list, ms) => { let max = 0; for (let i = 0, j = 0; i < list.length; i++) { while (list[i] - list[j] >= ms) j++; max = Math.max(max, i - j + 1); } return max; };
  check('PubChem 규칙: 어떤 1분 구간에도 요청 400회 이하', maxInWindow(ts, 60000) <= 400, `최대 회/분`);
  check('1부 콘솔 오류 없음', errors.length === 0, errors.join(' || '));

  // 휴대폰 화면 + 어두운 테마
  const m = await browser.newContext({ viewport: { width: 390, height: 844 }, colorScheme: 'dark', deviceScaleFactor: 2 });
  const mp = await m.newPage();
  await mp.goto(BASE + '#/drug/ibuprofen');
  await mp.waitForFunction(LOADED, null, { timeout: 60000 });
  check('휴대폰: 가로 넘침 없음', !(await mp.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)));
  const bg = await mp.evaluate(() => getComputedStyle(document.body).backgroundColor);
  const rgb = (bg.match(/\d+/g) || []).slice(0, 3).map(Number);
  check('어두운 테마: 배경이 어두움', rgb.length === 3 && rgb[0] + rgb[1] + rgb[2] < 150, bg);
  await mp.screenshot({ path: path.join(SHOTS, '04_mobile_dark.png'), fullPage: true });
  await m.close();

  /* ===================== 2부: 가짜 응답 ===================== */
  async function mockedPage() {
    const c = await browser.newContext({ viewport: { width: 1200, height: 900 } });
    const p = await c.newPage();
    p.on('dialog', (dlg) => dlg.dismiss());
    return { c, p };
  }
  const descJson = (text, source = 'LiverTox', url = 'https://www.ncbi.nlm.nih.gov/books/') => ({
    Record: {
      Reference: [{ ReferenceNumber: 1, SourceName: source, URL: url }],
      Section: [{ TOCHeading: 'Names and Identifiers', Section: [{ TOCHeading: 'Record Description', Information: [{ ReferenceNumber: 1, Value: { StringWithMarkup: [{ String: text }] } }] }] }],
    },
  });

  // (1) 서버 혼잡 503 → 안내 + 다시 시도 → 정상
  {
    const { c, p } = await mockedPage();
    let busy = true;
    await p.route('**/rest/pug/compound/name/**', (route) => (busy ? json(route, 503, { Fault: { Code: 'PUGREST.ServerBusy', Message: 'Too many requests' } }) : route.continue()));
    await p.goto(BASE + '#/drug/caffeine');
    await p.waitForSelector('.error');
    const t = await p.textContent('.error');
    check('가짜 503: 서버가 바쁘다는 안내 + 다시 시도 버튼', /바빠요/.test(t) && !!(await p.$('.error button')), t);
    busy = false;
    await p.click('.error button');
    await p.waitForFunction(LOADED, null, { timeout: 60000 });
    check('가짜 503 뒤 다시 시도 → 정상 표시', (await p.textContent('.meta')).includes('CID 2519'));
    await c.close();
  }

  // (2) 연결 끊김
  {
    const { c, p } = await mockedPage();
    await p.route('https://pubchem.ncbi.nlm.nih.gov/**', (route) => route.abort('internetdisconnected'));
    await p.goto(BASE + '#/drug/caffeine');
    await p.waitForSelector('.error');
    const t = await p.textContent('.error');
    check('연결 끊김: 인터넷 연결 안내', /인터넷 연결/.test(t), t);
    await c.close();
  }

  // (3) GHS 정보 없음(404) → 오류가 아니라 '정보 없음'
  {
    const { c, p } = await mockedPage();
    await p.route(/pug_view\/data\/compound\/\d+\/JSON\?heading=GHS\+Classification/, (route) => json(route, 404, { Fault: { Code: 'PUGVIEW.NotFound', Message: 'No data' } }));
    await p.goto(BASE + '#/drug/loratadine');
    await p.waitForFunction(LOADED, null, { timeout: 60000 });
    const t = await p.evaluate(() => [...document.querySelectorAll('.panel')].find((x) => x.querySelector('h2').textContent === '안전성 분류 (GHS)').textContent);
    check('GHS 404 → "GHS 분류 정보가 없어요", 오류 상자 없음', /GHS 분류 정보가 없어요/.test(t) && !(await p.$('.error')), t.slice(0, 120));
    await c.close();
  }

  // (4) 원문이 바뀐 경우 → 경고와 최신 원문
  {
    const { c, p } = await mockedPage();
    await p.route(/pug_view\/data\/compound\/\d+\/JSON\?heading=Record\+Description/, (route) => json(route, 200, descJson('Naproxen is a changed description for testing.')));
    await p.goto(BASE + '#/drug/naproxen');
    await p.waitForFunction(LOADED, null, { timeout: 60000 });
    // 경고(.tr-note)가 아예 없을 때도 점검이 멈추지 않고 FAIL로 기록되게 한다
    const v = await p.evaluate(() => ({ note: document.querySelector('.tr-note')?.textContent ?? '', en: document.querySelector('.desc-en')?.textContent ?? '' }));
    check('원문 변경 → 번역과 달라졌다는 경고 + 최신 원문 표시', /달라졌어요/.test(v.note) && /changed description/.test(v.en), JSON.stringify(v));
    await c.close();
  }

  // (5) 악성 문자열과 위험한 링크 → 글자로만 표시, 링크로 만들지 않음
  {
    const { c, p } = await mockedPage();
    await p.route(/pug_view\/data\/compound\/\d+\/JSON\?heading=Record\+Description/, (route) => json(route, 200,
      descJson('<img src=x onerror="window.__xss=1"> evil', 'LiverTox', 'javascript:window.__xss=2')));
    await p.goto(BASE + '#/search/' + encodeURIComponent('caffeine'));
    await p.waitForFunction(LOADED, null, { timeout: 60000 });
    const v = await p.evaluate(() => ({
      xss: window.__xss || 0,
      imgInDesc: !!document.querySelector('.desc-en img'),
      text: document.querySelector('.desc-en').textContent,
      jsLink: [...document.querySelectorAll('a')].some((a) => /^javascript:/i.test(a.getAttribute('href') || '')),
    }));
    check('악성 문자열이 실행되지 않고 글자로 보임', v.xss === 0 && !v.imgInDesc && v.text.includes('<img'), JSON.stringify(v));
    check('javascript: 주소는 링크로 만들지 않음', !v.jsLink);
    await c.close();
  }

  // (6) 늦게 도착한 앞 약물(아스피린)의 '성공' 응답이 지금 화면(세티리진)에 끼어들지 않음
  {
    const { c, p } = await mockedPage();
    const leftover = [];
    await p.route('**/rest/pug/compound/name/aspirin/**', async (route) => {
      await new Promise((r) => setTimeout(r, 2500));
      route.continue();
    });
    await p.goto(BASE + '#/drug/aspirin');
    await p.waitForSelector('article.drug');
    await p.evaluate(() => { location.hash = '#/drug/cetirizine'; });
    p.on('request', (r) => { if (/compound\/(cid\/)?2244\//.test(r.url())) leftover.push(r.url()); }); // 아스피린 CID 2244
    await p.waitForFunction(LOADED, null, { timeout: 60000 });
    await p.waitForTimeout(4000); // 아스피린 응답이 도착하고 처리될 때까지 기다린다
    const h1 = await p.textContent('h1');
    const meta = await p.textContent('.meta');
    check('늦은 성공 응답: 화면은 계속 세티리진', h1.includes('세티리진') && meta.includes('CID 2678'), `${h1} / ${meta}`);
    check('늦은 성공 응답: 탭 제목도 세티리진', (await p.title()).includes('세티리진'), await p.title());
    check('늦은 성공 응답: 떠난 약물의 추가 요청(설명·GHS·그림)을 보내지 않음', leftover.length === 0, leftover.join(' | '));
    await c.close();
  }

  // (7) 늦게 도착한 앞 약물의 '실패' 응답이 지금 화면을 오류 화면으로 바꾸지 않음
  {
    const { c, p } = await mockedPage();
    await p.route('**/rest/pug/compound/name/aspirin/**', async (route) => {
      await new Promise((r) => setTimeout(r, 2500));
      json(route, 503, { Fault: { Code: 'PUGREST.ServerBusy' } });
    });
    await p.goto(BASE + '#/drug/aspirin');
    await p.waitForSelector('article.drug');
    await p.evaluate(() => { location.hash = '#/drug/cetirizine'; });
    await p.waitForFunction(LOADED, null, { timeout: 60000 });
    await p.waitForTimeout(4000);
    const v = await p.evaluate(() => ({ h1: document.querySelector('h1').textContent, error: !!document.querySelector('.error'), props: document.querySelectorAll('.props tr').length }));
    check('늦은 실패 응답: 세티리진 화면이 오류로 바뀌지 않음', v.h1.includes('세티리진') && !v.error && v.props === 9, JSON.stringify(v));
    await c.close();
  }

  // (8) 설명 칸만 실패 → 그 칸에만 오류, 다시 시도하면 그 칸만 다시 불러온다
  {
    const { c, p } = await mockedPage();
    let fail = true;
    let descHits = 0;
    let propHits = 0;
    await p.route(/pug_view\/data\/compound\/\d+\/JSON\?heading=Record\+Description/, (route) => { descHits++; return fail ? json(route, 503, { Fault: { Code: 'PUGREST.ServerBusy' } }) : route.continue(); });
    p.on('request', (r) => { if (r.url().includes('/property/')) propHits++; });
    await p.goto(BASE + '#/drug/aspirin');
    await p.waitForFunction(LOADED, null, { timeout: 60000 });
    check('설명 칸만 503 → 그 칸에만 오류와 다시 시도 버튼, 나머지는 정상',
      !!(await p.$('.desc .error button')) && (await p.$$('.props tr')).length === 9 && (await p.$$('.error')).length === 1);
    await p.evaluate(() => { document.querySelector('.props').dataset.marker = 'kept'; });
    fail = false;
    await p.click('.desc .error button');
    await p.waitForFunction(LOADED, null, { timeout: 60000 });
    const v = await p.evaluate(() => ({
      kept: (document.querySelector('.props') || { dataset: {} }).dataset.marker,
      ko: !!document.querySelector('.desc-ko'),
    }));
    check('칸 다시 시도 → 나머지 화면은 그대로 두고 설명만 다시 불러옴', v.kept === 'kept' && v.ko, JSON.stringify(v));
    check('칸 다시 시도 → 설명만 다시 요청(설명 2회, 이름·특성 1회)', descHits === 2 && propHits === 1, `설명 ${descHits}회, 이름·특성 ${propHits}회`);
    const focus = await p.evaluate(() => ({ tag: document.activeElement.tagName, inDesc: !!document.activeElement.closest('.desc') }));
    check('칸 다시 시도 → 결과가 온 뒤에도 초점이 그 칸 제목에 남음', focus.tag === 'H2' && focus.inDesc, JSON.stringify(focus));
    await c.close();
  }

  // (8-2) 서버 오류(500) → 전용 안내
  {
    const { c, p } = await mockedPage();
    await p.route(/pug_view\/data\/compound\/\d+\/JSON\?heading=Record\+Description/, (route) => json(route, 500, {}));
    await p.goto(BASE + '#/drug/caffeine');
    await p.waitForFunction(LOADED, null, { timeout: 60000 });
    const t = await p.textContent('.desc');
    check('서버 오류(500) → "서버에서 오류가 났어요", 다시 시도 버튼', /서버에서 오류가 났어요/.test(t) && !!(await p.$('.desc .error button')), t.slice(0, 100));
    await c.close();
  }

  // (8-3) 목록 약인데 번역한 출처(MeSH)가 없고 다른 출처 원문만 올 때 → 맞는 안내, 국내 허가사항 주석은 붙이지 않음
  {
    const { c, p } = await mockedPage();
    await p.route(/pug_view\/data\/compound\/\d+\/JSON\?heading=Record\+Description/, (route) => json(route, 200, descJson('Cetirizine is a member of the class of piperazines.', 'ChEBI', 'https://www.ebi.ac.uk/chebi/')));
    await p.goto(BASE + '#/drug/cetirizine');
    await p.waitForFunction(LOADED, null, { timeout: 60000 });
    const v = await p.evaluate(() => ({
      note: [...document.querySelectorAll('.tr-note')].map((x) => x.textContent).join(' '),
      kr: !!document.querySelector('.kr-note'),
      ko: !!document.querySelector('.desc-ko'),
    }));
    check('번역 출처가 없을 때 → "다른 출처의 원문만" 안내, 번역·국내 주석 없음', /다른 출처의 원문만/.test(v.note) && !v.kr && !v.ko, JSON.stringify(v));
    await c.close();
  }

  // (9) 400 → 다시 시도 버튼 없이 안내 + 검색창
  {
    const { c, p } = await mockedPage();
    await p.route('**/rest/pug/compound/name/**', (route) => json(route, 400, { Fault: { Code: 'PUGREST.BadRequest', Message: 'Bad request' } }));
    await p.goto(BASE + '#/search/' + encodeURIComponent('bad/name'));
    await p.waitForSelector('.error');
    const t = await p.textContent('.error');
    check('가짜 400 → "요청을 받아들이지 않았어요(400)", 다시 시도 버튼 없음, 검색창 있음',
      /400/.test(t) && !(await p.$('.error button')) && !!(await p.$('#q')), t);
    await c.close();
  }

  // (9-2) 결과가 빈 응답(HTTP 200) → '찾지 못했어요', 같은 이름으로 다시 검색하면 실제로 다시 요청
  {
    const { c, p } = await mockedPage();
    let nameHits = 0;
    await p.route('**/rest/pug/compound/name/**', (route) => { nameHits++; return json(route, 200, { PropertyTable: { Properties: [] } }); });
    await p.goto(BASE + '#/search/' + encodeURIComponent('emptyresult'));
    await p.waitForSelector('.error');
    const v = await p.evaluate(() => ({ err: document.querySelector('.error').textContent }));
    check('빈 결과(200) → "찾지 못했어요"', /찾지 못했어요/.test(v.err), JSON.stringify(v));
    // 빈 결과도 저장하지 않으므로, 같은 이름으로 다시 검색하면 실제로 다시 묻는다
    await p.click('.search button[type=submit]');
    await p.waitForTimeout(1500);
    check('빈 결과 뒤 같은 이름 다시 검색 → 실제로 다시 요청', nameHits === 2, `이름 요청 ${nameHits}회`);
    await c.close();
  }

  // (9-3) CID로 보낸 요청(GHS)이 400 → 이름을 확인하라는 안내는 붙이지 않음
  {
    const { c, p } = await mockedPage();
    await p.route(/pug_view\/data\/compound\/\d+\/JSON\?heading=GHS\+Classification/, (route) => json(route, 400, { Fault: { Code: 'PUGVIEW.BadRequest' } }));
    await p.goto(BASE + '#/drug/caffeine');
    await p.waitForFunction(LOADED, null, { timeout: 60000 });
    const t = await p.evaluate(() => [...document.querySelectorAll('.panel')].find((x) => x.querySelector('h2').textContent === '안전성 분류 (GHS)').textContent);
    check('CID 요청 400 → "(400)" 안내, 이름 확인 문구 없음', /\(400\)/.test(t) && !/이름에 쓸 수 없는/.test(t), t.slice(0, 120));
    await c.close();
  }

  // (10) 깨진 응답(JSON이 아님) → 그 칸에 오류와 다시 시도
  {
    const { c, p } = await mockedPage();
    await p.route(/pug_view\/data\/compound\/\d+\/JSON\?heading=GHS\+Classification/, (route) => route.fulfill({ status: 200, headers: CORS, contentType: 'text/plain', body: 'not json' }));
    await p.goto(BASE + '#/drug/caffeine');
    await p.waitForFunction(LOADED, null, { timeout: 60000 });
    const v = await p.evaluate(() => {
      const panel = [...document.querySelectorAll('.panel')].find((x) => x.querySelector('h2').textContent === '안전성 분류 (GHS)');
      return { text: panel.textContent, retry: !!panel.querySelector('.error button') };
    });
    check('깨진 응답 → 안전성 칸에 "내용을 읽지 못했어요"와 다시 시도', /내용을 읽지 못했어요/.test(v.text) && v.retry, JSON.stringify(v).slice(0, 200));
    await c.close();
  }

  // (11) 구조 그림 실패
  {
    const { c, p } = await mockedPage();
    await p.route(/\/PNG\?image_size=/, (route) => route.fulfill({ status: 500, body: '' }));
    await p.goto(BASE + '#/drug/caffeine');
    await p.waitForFunction(LOADED, null, { timeout: 60000 });
    const v = await p.evaluate(() => ({ box: document.querySelector('.structure-box').textContent }));
    check('구조 그림 실패 → "구조 그림을 불러오지 못했어요"', /불러오지 못했어요/.test(v.box), JSON.stringify(v));
    await c.close();
  }

  // (12) 시간 초과(20초) → "응답이 너무 늦어요"
  {
    const { c, p } = await mockedPage();
    await p.route(/pug_view\/data\/compound\/\d+\/JSON\?heading=GHS\+Classification/, async (route) => {
      await new Promise((r) => setTimeout(r, 21000));
      try { await route.continue(); } catch (e) { /* 앱이 이미 요청을 끊었다 */ }
    });
    await p.goto(BASE + '#/drug/caffeine');
    await p.waitForFunction(LOADED, null, { timeout: 60000 });
    const v = await p.evaluate(() => ({
      text: [...document.querySelectorAll('.panel')].find((x) => x.querySelector('h2').textContent === '안전성 분류 (GHS)').textContent,
    }));
    check('시간 초과 → "응답이 너무 늦어요"와 다시 시도', /너무 늦어요/.test(v.text) && /다시 시도/.test(v.text), JSON.stringify(v).slice(0, 200));
    await c.close();
  }

  await browser.close();
  const failed = results.filter((r) => !r.ok);
  for (const r of results) console.log(`${r.ok ? 'PASS' : 'FAIL'}  ${r.name}${!r.ok && r.detail ? '  -> ' + r.detail : ''}`);
  console.log(`\n${results.length - failed.length}/${results.length} PASS`);
  process.exit(failed.length ? 1 : 0);
})().catch((e) => {
  console.error('점검 실행 오류:', e);
  process.exit(2);
});
