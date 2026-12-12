/*
 * 상비약 10종 목록
 *
 * - query: PubChem에 보내는 영어 이름 (PubChem은 한글 이름을 받지 않는다)
 * - cid: 2026-12-12에 이 이름으로 조회했을 때 PubChem이 돌려준 CID.
 *        목록 밖 이름(예: paracetamol)으로 검색해도 CID가 같으면 이 항목(번역 등)으로 보여 준다.
 * - use: 아래 설명문(desc.original)에 적힌 약물 분류나 용도를 짧게 줄인 꼬리표
 *        (예: NSAID → 소염진통제, ANTITUSSIVES → 진해제, H1 antagonist → 항히스타민제, used to treat diarrhea → 설사 치료제)
 * - desc: 화면에 원문과 함께 보여 줄 번역.
 *     source  = PubChem 'Record Description'의 출처 이름 (앱은 이 출처의 설명문을 실시간으로 가져온다)
 *     original = 번역할 때 기준으로 삼은 원문 (2026-12-12에 PUG View로 받음)
 *     ko       = 이 앱을 만들며 옮긴 번역 (참고용)
 * - krNote: 원문 내용이 국내 허가사항(식약처 의약품안전나라)과 다를 때 붙이는 참고 주석
 *   LiverTox와 MeSH는 미국 국립의학도서관(NLM)의 정부 저작물이다.
 *   NLM 웹 정책: 자유롭게 사용 가능, 출처 표기 "Source: National Library of Medicine".
 */
