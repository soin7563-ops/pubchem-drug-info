(() => {
  'use strict';

  /* ---------- PubChem 공식 API 주소 ---------- */
  const PUG = 'https://pubchem.ncbi.nlm.nih.gov/rest/pug'; // PUG REST: 이름→CID, 분자 특성, 구조 그림
  const VIEW = 'https://pubchem.ncbi.nlm.nih.gov/rest/pug_view'; // PUG View: 설명문, GHS 분류 같은 주석 항목
  const PAGE = 'https://pubchem.ncbi.nlm.nih.gov/compound/';

  const PROPS = [
    'Title', 'MolecularFormula', 'MolecularWeight', 'IUPACName', 'ConnectivitySMILES',
    'XLogP', 'TPSA', 'HBondDonorCount', 'HBondAcceptorCount', 'RotatableBondCount',
  ];

  // '어떤 약인지' 설명에 쓸 출처의 우선순위 (화학 구조 설명인 ChEBI는 마지막)
  const DESC_PRIORITY = ['LiverTox', 'Medical Subject Headings (MeSH)', 'NCI Thesaurus (NCIt)', 'FDA Pharm Classes', 'ChEBI'];

  // PubChem 이용 규칙: 초당 5회 이하, 분당 400회 이하.
  // 요청 사이를 300ms 띄운다(초당 약 3회). 브라우저 타이머 오차가 있어도 규칙 안에 들도록 여유를 둔 값이다.
  const MIN_GAP_MS = 300;
  const TIMEOUT_MS = 20000;

  const urls = {
    props: (name) => `${PUG}/compound/name/${encodeURIComponent(name)}/property/${PROPS.join(',')}/JSON`,
    desc: (cid) => `${VIEW}/data/compound/${cid}/JSON?heading=Record+Description`,
    ghs: (cid) => `${VIEW}/data/compound/${cid}/JSON?heading=GHS+Classification`,
    png: (cid) => `${PUG}/compound/cid/${cid}/PNG?image_size=300x300`,
    page: (cid) => `${PAGE}${cid}`,
  };

  const D = window.DRUGS;
  const app = document.getElementById('app');
  if (!D || !Array.isArray(D.list)) {
    app.textContent = '약물 목록(drugs.js)을 불러오지 못했어요.';
    return;
  }
  const byId = new Map(D.list.map((d) => [d.id, d]));
  const byCid = new Map(D.list.map((d) => [d.cid, d]));

  /* ---------- 요청: 간격 두기, 시간 제한, 캐시 ---------- */
  let nextSlot = 0;
  function waitSlot() {
    const now = Date.now();
    const at = Math.max(now, nextSlot);
    nextSlot = at + MIN_GAP_MS;
    return new Promise((resolve) => setTimeout(resolve, at - now));
  }

  class ApiError extends Error {
    constructor(kind, message, status) {
      super(message);
      this.kind = kind; // notfound | empty | badrequest | busy | timeout | network | server | bad
      this.status = status;
    }
  }

  // 잠시 뒤 다시 하면 나아질 수 있는 오류에만 '다시 시도' 버튼을 보여 준다
  const RETRYABLE = new Set(['busy', 'timeout', 'network', 'server', 'bad']);

  const cache = new Map();
  function getJSON(url) {
    if (cache.has(url)) return cache.get(url);
    const p = (async () => {
      await waitSlot();
      const ctl = new AbortController();
      const timer = setTimeout(() => ctl.abort(), TIMEOUT_MS);
      let res;
      let body = null;
      try {
        res = await fetch(url, { signal: ctl.signal });
        try {
          body = await res.json();
        } catch (e) {
          if (e.name === 'AbortError') throw e; // 본문을 읽다가 시간이 다 된 경우
          body = null; // JSON이 아닌 응답
        }
      } catch (e) {
        throw new ApiError(e.name === 'AbortError' ? 'timeout' : 'network', e.message);
      } finally {
        clearTimeout(timer);
      }
      const fault = (body && body.Fault && body.Fault.Code) || '';
      if (res.ok && body && !fault) return body;
      if (res.status === 404 || /NotFound/i.test(fault)) throw new ApiError('notfound', fault || 'Not Found', res.status);
      if (res.status === 503 || /ServerBusy/i.test(fault)) throw new ApiError('busy', fault || 'Server Busy', res.status);
      if (res.status === 400 || /BadRequest/i.test(fault)) throw new ApiError('badrequest', fault || 'Bad Request', res.status);
      if (res.ok) throw new ApiError('bad', '응답을 읽지 못함', res.status);
      throw new ApiError('server', fault || `HTTP ${res.status}`, res.status);
    })();
    cache.set(url, p);
    p.catch(() => cache.delete(url)); // 실패한 요청은 '다시 시도'로 새로 보낼 수 있게 캐시에서 뺀다
    return p;
  }

  /* ---------- 한국어 조사 ---------- */
  // 받침이 있으면 첫째, 없으면 둘째 조사. 한글로 끝나지 않으면 '은(는)'처럼 둘 다 적는다.
  function particle(word, withFinal, withoutFinal) {
    const w = word || '';
    const ch = w.charCodeAt(w.length - 1);
    if (!(ch >= 0xac00 && ch <= 0xd7a3)) return `${withFinal}(${withoutFinal})`;
    return (ch - 0xac00) % 28 !== 0 ? withFinal : withoutFinal;
  }
  const josa = (word, a, b) => `${word}${particle(word, a, b)}`;
  const quoted = (word, a, b) => `'${word}'${particle(word, a, b)}`;

  // byName: 사용자가 입력한 이름으로 보낸 요청인지(이름을 확인하라는 안내는 이때만 맞다)
  function errorText(err, what, byName) {
    switch (err && err.kind) {
      case 'busy': return 'PubChem 서버가 지금 바빠요(503). 잠시 뒤 다시 시도해 주세요.';
      case 'timeout': return 'PubChem 응답이 너무 늦어요. 잠시 뒤 다시 시도해 주세요.';
      case 'network': return 'PubChem에 연결하지 못했어요. 인터넷 연결을 확인해 주세요.';
      case 'badrequest': return byName
        ? 'PubChem이 요청을 받아들이지 않았어요(400). 이름에 쓸 수 없는 문자가 있는지 확인해 주세요.'
        : 'PubChem이 요청을 받아들이지 않았어요(400).';
      case 'bad': return `${josa(what, '을', '를')} 받았지만 내용을 읽지 못했어요. 잠시 뒤 다시 시도해 주세요.`;
      case 'server': return 'PubChem 서버에서 오류가 났어요. 잠시 뒤 다시 시도해 주세요.';
      default: return `${josa(what, '을', '를')} 불러오지 못했어요.`;
    }
  }

  /* ---------- PUG View 응답 읽기 ---------- */
  function viewInfos(json) {
    const refs = new Map(((json.Record && json.Record.Reference) || []).map((r) => [r.ReferenceNumber, r]));
    const out = [];
    (function walk(sections) {
      for (const s of sections || []) {
        for (const inf of s.Information || []) out.push({ inf, ref: refs.get(inf.ReferenceNumber) || {} });
        walk(s.Section);
      }
    })(json.Record && json.Record.Section);
    return out;
  }

  function markupText(value) {
    return ((value && value.StringWithMarkup) || []).map((x) => x.String || '').join(' ').replace(/\s+/g, ' ').trim();
  }

  function parseDescriptions(json) {
    return viewInfos(json)
      .map(({ inf, ref }) => ({ source: ref.SourceName || '', name: ref.Name || '', url: ref.URL || '', text: markupText(inf.Value) }))
      .filter((x) => x.text);
  }

  function pickDescription(list, preferred) {
    if (preferred) {
      const hit = list.find((x) => x.source === preferred);
      if (hit) return hit;
    }
    for (const src of DESC_PRIORITY) {
      const hit = list.find((x) => x.source === src);
      if (hit) return hit;
    }
    return null;
  }

  function parseGhs(json) {
    const groups = new Map();
    for (const { inf, ref } of viewInfos(json)) {
      const key = inf.ReferenceNumber;
      if (!groups.has(key)) {
        groups.set(key, { source: ref.SourceName || '', name: ref.Name || '', url: ref.URL || '', pictograms: [], signal: '', hazards: [], pcodes: '', notes: [] });
      }
      const g = groups.get(key);
      const strings = (inf.Value && inf.Value.StringWithMarkup) || [];
      if (inf.Name === 'Pictogram(s)') {
        for (const s of strings) {
          for (const m of s.Markup || []) {
            const code = /GHS0[1-9]/.exec(m.URL || '');
            if (code && !g.pictograms.some((p) => p.code === code[0])) g.pictograms.push({ code: code[0], label: m.Extra || '' });
          }
        }
      } else if (inf.Name === 'Signal') {
        g.signal = markupText(inf.Value);
      } else if (inf.Name === 'GHS Hazard Statements') {
        g.hazards.push(...strings.map((s) => (s.String || '').trim()).filter(Boolean));
      } else if (inf.Name === 'Precautionary Statement Codes') {
        g.pcodes = markupText(inf.Value);
      } else {
        const t = markupText(inf.Value);
        if (t) g.notes.push(t);
      }
    }
    return [...groups.values()];
  }

  /* ---------- DOM 도우미 ---------- */
  const present = (k) => k != null && k !== false;

  function h(tag, props, ...kids) {
    const node = document.createElement(tag);
    if (props) {
      for (const [k, v] of Object.entries(props)) {
        if (v == null || v === false) continue;
        if (k === 'class') node.className = v;
        else if (k.startsWith('on')) node.addEventListener(k.slice(2), v);
        else node.setAttribute(k, v === true ? '' : String(v));
      }
    }
    for (const kid of kids.flat(Infinity)) {
      if (!present(kid)) continue;
      node.append(kid instanceof Node ? kid : document.createTextNode(String(kid)));
    }
    return node;
  }

  // 화면 내용을 바꿀 때는 항상 이 함수를 쓴다. replaceChildren은 null을 "null" 글자로 넣기 때문이다.
  function fill(node, ...kids) {
    node.replaceChildren(...kids.flat(Infinity).filter(present));
  }

  // 외부 데이터에서 온 주소는 http(s)만 링크로 만든다
  function safeLink(url, text) {
    if (!/^https?:\/\//i.test(url || '')) return h('span', null, text);
    return h('a', { href: url, target: '_blank', rel: 'noopener noreferrer' }, text);
  }

  /* ---------- '이 화면에 쓰인 API 요청' 기록 ---------- */
  const STATUS_TEXT = {
    notfound: '정보 없음 (404)', empty: '결과 없음', badrequest: '잘못된 요청 (400)', busy: '서버 혼잡 (503)', timeout: '시간 초과',
    network: '연결 실패', server: '서버 오류', bad: '응답 해석 실패', image: '불러오기 실패',
  };

  function logCall(list, label, url) {
    const reused = cache.has(url);
    const status = h('span', { class: 'api-status' }, '요청 중…');
    list.append(h('li', null,
      h('div', { class: 'api-row' }, h('span', { class: 'api-label' }, label), status),
      h('code', null, safeLink(url, url))));
    return {
      ok() {
        status.textContent = reused ? '성공 · 저장된 응답 재사용' : '성공';
        status.className = 'api-status api-status--ok';
      },
      fail(err) {
        const kind = err && err.kind;
        status.textContent = STATUS_TEXT[kind] || '실패';
        status.className = `api-status ${kind === 'notfound' || kind === 'empty' ? 'api-status--none' : 'api-status--bad'}`;
      },
    };
  }

  // JSON 요청을 보내면서 기록에도 남긴다. validate는 응답이 쓸 만한지 확인하고, 아니면 오류를 던진다.
  function track(list, label, url, validate) {
    const entry = logCall(list, label, url);
    const p = getJSON(url).then((json) => {
      if (validate) {
        try {
          validate(json);
        } catch (e) {
          cache.delete(url); // 쓸 수 없는 응답(예: 빈 결과)은 저장하지 않아 다시 검색하면 실제로 다시 묻는다
          throw e;
        }
      }
      return json;
    });
    p.then(() => entry.ok(), (err) => entry.fail(err));
    return p;
  }

  function errorBox(message, retry) {
    return h('div', { class: 'error', role: 'alert' },
      h('p', null, message),
      retry ? h('button', { class: 'btn btn--ghost', type: 'button', onclick: retry }, '다시 시도') : null);
  }

  const norm = (s) => (s || '').replace(/\s+/g, ' ').trim();

  /* ---------- 화면 이동 ---------- */
  const HOME_TITLE = '생활 속 약물 정보 · PubChem';
  let pendingHome = null; // 처음 화면으로 옮기며 함께 보여 줄 안내

  // 같은 주소로 다시 가면 hashchange가 일어나지 않으므로 직접 다시 그린다
  function go(hash) {
    if (location.hash === hash) route();
    else location.hash = hash;
  }

  // 검색 결과를 처음 화면에서 안내할 때: 주소와 탭 제목도 처음 화면으로 맞춘다
  function homeWith(opts) {
    pendingHome = opts;
    go('#/');
  }

  /* ---------- 검색 ---------- */
  function searchForm({ message, typed, hint } = {}) {
    const input = h('input', {
      id: 'q', type: 'search', name: 'q', autocomplete: 'off', maxlength: 100,
      placeholder: '예: ibuprofen, melatonin', 'aria-describedby': 'q-hint',
    });
    if (typed) input.value = typed;
    const form = h('form', { class: 'search', role: 'search', onsubmit: (e) => { e.preventDefault(); search(input.value); } },
      h('label', { for: 'q' }, '영어 이름(성분명)으로 검색'),
      h('div', { class: 'search-row' }, input, h('button', { class: 'btn btn--primary', type: 'submit' }, '검색')),
      h('p', { id: 'q-hint', class: 'hint' }, hint || 'PubChem은 영어 이름으로 찾아요. 한글 이름으로는 위 상비약 10종만 찾을 수 있어요.'),
      message ? h('p', { class: 'form-msg', role: 'alert' }, message) : null);
    return { form, input };
  }

  const listedByName = (q) => {
    const lower = q.toLowerCase();
    return D.list.find((d) => d.ko === q || d.query === lower || d.en.toLowerCase() === lower);
  };
  const choiceLinks = (list) => list.map((d, i) => [i ? ', ' : '', h('a', { href: `#/drug/${d.id}` }, d.ko)]);

  function search(raw) {
    const q = (raw || '').trim();
    if (!q) return homeWith({ message: '검색할 약물 이름을 적어 주세요.' });
    const hit = listedByName(q);
    if (hit) return go(`#/drug/${hit.id}`);
    if (/[ㄱ-ㅎㅏ-ㅣ가-힣]/.test(q)) {
      // '아세트아미노펜정'처럼 목록 이름이 하나 들어 있으면 그 약으로, 둘 이상이면 고르게 한다
      const inside = D.list.filter((d) => q.includes(d.ko));
      if (inside.length === 1) return go(`#/drug/${inside[0].id}`);
      if (inside.length > 1) {
        return homeWith({ message: ['목록 약 이름이 여러 개 들어 있어요: ', choiceLinks(inside), '. 찾는 약을 눌러 주세요.'], typed: q });
      }
      // '프로펜'처럼 두 글자 이상이 목록 이름 하나에만 들어맞으면 그 약으로
      const partial = D.list.filter((d) => d.ko.includes(q));
      if (q.length >= 2 && partial.length === 1) return go(`#/drug/${partial[0].id}`);
      if (partial.length) {
        // 한 글자이거나 후보가 여럿이면 바로 넘어가지 않고 고르게 한다
        return homeWith({ message: [`${quoted(q, '이', '가')} 들어간 약: `, choiceLinks(partial), '. 찾는 약을 눌러 주세요.'], typed: q });
      }
      return homeWith({ message: `${quoted(q, '은', '는')} 목록에 없어요. 성분의 영어 이름으로 검색해 주세요(예: ibuprofen).`, typed: q });
    }
    go(`#/search/${encodeURIComponent(q)}`);
  }

  /* ---------- 처음 화면 ---------- */
  function renderHome({ notice, message, typed } = {}) {
    token++; // 그리던 약물 화면이 있으면 늦게 온 응답을 버린다
    document.title = HOME_TITLE;
    const { form, input } = searchForm({ message, typed });
    // 주로 쓰는 길(상비약 목록)을 먼저, 목록 밖 검색은 그다음에 둔다
    fill(app, h('section', { class: 'home' },
      notice ? h('p', { class: 'notice', role: 'status' }, notice) : null,
      h('div', { class: 'hero' },
        h('h1', null, '생활 속 약물, PubChem으로 들여다보기'),
        h('p', { class: 'lead' },
          '집에 흔히 있는 상비약을 고르면 미국 국립보건원의 화학 데이터베이스 PubChem에서 ',
          '구조, 설명, 분자 특성, 안전성 분류를 실시간으로 가져와 보여 줘요.')),
      h('h2', { class: 'section-title' }, '상비약 10종'),
      h('ul', { class: 'drug-grid' }, D.list.map((d) => h('li', null,
        h('a', { class: 'drug-card', href: `#/drug/${d.id}` },
          h('span', { class: 'tag' }, d.use),
          h('span', { class: 'drug-ko' }, d.ko),
          h('span', { class: 'drug-en' }, d.en))))),
      h('h2', { class: 'section-title' }, '목록에 없는 약 찾기'),
      form));
    window.scrollTo(0, 0); // 약물 화면 아래쪽에서 왔어도 처음 화면은 맨 위부터
    if (message) input.focus(); // 안내가 있으면 검색창으로 (화면도 그 위치로 움직인다)
  }

  /* ---------- 약물 화면 ---------- */
  let token = 0; // 화면을 옮기면 늦게 도착한 응답은 버린다

  function renderDrug(query, curatedIn) {
    const my = ++token;
    const alive = () => my === token;
    let curated = curatedIn;
    document.title = `${curated ? curated.ko : query} · 생활 속 약물 정보`;

    const tagSlot = h('div', { class: 'tag-slot' }, curated ? h('p', { class: 'tag' }, curated.use) : null);
    const title = h('h1', null, curated ? curated.ko : query, ' ', h('span', { class: 'en' }, curated ? curated.en : ''));
    const meta = h('p', { class: 'meta', 'aria-live': 'polite' }, 'PubChem에서 찾는 중…');
    const head = h('header', { class: 'drug-head' }, h('a', { class: 'back', href: '#/' }, '← 목록으로'), tagSlot, title, meta);

    const figure = h('figure', { class: 'structure' }, h('div', { class: 'structure-box skeleton' }), h('figcaption', null, '2D 분자 구조 · PubChem'));
    const descBox = h('div', { class: 'desc' }, h('h2', null, '어떤 약인가요?'), h('p', { class: 'loading' }, '설명을 불러오는 중…'));
    const propsBox = h('section', { class: 'panel' }, h('h2', null, '기본 특성'), h('p', { class: 'loading' }, '분자 특성을 불러오는 중…'));
    const ghsBox = h('section', { class: 'panel' }, h('h2', null, '안전성 분류 (GHS)'), h('p', { class: 'loading' }, '안전성 분류를 불러오는 중…'));
    // 기술 정보(API 요청)는 내용을 다 본 뒤 맨 아래에서 한곳에 모아 보여 준다
    const apiList = h('ol', { class: 'api-list' });
    const apiPanel = h('section', { class: 'panel api-panel' },
      h('h2', null, '이 화면에 쓰인 API 요청'),
      h('p', { class: 'panel-note' }, 'PubChem 공식 API(PUG REST, PUG View)를 0.3초 간격으로 호출했어요. 주소를 누르면 응답 원본을 새 창에서 볼 수 있어요.'),
      apiList);
    const call = (label, url, validate) => track(apiList, label, url, validate);
    const hasProps = (json) => {
      // HTTP 200이지만 결과가 비어 있는 경우 (404와 구분해 기록한다)
      if (!((json.PropertyTable && json.PropertyTable.Properties) || []).length) throw new ApiError('empty', '검색 결과 없음');
    };

    fill(app, h('article', { class: 'drug' }, head, h('div', { class: 'overview' }, figure, descBox), propsBox, ghsBox, apiPanel));
    window.scrollTo(0, 0);

    const retry = () => {
      renderDrug(query, curatedIn);
      app.focus({ preventScroll: true }); // 다시 그린 화면의 처음부터 읽도록
    };

    call('이름으로 CID·분자 특성 찾기 (PUG REST)', urls.props(query), hasProps).then((json) => {
      if (!alive()) return;
      const list = json.PropertyTable.Properties;
      const p = list[0];
      const cid = p.CID;
      // 'paracetamol'처럼 다른 이름으로 검색해도 목록의 약과 같은 물질이면 목록 항목(번역 등)으로 보여 준다
      const sameAsListed = !curated ? byCid.get(cid) : null;
      // 목록 약의 이름 그대로 들어온 게 아니라 다른 이름으로 찾았을 때만 "같은 물질" 안내를 붙인다
      const otherName = sameAsListed && listedByName(query) !== sameAsListed;
      if (sameAsListed) {
        curated = sameAsListed;
        fill(tagSlot, h('p', { class: 'tag' }, curated.use));
      }
      if (curated) {
        fill(title, curated.ko, ' ', h('span', { class: 'en' }, p.Title && p.Title !== curated.en ? `${curated.en} (PubChem: ${p.Title})` : curated.en));
      } else {
        fill(title, p.Title || query);
      }
      fill(meta, `PubChem CID ${cid} · `, safeLink(urls.page(cid), 'PubChem에서 보기'),
        otherName ? ` · 검색한 ${quoted(query, '은', '는')} 목록의 ${josa(curated.ko, '과', '와')} 같은 물질이에요` : null,
        list.length > 1 ? ` · 같은 이름의 화합물이 ${list.length}개라 첫 번째를 보여 줘요` : null);
      document.title = `${curated ? curated.ko : p.Title || query} · 생활 속 약물 정보`;

      renderProps(propsBox, p);
      loadStructure(figure, cid, p.Title || query, alive, apiList);
      loadDescription(descBox, cid, curated, alive, call, 1);
      loadGhs(ghsBox, cid, alive, call, 1);
    }).catch((err) => {
      if (!alive()) return;
      meta.textContent = '';
      const drug = app.querySelector('.drug');
      if (err.kind === 'notfound' || err.kind === 'empty' || err.kind === 'badrequest') {
        // 제목에 잘못 입력한 이름을 그대로 두지 않고, 바로 다시 검색할 수 있게 검색창을 보여 준다
        fill(title, '검색 결과 없음');
        document.title = '검색 결과 없음 · 생활 속 약물 정보';
        const msg = err.kind === 'badrequest'
          ? errorText(err, '약물', true)
          : `PubChem에서 ${quoted(query, '을', '를')} 찾지 못했어요. 철자를 확인하거나 다른 이름으로 다시 검색해 보세요.`;
        const { form } = searchForm({ typed: query, hint: '한글 이름은 처음 화면의 상비약 10종만 찾을 수 있어요.' });
        fill(drug, head, errorBox(msg, null), form, apiPanel);
      } else {
        fill(drug, head, errorBox(errorText(err, '약물', true), RETRYABLE.has(err.kind) ? retry : null), apiPanel);
      }
    });
  }

  function loadStructure(figure, cid, name, alive, apiList) {
    // 기록은 화면 순서대로 남도록 먼저 만들고, 실제 요청은 차례가 오면 보낸다
    const entry = logCall(apiList, '2D 구조 그림 (PUG REST)', urls.png(cid));
    waitSlot().then(() => {
      if (!alive()) return;
      const img = h('img', { src: urls.png(cid), alt: `${name}의 2D 분자 구조 그림 (PubChem)`, width: 300, height: 300 });
      img.addEventListener('load', () => entry.ok());
      img.addEventListener('error', () => {
        entry.fail({ kind: 'image' }); // 그림 요청은 실패 이유(상태 코드)를 알 수 없다
        fill(figure.querySelector('.structure-box'), h('p', { class: 'muted' }, '구조 그림을 불러오지 못했어요.'));
      });
      const box = figure.querySelector('.structure-box');
      box.classList.remove('skeleton');
      fill(box, img);
    });
  }

  // 한 칸만 실패하면 그 칸만 다시 불러온다(화면 전체를 다시 그리지 않는다)
  function sectionRetry(box, heading, loadingText, reload) {
    return () => {
      const h2 = h('h2', { tabindex: -1 }, heading);
      fill(box, h2, h('p', { class: 'loading' }, loadingText));
      h2.focus({ preventScroll: true }); // 눌렀던 버튼이 사라져도 읽던 칸에 초점을 남긴다
      reload();
    };
  }

  // 칸을 채운다. 다시 시도로 불러온 경우에는 새로 그린 제목에 초점을 둔다(결과가 와도 읽던 자리를 잃지 않게).
  function fillSection(box, attempt, ...kids) {
    fill(box, ...kids);
    if (attempt > 1) {
      const h2 = box.querySelector('h2');
      if (h2) {
        h2.setAttribute('tabindex', '-1');
        h2.focus({ preventScroll: true });
      }
    }
  }

  function loadDescription(box, cid, curated, alive, call, attempt) {
    const url = urls.desc(cid);
    const heading = '어떤 약인가요?';
    call(attempt > 1 ? '약물 설명 (PUG View) · 다시 시도' : '약물 설명 (PUG View)', url).then((json) => {
      if (!alive()) return;
      const all = parseDescriptions(json);
      const live = pickDescription(all, curated && curated.desc.source);
      const nodes = [h('h2', null, heading)];
      if (!live) {
        nodes.push(h('p', { class: 'muted' },
          '이 앱이 쓰는 설명 출처(LiverTox, MeSH, NCIt, FDA, ChEBI)에는 이 화합물의 설명이 없어요. ',
          safeLink(urls.page(cid), 'PubChem 페이지'), '에서 다른 정보를 확인해 보세요.'));
      } else {
        const tr = curated && curated.desc.source === live.source ? curated.desc : null;
        const same = tr && norm(tr.original) === norm(live.text);
        // 읽는 순서: (원문이 바뀌었으면 경고) → 번역 → 원문 → 출처와 번역 안내 → 국내 허가사항 참고
        if (tr && !same) {
          nodes.push(h('p', { class: 'tr-note tr-warn', role: 'note' },
            `주의: PubChem의 원문이 번역할 때(${D.translatedOn})와 달라졌어요. 번역은 이전 원문 기준이니 아래 최신 원문을 함께 확인하세요.`));
        }
        if (tr) {
          nodes.push(h('p', { class: 'desc-label' }, '번역 (참고용)'));
          nodes.push(h('p', { class: 'desc-ko' }, tr.ko));
        }
        nodes.push(h('p', { class: 'desc-label' }, '원문 (영어)'));
        nodes.push(h('blockquote', { class: 'desc-en', lang: 'en' }, live.text));
        const nlm = /LiverTox|MeSH/.test(live.source) ? ' · Source: National Library of Medicine' : '';
        nodes.push(h('p', { class: 'src' }, '원문 출처: ', safeLink(live.url, live.source), nlm));
        let trNote;
        if (tr) trNote = same ? `번역은 ${D.translatedOn} 원문 기준으로 이 앱에서 옮겼어요.` : `번역한 날: ${D.translatedOn}`;
        else if (curated) trNote = `번역은 ${curated.desc.source}의 설명을 옮긴 것인데, 지금 PubChem에서 그 설명을 찾지 못해 다른 출처의 원문만 보여 줘요.`;
        else trNote = '번역은 상비약 목록의 10종만 제공해요.';
        nodes.push(h('p', { class: 'tr-note' }, trNote));
        // 국내 허가사항 주석은 그 주석이 말하는 원문(번역한 출처)이 보일 때만 붙인다
        if (tr && curated.krNote) {
          nodes.push(h('p', { class: 'kr-note' }, h('strong', null, '국내 허가사항 참고: '), curated.krNote.text, ' (',
            safeLink(curated.krNote.url, curated.krNote.src), ')'));
        }
      }
      fillSection(box, attempt, nodes);
    }).catch((err) => {
      if (!alive()) return;
      const again = sectionRetry(box, heading, '설명을 다시 불러오는 중…', () => loadDescription(box, cid, curated, alive, call, attempt + 1));
      fillSection(box, attempt, h('h2', null, heading),
        err.kind === 'notfound'
          ? h('p', { class: 'muted' }, 'PubChem에 이 화합물의 설명문이 없어요.')
          : errorBox(errorText(err, '설명문'), RETRYABLE.has(err.kind) ? again : null));
    });
  }

  const PROP_ROWS = [
    ['MolecularFormula', '분자식', 'Molecular Formula', ''],
    ['MolecularWeight', '분자량', 'Molecular Weight', ' g/mol'],
    ['IUPACName', 'IUPAC 이름', 'IUPAC Name', ''],
    ['ConnectivitySMILES', 'SMILES', 'Connectivity SMILES', ''],
    ['XLogP', 'XLogP (지용성 예측값)', 'XLogP3', ''],
    ['TPSA', '극성 표면적', 'Topological Polar Surface Area', ' Å²'],
    ['HBondDonorCount', '수소결합 주개 수', 'Hydrogen Bond Donor Count', ''],
    ['HBondAcceptorCount', '수소결합 받개 수', 'Hydrogen Bond Acceptor Count', ''],
    ['RotatableBondCount', '회전 가능한 결합 수', 'Rotatable Bond Count', ''],
  ];

  function renderProps(box, p) {
    const rows = PROP_ROWS.map(([key, ko, en, unit]) => {
      const v = p[key];
      return h('tr', null,
        h('th', { scope: 'row' }, ko, h('span', { class: 'en' }, en)),
        h('td', { class: key === 'ConnectivitySMILES' || key === 'IUPACName' ? 'mono' : null }, v == null || v === '' ? '—' : `${v}${unit}`));
    });
    fill(box,
      h('h2', null, '기본 특성'),
      h('p', { class: 'panel-note' }, 'PubChem이 계산해 제공하는 값을 그대로 보여 줘요(참고용).'),
      h('div', { class: 'table-wrap' }, h('table', { class: 'props' }, h('tbody', null, rows))));
  }

  const SIGNAL_KO = { Danger: '위험', Warning: '경고' };

  function loadGhs(box, cid, alive, call, attempt) {
    const url = urls.ghs(cid);
    const heading = '안전성 분류 (GHS)';
    call(attempt > 1 ? 'GHS 분류 (PUG View) · 다시 시도' : 'GHS 분류 (PUG View)', url).then((json) => {
      if (!alive()) return;
      const groups = parseGhs(json).filter((g) => g.pictograms.length || g.signal || g.hazards.length);
      const head = [
        h('h2', null, heading),
        h('p', { class: 'panel-note' },
          'PubChem에 실린 출처별 분류를 원문 그대로 보여 줘요(참고용). 출처마다 분류가 다를 수 있고, 한국 고시 문구가 아니에요.'),
        h('p', { class: 'panel-note ghs-scope' },
          'GHS 분류는 화학물질(원료)을 다룰 때의 위험 기준이라, 정해진 용량으로 약을 먹을 때의 안전성과는 기준이 달라요. ',
          '복용은 제품 설명서를, 원료 취급은 물질안전보건자료(SDS)를 따르세요.'),
      ];
      if (!groups.length) {
        fillSection(box, attempt, head, h('p', { class: 'muted' }, 'PubChem에 GHS 분류 정보가 없어요.'));
        return;
      }
      const cards = groups.map(ghsCard);
      const shown = cards.slice(0, 3);
      const rest = cards.slice(3);
      fillSection(box, attempt, head,
        h('div', { class: 'ghs-list' }, shown),
        rest.length ? h('details', { class: 'more' }, h('summary', null, `출처 ${rest.length}개 더 보기`), h('div', { class: 'ghs-list' }, rest)) : null);
    }).catch((err) => {
      if (!alive()) return;
      const again = sectionRetry(box, heading, '안전성 분류를 다시 불러오는 중…', () => loadGhs(box, cid, alive, call, attempt + 1));
      fillSection(box, attempt, h('h2', null, heading),
        err.kind === 'notfound'
          ? h('p', { class: 'muted' }, 'PubChem에 GHS 분류 정보가 없어요.')
          : errorBox(errorText(err, '안전성 분류'), RETRYABLE.has(err.kind) ? again : null));
    });
  }

  function ghsCard(g) {
    return h('div', { class: 'ghs-card' },
      h('p', { class: 'ghs-src' }, safeLink(g.url, g.source || '출처 미상'), g.name ? h('span', null, g.name) : null),
      g.pictograms.length
        ? h('div', { class: 'pictos' }, g.pictograms.map((p) => h('figure', { class: 'picto' },
          h('img', { src: `assets/pictograms/${p.code}.svg`, alt: `${p.code} ${p.label}`, width: 56, height: 56 }),
          h('figcaption', null, p.code, h('span', null, p.label)))))
        : null,
      g.signal ? h('p', { class: `signal signal--${g.signal.toLowerCase()}` }, `Signal: ${g.signal}`, SIGNAL_KO[g.signal] ? ` (신호어 '${SIGNAL_KO[g.signal]}')` : '') : null,
      g.hazards.length ? h('ul', { class: 'hazards', lang: 'en' }, g.hazards.map((t) => h('li', null, t))) : null,
      g.pcodes ? h('p', { class: 'pcodes', lang: 'en' }, g.pcodes) : null,
      g.notes.length
        ? h('details', { class: 'ghs-notes' }, h('summary', null, '출처 메모 (원문)'), g.notes.map((t) => h('p', { lang: 'en' }, t)))
        : null);
  }

  /* ---------- 주소(#) 따라 화면 바꾸기 ---------- */
  function renderRoute(hash) {
    let m = /^#\/drug\/([a-z0-9-]+)$/.exec(hash);
    if (m && byId.has(m[1])) { const d = byId.get(m[1]); renderDrug(d.query, d); return; }
    m = /^#\/search\/(.+)$/.exec(hash);
    if (m) {
      let q = '';
      try { q = decodeURIComponent(m[1]).trim(); } catch (e) { q = ''; }
      const listed = q && listedByName(q);
      if (listed) { renderDrug(listed.query, listed); return; } // 예: #/search/aspirin → 목록의 아스피린
      // 주소창에 한글을 직접 넣어도 PubChem으로 보내지 않고 검색창과 같은 길(목록 연결·안내)로 처리한다
      if (/[가-힣ㄱ-ㅎㅏ-ㅣ]/.test(q)) { search(q); return; }
      if (q && q.length <= 100) { renderDrug(q, null); return; }
    }
    const known = hash === '' || hash === '#' || hash === '#/';
    const opts = pendingHome || (known ? {} : { notice: '주소에 맞는 화면이 없어서 처음 화면을 보여 드려요.' });
    pendingHome = null;
    renderHome(opts);
  }

  let firstRoute = true;
  function route() {
    const navigated = !firstRoute;
    firstRoute = false;
    renderRoute(location.hash || '#/');
    // 화면을 옮긴 뒤에는 화면 낭독기가 새 내용부터 읽도록 본문으로 초점을 옮긴다
    if (navigated && !app.contains(document.activeElement)) app.focus({ preventScroll: true });
  }

  window.addEventListener('hashchange', route);
  route();
})();