window.DRUGS = {
  translatedOn: '2026-12-12',
  list: [
    {
      id: 'acetaminophen',
      ko: '아세트아미노펜',
      en: 'Acetaminophen',
      query: 'acetaminophen',
      cid: 1983,
      use: '진통·해열제',
      desc: {
        source: 'LiverTox',
        original: 'Acetaminophen is a widely used nonprescription analgesic and antipyretic medication for mild-to-moderate pain and fever. Harmless at low doses, acetaminophen has direct hepatotoxic potential when taken as an overdose and can cause acute liver injury and death from acute liver failure. Even in therapeutic doses, acetaminophen can cause transient serum aminotransferase elevations.',
        ko: '아세트아미노펜은 경증에서 중등도의 통증과 열에 널리 쓰이는 비처방 진통·해열제다. 적은 용량에서는 해가 없지만, 과량 복용하면 직접적인 간독성을 나타낼 수 있으며, 급성 간 손상을 일으키고 급성 간부전으로 사망에 이르게 할 수도 있다. 치료 용량에서도 혈청 아미노기전달효소 수치가 일시적으로 오를 수 있다.',
      },
    },
    {
      id: 'ibuprofen',
      ko: '이부프로펜',
      en: 'Ibuprofen',
      query: 'ibuprofen',
      cid: 3672,
      use: '소염진통제',
      desc: {
        source: 'LiverTox',
        original: 'Ibuprofen is a commonly used nonsteroidal antiinflammatory (NSAID) drug which is available both by prescription and over-the-counter. Ibuprofen is considered to be among the safest NSAIDs and is generally well tolerated but can, nevertheless, rarely cause clinically apparent and serious acute liver injury particularly when given in high therapeutic doses.',
        ko: '이부프로펜은 처방약으로도, 일반의약품으로도 구할 수 있는 흔히 쓰이는 비스테로이드성 소염진통제(NSAID)다. 이부프로펜은 NSAID 가운데 가장 안전한 약에 속한다고 여겨지고 대체로 내약성이 좋지만, 특히 높은 치료 용량으로 쓸 때 드물게 임상적으로 뚜렷하고 심각한 급성 간 손상을 일으킬 수 있다.',
      },
    },
    {
      id: 'aspirin',
      ko: '아스피린',
      en: 'Aspirin',
      query: 'aspirin',
      cid: 2244,
      use: '진통·해열제',
      desc: {
        source: 'LiverTox',
        original: 'Aspirin or acetylsalicylic acid is perhaps the most commonly used analgesic and antipyretic medication worldwide, having been in clinical use for over 100 years. Aspirin can cause several forms of liver injury: in high doses, aspirin can cause moderate to marked serum aminotransferase elevations occasionally with jaundice or signs of liver dysfunction, and in lower doses in susceptible children with a febrile illness aspirin can lead to Reye syndrome.',
        ko: '아스피린(아세틸살리실산)은 100년 넘게 임상에서 쓰여 온, 아마도 세계에서 가장 흔히 쓰이는 진통·해열제다. 아스피린은 여러 형태의 간 손상을 일으킬 수 있다. 고용량에서는 혈청 아미노기전달효소 수치를 중등도에서 현저한 정도까지 올릴 수 있고, 때때로 황달이나 간 기능 이상 징후가 함께 나타난다. 더 낮은 용량에서는 열이 나는 병을 앓는 감수성이 있는 어린이에게 라이 증후군을 일으킬 수 있다.',
      },
    },
    {
      id: 'naproxen',
      ko: '나프록센',
      en: 'Naproxen',
      query: 'naproxen',
      cid: 156391,
      use: '소염진통제',
      desc: {
        source: 'LiverTox',
        original: 'Naproxen is a popular over-the-counter nonsteroidal antiinflammatory drug (NSAID) that is widely used for therapy of mild-to-moderate pain and arthritis. Naproxen has been associated with rare cases of clinically apparent drug induced liver injury.',
        ko: '나프록센은 경증에서 중등도의 통증과 관절염 치료에 널리 쓰이는, 많이 찾는 일반의약품 비스테로이드성 소염진통제(NSAID)다. 나프록센과 관련해 임상적으로 뚜렷한 약물 유발 간 손상 사례가 드물게 있었다.',
      },
    },
    {
      id: 'cetirizine',
      ko: '세티리진',
      en: 'Cetirizine',
      query: 'cetirizine',
      cid: 2678,
      use: '항히스타민제',
      desc: {
        source: 'Medical Subject Headings (MeSH)',
        original: 'A potent second-generation histamine H1 antagonist that is effective in the treatment of allergic rhinitis, chronic urticaria, and pollen-induced asthma. Unlike many traditional antihistamines, it does not cause drowsiness or anticholinergic side effects.',
        ko: '알레르기 비염, 만성 두드러기, 꽃가루로 생기는 천식 치료에 효과가 있는 강력한 2세대 히스타민 H1 길항제다. 기존의 많은 항히스타민제와 달리 졸음이나 항콜린성 부작용을 일으키지 않는다.',
      },
      // 원문과 국내 허가사항이 다른 점 (번역은 원문대로 두고 참고로만 덧붙인다)
      krNote: {
        text: '원문은 졸음을 일으키지 않는다고 하지만, 국내 허가사항에는 이상반응으로 졸음이 적혀 있어요.',
        src: '의약품안전나라 · 경남세티리진정 허가사항',
        url: 'https://nedrug.mfds.go.kr/pbp/CCBBB01/getItemDetail?itemSeq=202201616',
      },
    },
    {
      id: 'loratadine',
      ko: '로라타딘',
      en: 'Loratadine',
      query: 'loratadine',
      cid: 3957,
      use: '항히스타민제',
      desc: {
        source: 'Medical Subject Headings (MeSH)',
        original: 'A second-generation histamine H1 receptor antagonist used in the treatment of allergic rhinitis and urticaria. Unlike most classical antihistamines (HISTAMINE H1 ANTAGONISTS) it lacks central nervous system depressing effects such as drowsiness.',
        ko: '알레르기 비염과 두드러기 치료에 쓰이는 2세대 히스타민 H1 수용체 길항제다. 대부분의 고전적 항히스타민제(히스타민 H1 길항제)와 달리 졸음 같은 중추신경계 억제 작용이 없다.',
      },
      krNote: {
        text: '원문은 졸음 같은 중추신경계 억제 작용이 없다고 하지만, 국내 허가사항에는 이상반응으로 진정작용과 졸음이 적혀 있어요.',
        src: '의약품안전나라 · 구주로라타딘정10밀리그람 허가사항',
        url: 'https://nedrug.mfds.go.kr/pbp/CCBBB01/getItemDetail?itemSeq=200102905',
      },
    },
    {
      id: 'dextromethorphan',
      ko: '덱스트로메토르판',
      en: 'Dextromethorphan',
      query: 'dextromethorphan',
      cid: 5360696,
      use: '진해제',
      desc: {
        source: 'Medical Subject Headings (MeSH)',
        original: 'Methyl analog of DEXTRORPHAN that shows high affinity binding to several regions of the brain, including the medullary cough center. This compound is an NMDA receptor antagonist (RECEPTORS, N-METHYL-D-ASPARTATE) and acts as a non-competitive channel blocker. It is one of the widely used ANTITUSSIVES, and is also used to study the involvement of glutamate receptors in neurotoxicity.',
        ko: '덱스트로르판의 메틸 유사체로, 숨뇌(연수)의 기침 중추를 포함한 뇌의 여러 부위에 높은 친화력으로 결합한다. 이 화합물은 NMDA 수용체(N-메틸-D-아스파트산 수용체) 길항제이며 비경쟁적 통로 차단제로 작용한다. 널리 쓰이는 진해제(기침약) 가운데 하나이며, 신경독성에 글루탐산 수용체가 관여하는지 연구하는 데에도 쓰인다.',
      },
    },
    {
      id: 'chlorpheniramine',
      ko: '클로르페니라민',
      en: 'Chlorpheniramine',
      query: 'chlorpheniramine',
      cid: 2725,
      use: '항히스타민제',
      desc: {
        source: 'Medical Subject Headings (MeSH)',
        original: 'A histamine H1 antagonist used in allergic reactions, hay fever, rhinitis, urticaria, and asthma. It has also been used in veterinary applications. One of the most widely used of the classical antihistaminics, it generally causes less drowsiness and sedation than PROMETHAZINE.',
        ko: '알레르기 반응, 건초열, 비염, 두드러기, 천식에 쓰이는 히스타민 H1 길항제다. 수의학 용도로도 쓰여 왔다. 고전적 항히스타민제 가운데 가장 널리 쓰이는 약 중 하나로, 대체로 프로메타진보다 졸음과 진정 작용이 적다.',
      },
    },
    {
      id: 'loperamide',
      ko: '로페라미드',
      en: 'Loperamide',
      query: 'loperamide',
      cid: 3955,
      use: '설사 치료제',
      desc: {
        source: 'LiverTox',
        original: 'Loperamide is synthetic opioid that primarily affects opiate receptors in the intestine and is used to treat diarrhea. Loperamide has not been linked to serum enzyme elevations during therapy or to clinically apparent liver injury.',
        ko: '로페라미드는 주로 장의 아편제 수용체에 작용하는 합성 아편유사제(오피오이드)로, 설사 치료에 쓰인다. 로페라미드는 치료 중 혈청 효소 수치 상승이나 임상적으로 뚜렷한 간 손상과의 관련성이 보고된 적이 없다.',
      },
    },
    {
      id: 'caffeine',
      ko: '카페인',
      en: 'Caffeine',
      query: 'caffeine',
      cid: 2519,
      use: '중추신경 흥분제',
      desc: {
        source: 'LiverTox',
        original: 'Caffeine is xanthine alkaloid that occurs naturally in seeds, leaves and fruit of several plants and trees that acts as a natural pesticide. Caffeine is a major component of coffee, tea and chocolate and in humans acts as a central nervous system (CNS) stimulant. Consumption of caffeine, even in high doses, has not been associated with elevations in serum enzyme elevations or instances of clinically apparent liver injury.',
        ko: '카페인은 여러 식물과 나무의 씨앗, 잎, 열매에 자연적으로 들어 있는 잔틴 알칼로이드로, 천연 살충 성분 역할을 한다. 카페인은 커피, 차, 초콜릿의 주요 성분이며, 사람에게는 중추신경계(CNS) 흥분제로 작용한다. 카페인은 많은 양을 섭취해도 혈청 효소 수치 상승이나 임상적으로 뚜렷한 간 손상 사례와의 관련성이 보고된 적이 없다.',
      },
    },
  ],
};
