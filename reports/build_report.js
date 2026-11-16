// 개인 보고서 Word 파일 생성 (docx-js). 실행: node reports/build_report.js
const fs = require("fs");
const path = require("path");
const {
  Document, Packer, Paragraph, TextRun, Table, TableRow, TableCell, WidthType,
  AlignmentType, HeadingLevel, BorderStyle, ShadingType, LevelFormat, ImageRun,
} = require("docx");

const FONT = "Malgun Gothic";
const INK = "1F1F1F";
const MUTED = "5A5A5A";
const ACCENT = "1C5CAB";
const RULE = "BFBFBF";
const PAGE_W = 11906, MARGIN = 1300;          // A4, 여백 약 2.3cm
const TEXT_W = PAGE_W - 2 * MARGIN;           // 9306

const p = (text, opts = {}) => new Paragraph({
  spacing: { after: 120, line: 360 },
  ...opts,
  children: (Array.isArray(text) ? text : [text]).map(t =>
    typeof t === "string" ? new TextRun(t) : t),
});
const b = t => new TextRun({ text: t, bold: true });
const h1 = t => new Paragraph({ heading: HeadingLevel.HEADING_1, children: [new TextRun(t)] });
const h2 = t => new Paragraph({ heading: HeadingLevel.HEADING_2, children: [new TextRun(t)] });
const num = (ref, children) => new Paragraph({
  numbering: { reference: ref, level: 0 }, spacing: { after: 80, line: 340 },
  children: children.map(t => typeof t === "string" ? new TextRun(t) : t),
});
const note = t => new Paragraph({
  spacing: { before: 60, after: 200 },
  children: [new TextRun({ text: t, size: 18, color: MUTED })],
});

const cellBorder = { style: BorderStyle.SINGLE, size: 4, color: RULE };
const borders = { top: cellBorder, bottom: cellBorder, left: cellBorder, right: cellBorder };

function table(widths, header, rows, align = []) {
  const mk = (txt, i, head) => new TableCell({
    width: { size: widths[i], type: WidthType.DXA },
    borders,
    shading: head ? { type: ShadingType.CLEAR, color: "auto", fill: "EEF3FA" } : undefined,
    margins: { top: 80, bottom: 80, left: 120, right: 120 },
    children: [new Paragraph({
      alignment: head ? AlignmentType.CENTER : (align[i] || AlignmentType.LEFT),
      children: [new TextRun({ text: txt, bold: head, size: 19 })],
    })],
  });
  return new Table({
    width: { size: widths.reduce((a, c) => a + c, 0), type: WidthType.DXA },
    columnWidths: widths,
    rows: [
      new TableRow({ tableHeader: true, children: header.map((t, i) => mk(t, i, true)) }),
      ...rows.map(r => new TableRow({ children: r.map((t, i) => mk(t, i, false)) })),
    ],
  });
}

// 탐구 질문 상자 (왼쪽 굵은 선 + 연한 바탕의 1칸 표)
const questionBox = new Table({
  width: { size: TEXT_W, type: WidthType.DXA },
  columnWidths: [TEXT_W],
  rows: [new TableRow({ children: [new TableCell({
    width: { size: TEXT_W, type: WidthType.DXA },
    shading: { type: ShadingType.CLEAR, color: "auto", fill: "F3F6FB" },
    borders: {
      left: { style: BorderStyle.SINGLE, size: 24, color: ACCENT },
      top: { style: BorderStyle.NONE, size: 0, color: "FFFFFF" },
      bottom: { style: BorderStyle.NONE, size: 0, color: "FFFFFF" },
      right: { style: BorderStyle.NONE, size: 0, color: "FFFFFF" },
    },
    margins: { top: 160, bottom: 160, left: 240, right: 240 },
    children: [
      new Paragraph({ spacing: { after: 80 },
        children: [new TextRun({ text: "탐구 질문", bold: true, size: 19, color: ACCENT })] }),
      new Paragraph({ spacing: { line: 360 }, children: [new TextRun({
        text: "서울 행정동별 0~8세 아동 수를 1년 앞까지 예측하고, 이를 자치구 단위로 합쳐 " +
              "2027년 아동지원 예산을 오차 범위와 함께 추정할 수 있을까?",
        bold: true, size: 24 })] }),
    ],
  })] })],
});

// 그림 (Flourish로 그린 차트 이미지)
function figure(file, widthPx, caption, source) {
  const buf = fs.readFileSync(path.join(__dirname, "figures", file));
  const w = buf.readUInt32BE(16), h = buf.readUInt32BE(20);      // PNG 크기
  return [
    new Paragraph({ alignment: AlignmentType.CENTER, spacing: { before: 200, after: 80 }, keepNext: true,
      children: [new ImageRun({ type: "png", data: buf,
        transformation: { width: widthPx, height: Math.round(widthPx * h / w) },
        altText: { title: caption, description: caption, name: file } })] }),
    new Paragraph({ alignment: AlignmentType.CENTER, spacing: { after: 40 }, keepNext: true,
      children: [new TextRun({ text: caption, bold: true, size: 19 })] }),
    new Paragraph({ alignment: AlignmentType.CENTER, spacing: { after: 200 },
      children: [new TextRun({ text: source, size: 17, color: MUTED })] }),
  ];
}

// 식: [["본문"], ["위첨자", "sup"], ["아래첨자", "sub"], ...]  가운데 정렬
const eq = (...parts) => new Paragraph({
  alignment: AlignmentType.CENTER, spacing: { before: 120, after: 160 },
  children: parts.map(([t, k]) => new TextRun({ text: t, superScript: k === "sup" || k === true,
    subScript: k === "sub", size: 22, font: "Cambria Math" })),
});
const h3 = t => new Paragraph({ heading: HeadingLevel.HEADING_3, children: [new TextRun(t)] });

const R = AlignmentType.RIGHT;
const C = AlignmentType.CENTER;

const children = [
  // 표지 부분
  new Paragraph({ alignment: AlignmentType.LEFT, spacing: { after: 80 },
    children: [new TextRun({ text: "개인 보고서", size: 20, color: MUTED })] }),
  new Paragraph({ heading: HeadingLevel.TITLE,
    children: [new TextRun("서울 행정동별 아동 수 예측을 통한 2027년 아동지원 예산 추정")] }),
  new Paragraph({
    spacing: { after: 360 },
    border: { bottom: { style: BorderStyle.SINGLE, size: 6, color: RULE, space: 8 } },
    children: [new TextRun({ text: "자료: 행정안전부 주민등록 인구통계 (2015년 1월 ~ 2026년 10월)   ·   2026년 11월",
      size: 19, color: MUTED })],
  }),

  // 1장
  h1("1. 탐구할 질문과 질문을 선택한 이유"),
  h2("1.1 탐구 질문"),
  questionBox,
  p("이 질문에 답하기 위해 다음 세 가지 세부 질문을 차례로 탐구한다.", { spacing: { before: 240, after: 120 } }),
  num("q", [b("인구 변화의 규칙: "), "서울 행정동의 인구 변화에는 식으로 나타낼 수 있는 간단한 규칙(추세, 규모 법칙, 프랙털, 카오스, 인구 이동)이 있는가?"]),
  num("q", [b("아동 수 예측: "), "행정동별 0~8세 아동 수를 1년 앞까지 얼마나 정확하게 예측할 수 있는가?"]),
  num("q", [b("예산 추정: "), "예측한 아동 수를 자치구 단위로 합치면 2027년 부모급여·아동수당 예산은 얼마이며, 오차는 어느 정도인가?"]),

  h2("1.2 질문을 선택한 이유"),

  p([b("① 정책은 ‘대상이 몇 명인가’에서 출발한다.  "),
    "나는 국가에 필요한 정책을 제시하는 역할을 맡고 있다. 부모급여나 아동수당처럼 한 사람에게 주는 금액이 정해진 제도는 " +
    "대상 아동 수가 곧 예산이 된다. 그래서 아동 수를 미리, 그리고 근거 있게 예측하는 일이 정책 설계의 첫 단계라고 생각했다."]),

  p([b("② 서울의 아동 수는 빠르게, 그리고 방향을 바꾸며 변하고 있다.  "),
    "주민등록 인구로 보면 서울의 0세 아동은 2015년 1월 77,126명에서 2024년 3월 36,904명으로 절반 넘게(−52%) 줄었다. " +
    "그런데 그 뒤로는 다시 늘어 2026년 10월 49,818명이 되었다(최저점 대비 +35%). " +
    "감소하던 추세를 그대로 연장해 예산을 짜면, 다시 늘어나는 지금은 예산이 모자랄 수 있다."]),
  table([2200, 2000, 2906, 2200],
    ["구분", "2015년 1월", "최저 시점", "2026년 10월"],
    [
      ["서울 0세 아동", "77,126명", "36,904명 (2024년 3월)", "49,818명"],
      ["서울 0~8세 아동", "718,712명", "–", "393,921명 (−45%)"],
    ], [AlignmentType.LEFT, R, R, R]),
  note("자료: 행정안전부 주민등록 인구통계, 서울 행정동 1세 단위 연령별 인구를 합산"),
  ...figure("그림1_구별_0세_월별추이_2015-2026.png", 480,
    "그림 1. 서울 자치구별 0세 아동 수 월별 추이 (2015년 1월 ~ 2026년 10월, 단위: 명)",
    "자료: 행정안전부 주민등록 인구통계. Flourish로 작성"),
  p("그림 1을 보면 25개 자치구가 모두 ‘줄다가 다시 느는’ 같은 모양을 보인다. " +
    "2015년 1월부터 가장 낮았던 달까지 0세 아동은 구마다 39~70% 줄었고(강북구 −70%로 가장 큼), " +
    "가장 낮았던 달은 25개 구 가운데 22개 구가 2024년이었다. 그 뒤로는 모든 구에서 20% 넘게 다시 늘었지만, " +
    "늘어난 폭은 양천구 21%부터 동대문구 78%까지 크게 다르다. " +
    "즉 출생 반등은 서울 전체의 흐름이지만 그 크기는 지역마다 달라서, 구·동 단위로 따로 예측해야 한다."),

  p([b("③ 같은 서울 안에서도 동마다 전혀 다르게 움직인다.  "),
    "2026년 10월 기준 행정동별 0~8세 아동은 중구 명동 46명부터 강동구 상일동·강일동 6,569명까지 차이가 크다(중앙값 769명). " +
    "최근 3년(2023년 10월~2026년 10월) 동안 422개 단위 가운데 아동이 늘어난 곳은 38곳뿐이고, 58%는 15% 넘게 줄었다. " +
    "반면 강동구 둔촌제1동은 1명에서 3,135명으로 늘었고, 동작구 노량진제2동은 66% 줄었다. " +
    "재건축 이주와 대단지 입주로 보이는 변화이다. 서울 평균만 보면 이런 차이가 가려지므로, 동 단위로 예측해야 한다고 판단했다."]),
  ...figure("그림2_구별_0-8세_월별추이_2015-2026.png", 480,
    "그림 2. 서울 자치구별 0~8세 아동 수 월별 추이 (2015년 1월 ~ 2026년 10월, 단위: 명)",
    "자료: 행정안전부 주민등록 인구통계. Flourish로 작성"),
  p("그림 2를 보면 0세가 2024년부터 다시 늘어난 것과 달리, 0~8세 전체는 대부분의 구에서 계속 줄었고 2026년 10월에는 25개 구 모두 2015년보다 적다. " +
    "8년 전에 더 많이 태어난 아이들이 9세가 되어 빠져나가는 수가 새로 태어나는 수보다 아직 많기 때문이다. " +
    "2015년 1월부터 2026년 10월까지 감소 폭은 강동구 −22%부터 관악구·강북구 −63%까지 세 배 가까이 차이 난다. " +
    "또 강동구(2020년 3월), 송파구(2019년 3월), 강남구(2024년 2월), 서초구(2026년 10월), 서대문구(2016년 1월)에서는 " +
    "석 달 만에 1,000명 넘게 늘어나는 계단 모양이 보인다. 이 시기는 같은 구의 상일·강일동, 가락1동, 개포1동, 방배2동, " +
    "남가좌제1동에서 인구가 급증한 시기와 겹친다. 이런 계단은 구 평균 추세로는 예측할 수 없어서, 동 단위로 따로 다뤄야 한다."),

  p([b("④ ‘작년과 같다’고 놓는 예산 편성은 위험하다.  "),
    "아동 수가 줄어드는 시기에는 예산이 남고, 늘어나는 시기에는 모자란다. " +
    "근거 있는 예측값과 함께 ‘얼마나 틀릴 수 있는지’(오차 범위)를 알아야 예비비를 얼마나 잡을지 정할 수 있다. " +
    "그래서 예측값 하나가 아니라 오차 범위까지 함께 제시하는 것을 목표로 삼았다."]),

  p([b("⑤ 누구나 확인할 수 있는 공개 자료로 탐구할 수 있다.  "),
    "행정안전부 주민등록 인구통계는 행정동별·나이별 인구를 매달 공개한다. " +
    "따라서 같은 자료와 같은 방법을 쓰면 다른 사람도 결과를 다시 계산해 검증할 수 있고, 매달 새 자료로 예측을 갱신할 수도 있다."]),

  h2("1.3 탐구 범위"),
  table([2200, 7106],
    ["항목", "내용"],
    [
      ["지역", "서울특별시 25개 자치구, 427개 행정동 (분동·통합 등 경계 변경을 보정해 422개 단위로 분석)"],
      ["대상", "만 0~8세 아동 (2026년 아동수당 대상인 만 9세 미만과 같은 범위). 그중 0세는 출생 흐름을 보는 지표로 따로 다룸"],
      ["기간", "자료 2015년 1월 ~ 2026년 10월 (월별), 예측 대상 2027년"],
      ["정책", "부모급여(만 0~1세), 아동수당(만 9세 미만)"],
      ["자료", "행정안전부 주민등록 인구통계 › 연령별 인구현황 (jumin.mois.go.kr)"],
    ]),

  // 2장
  new Paragraph({ heading: HeadingLevel.HEADING_1, pageBreakBefore: true,
    children: [new TextRun("2. 결과 그래프, 계산 결과와 결과 분석")] }),
  h2("2.1 서울 행정동 인구 변화에는 어떤 규칙이 있는가"),
  p("세부 질문 (1)에 답하기 위해, 경계 변경을 보정한 서울 422개 행정동 단위의 월별 인구(2015년 1월 ~ 2026년 10월, 142개월)로 " +
    "인구 변화를 설명할 수 있는 간단한 규칙 7가지를 하나씩 검정했다. 모든 수치에는 95% 신뢰구간이나 예측 오차를 함께 적었다. " +
    "월간 변화율은 한 달 사이 인구의 로그 차이 g = ln P(t+1) − ln P(t)로 계산했다."),
  p([b("규칙을 고른 이유.  "),
    "처음에는 카오스·나비효과·프랙털·인구이동모형처럼 ‘간단한 규칙’으로 인구 변화를 설명할 수 있는지 궁금했다. " +
    "여기에 인구·도시 연구에서 기본으로 쓰는 법칙(추세, 지브라 법칙, 규모 법칙)을 비교 기준으로 더했다. " +
    "일곱 규칙은 모두 ‘동 인구를 1년 앞까지 예측할 수 있는가, 틀린다면 얼마나 틀리는가’라는 질문의 한 부분에 답한다(표 1)."]),
  table([1900, 3700, 3706],
    ["규칙", "무엇을 확인하나", "예측·정책에 주는 의미"],
    [
      ["① 서울 전체 추세", "서울 인구가 줄고 있는지, 그 속도가 변하는지", "모든 비교의 기준선이자 예측의 출발점"],
      ["② 지브라 법칙", "큰 동이 더 크게 자라는지 (도시 성장 연구의 대표 법칙)", "동의 크기만으로 성장을 예측할 수 있는지 판단"],
      ["③ 변동 크기 규모 법칙", "작은 동일수록 더 크게 흔들리는지 (생태학의 테일러 법칙과 같은 생각)", "예측 오차 범위를 동 크기에 맞게 정하는 근거"],
      ["④ 순위-규모(지프) 법칙", "동 인구 분포에 프랙털 도시의 자기닮음 구조가 있는지", "동 인구 분포를 한 식으로 요약할 수 있는지 판단"],
      ["⑤ 급변 크기 멱법칙", "급변 크기가 척도에 상관없이 같은 모양인지 (프랙털의 성질, 지진·산불과 같은 분포)", "큰 급변을 평균 추세로 예측할 수 있는지 판단"],
      ["⑥ 카오스", "작은 차이가 크게 불어나는 나비효과가 있는지", "1년 앞 예측이 의미가 있는지 확인 (카오스라면 장기 예측 불가)"],
      ["⑦ 인구 이동 파급", "한 동의 급변이 주변 동으로 번지는지 (인구이동모형을 대신한 검정)", "정책 대상 지역을 주변 동까지 넓혀야 하는지 판단"],
    ]),
  note("표 1. 검정한 규칙과 고른 이유"),
  table([1900, 2300, 1700, 3406],
    ["규칙", "검정 방법", "결과", "핵심 수치 (95% 구간)"],
    [
      ["① 서울 전체 추세", "2차 추세식 적합", "성립", "연 −0.96%(2015) → −0.60%(2026)"],
      ["② 지브라 법칙", "인구 규모와 성장률 회귀", "대체로 성립", "규모가 성장률 차이의 0.9%만 설명"],
      ["③ 변동 크기 규모 법칙", "규모 10구간별 변동 크기 회귀", "성립", "β = 0.38 (0.33~0.43), R² 0.96"],
      ["④ 순위-규모(지프) 법칙", "순위와 인구의 로그 회귀", "성립 안 함", "q = 0.42, R² 0.64 (지프라면 q≈1)"],
      ["⑤ 급변 크기 멱법칙", "꼬리 분포 최대우도 적합", "두꺼운 꼬리 성립", "증가 α = 2.08, 감소 α = 2.74"],
      ["⑥ 카오스", "심플렉스·S-map 예측", "증거 없음", "비선형 예측 0.14 < 선형 0.23"],
      ["⑦ 인구 이동 파급", "급변 동과 같은 구 다른 동 비교", "이주 시 성립", "이주 1명당 같은 구 +0.72명"],
    ], [AlignmentType.LEFT, AlignmentType.LEFT, C, AlignmentType.LEFT]),
  note("표 2. 인구 변화 규칙 검정 결과 요약 (계산: scripts/model_population_rules.py)"),

  h3("① 서울 전체 추세: 감소는 계속되지만 느려지고 있다"),
  eq(["ln P"], ["서울", "sub"], ["(t) = 16.1307 − 0.009569 t + 0.000153 t"], ["2", true], ["    (t: 2015년 1월부터 지난 햇수)"]),
  p("서울 전체 인구의 연간 변화율은 2015년 1월 −0.96%(95% 구간 −1.13 ~ −0.81%)에서 2026년 10월 −0.60%(−0.74 ~ −0.43%)로 줄었다. " +
    "식과 실제의 차이(RMSE)는 0.27%이다. 다만 2022년 12월까지의 자료로 맞춘 식은 2026년 10월 인구를 2.2% 낮게 예측해서, " +
    "이 식은 지난 흐름을 설명하는 데만 쓰고 먼 미래 예측에는 쓰지 않았다."),

  h3("② 지브라 법칙: 동의 크기만으로는 커질지 줄지 알 수 없다"),
  p("12개월 성장률을 동 인구의 로그값에 회귀하면 기울기는 −0.022(−0.028 ~ −0.015)로 0은 아니지만, " +
    "결정계수 R²가 0.009로 성장률 차이의 1%도 설명하지 못한다. 즉 큰 동과 작은 동의 성장률은 거의 같고, " +
    "성장률을 정하는 것은 재건축·입주 같은 개별 사건이다."),

  h3("③ 변동 크기의 규모 법칙: 작은 동일수록 크게 흔들린다"),
  eq(["σ(P) = 0.20% × (P / 20,000)"], ["−0.38", true], ["      β = 0.38 (0.33 ~ 0.43),  R² = 0.96"]),
  p("동을 인구 규모에 따라 10개 구간으로 나누어 월간 변동의 크기(σ)를 구하면, 규모가 커질수록 변동이 일정한 비율로 작아진다(그림 3). " +
    "사람들이 각자 따로 이사한다면 β = 0.5, 동 전체가 한꺼번에 움직인다면 β = 0이어야 한다. " +
    "β = 0.38은 그 사이로, 가구나 아파트 단지 단위로 함께 움직이는 이동이 섞여 있다는 뜻이다. " +
    "이 식에 따르면 인구 6천 명 동은 4만 명 동보다 한 달 변동이 약 2배 크다. " +
    "그래서 작은 동의 비율 지표는 크게 흔들리며, 아동 수 예측에서 작은 동을 구 평균 쪽으로 당겨 주는 근거가 된다."),
  ...figure("그림3_변동크기_규모법칙.png", 430,
    "그림 3. 행정동 인구 규모와 월간 변동 크기 (인구 규모 10분위 구간, 두 축 모두 로그 눈금)",
    "자료: 행정안전부 주민등록 인구통계, 서울 422개 행정동 보정 단위 × 141개월. Flourish로 작성"),

  h3("④ 순위-규모(지프) 법칙: 프랙털 도시의 규칙은 나타나지 않는다"),
  eq(["P(r) = C × r"], ["−q", true], ["      q = 0.39 (2015) → 0.42 (2026),  R² = 0.55 ~ 0.64"]),
  p("도시 크기 분포에서 자주 나타나는 지프 법칙(q ≈ 1, 직선에 가까움)과 달리, 행정동 인구는 이 식에 잘 맞지 않는다. " +
    "행정동은 행정 편의를 위해 비슷한 크기로 나눈 단위이기 때문이다. " +
    "다만 q와 변동계수(0.40 → 0.45)가 커지고 있어 동 사이의 인구 격차는 조금씩 벌어지고 있다."),

  h3("⑤ 급변 크기의 멱법칙: ‘보통 크기의 급변’은 없다"),
  eq(["Pr(|ΔP| ≥ x) ∝ x"], ["−(α−1)", true], ["      증가 α = 2.08 (2.05~2.10),  감소 α = 2.74 (2.66~2.82)"]),
  p("한 달 인구 증감의 크기는 증가 48명, 감소 153명 이상 구간에서 멱법칙(척도 불변 분포)에 잘 맞는다(그림 4). " +
    "지수분포보다 훨씬 잘 맞았지만(증가 z = 17.3, 감소 z = 5.7), 로그정규분포와는 통계적으로 구별되지 않았다(p = 0.10). " +
    "그래서 ‘프랙털이다’라고 단정하지 않고 ‘꼬리가 두껍다’라고 결론지었다. " +
    "증가 쪽 α가 더 작은 것은 입주는 한꺼번에, 이주는 여러 달에 나눠 일어나기 때문으로 보인다. " +
    "α ≈ 2는 아주 큰 급변이 드물지만 반드시 생긴다는 뜻이어서, 큰 급변은 평균적인 추세로 예측할 수 없고 따로 다뤄야 한다."),
  ...figure("그림4_한달인구증감크기_분포.png", 470,
    "그림 4. 한 달 인구 증감 크기의 분포 (그 크기 이상일 확률, 두 축 모두 로그 눈금, 점선 = 멱법칙 적합)",
    "자료: 행정안전부 주민등록 인구통계, 서울 422개 보정 단위 × 141개월. Python(matplotlib)으로 작성"),

  h3("⑥ 카오스(나비효과) 검정: 증거가 없다"),
  p("카오스라면 과거 상태가 비슷했던 시점끼리 다음 달도 비슷하게 움직여야 하고, 비선형 예측이 선형 예측보다 정확해야 한다. " +
    "이를 확인하는 방법으로 심플렉스 예측(Sugihara & May, 1990)과 S-map(Sugihara, 1994)을 422개 단위 각각에 적용했다."),
  table([4653, 4653],
    ["방법", "예측과 실제의 상관 ρ (422개 단위 중앙값)"],
    [
      ["심플렉스, 차원 E = 1 ~ 6", "0.08 ~ 0.11 (가장 높은 E = 2)"],
      ["순서를 섞은 대조군", "0.01"],
      ["S-map θ = 0 (선형)", "0.23"],
      ["S-map θ = 2", "0.18"],
      ["S-map θ = 4 (더 비선형)", "0.14"],
    ], [AlignmentType.LEFT, C]),
  note("표 3. 카오스 검정 결과"),
  p("비선형 정도(θ)를 높일수록 예측이 오히려 나빠졌고, 비선형이 0.05 이상 나은 단위는 15%, 선형이 나은 단위는 55%였다. " +
    "따라서 작은 차이가 크게 증폭되는 나비효과의 증거는 없고, 동 인구는 ‘선형적인 지속성 + 잡음 + 외부 사건(재건축·입주)’으로 움직인다고 볼 수 있다. " +
    "다만 단위마다 141개월은 카오스를 판정하기에 짧으므로, ‘카오스가 아니다’가 아니라 ‘이 자료로는 카오스의 증거가 없다’로 결론지었다."),

  h3("⑦ 인구 이동 파급: 재건축 이주민은 대부분 같은 구에 머문다"),
  eq(["ΔP"], ["같은 구 나머지 동", "sub"], [" = k × ΔP"], ["급변 동", "sub"], [" + 오차"]),
  p("출발지·도착지 이동 자료가 없어 중력모형 같은 인구이동모형은 맞출 수 없었다. 대신 급변이 일어난 기간에 같은 구의 다른 동들이 " +
    "평소 추세보다 얼마나 더 늘거나 줄었는지를 비교했다. " +
    "급감소(이주) 37건에서는 k = −0.72(−1.00 ~ −0.26, R² 0.40)로, 떠난 1명당 약 0.72명이 같은 구 다른 동에 나타났다. " +
    "반면 급증가(입주) 131건에서는 k = −0.07(−0.48 ~ 0.39)로 같은 구에서 왔다는 증거가 없었다. " +
    "재건축 이주 시기에는 주변 동의 주거·교육·돌봄 수요도 함께 늘어난다는 정책적 의미가 있다."),

  h3("2.1의 결과 분석"),
  p("검정한 7가지 규칙을 합치면, 평소의 동 인구는 ‘느린 추세 + 이번 달 변화의 절반이 다음 달로 이어지는 지속성(φ = 0.53) + 규모에 따라 정해지는 잡음’으로 설명된다. " +
    "이 식으로 2023년 이후를 예측하면 12개월 뒤 오차 중앙값이 0.86%로, ‘변화 없음’ 예측(1.37%)보다 37% 작았다. " +
    "반면 큰 변화는 카오스가 아니라 두꺼운 꼬리를 가진 사건(재건축·입주)이어서 평균 추세로는 맞힐 수 없다. " +
    "이 결과에 따라 다음 절의 아동 수 예측에서는 ① 작은 동을 구 평균 쪽으로 당기고(③의 근거), " +
    "② 최근 급변이 있었던 동은 일회성 사건으로 따로 처리했다(⑤의 근거)."),
];

const doc = new Document({
  creator: "개인 보고서",
  title: "서울 행정동별 아동 수 예측을 통한 2027년 아동지원 예산 추정",
  styles: {
    default: { document: { run: { font: FONT, size: 21, color: INK } } },
    paragraphStyles: [
      { id: "Title", name: "Title", basedOn: "Normal", next: "Normal",
        run: { font: FONT, size: 36, bold: true, color: INK },
        paragraph: { spacing: { before: 0, after: 120 }, keepNext: true } },
      { id: "Heading1", name: "Heading 1", basedOn: "Normal", next: "Normal", quickFormat: true,
        run: { font: FONT, size: 30, bold: true, color: INK },
        paragraph: { spacing: { before: 360, after: 200 }, keepNext: true, outlineLevel: 0 } },
      { id: "Heading3", name: "Heading 3", basedOn: "Normal", next: "Normal", quickFormat: true,
        run: { font: FONT, size: 22, bold: true, color: INK },
        paragraph: { spacing: { before: 240, after: 100 }, keepNext: true, outlineLevel: 2 } },
      { id: "Heading2", name: "Heading 2", basedOn: "Normal", next: "Normal", quickFormat: true,
        run: { font: FONT, size: 24, bold: true, color: ACCENT },
        paragraph: { spacing: { before: 320, after: 140 }, keepNext: true, outlineLevel: 1 } },
    ],
  },
  numbering: { config: [{
    reference: "q",
    levels: [{ level: 0, format: LevelFormat.DECIMAL, text: "(%1)", alignment: AlignmentType.LEFT,
      style: { paragraph: { indent: { left: 560, hanging: 420 } } } }],
  }] },
  sections: [{
    properties: { page: { size: { width: PAGE_W, height: 16838 },
      margin: { top: 1300, bottom: 1300, left: MARGIN, right: MARGIN } } },
    children,
  }],
});

const out = path.join(__dirname, "개인보고서_서울아동지원예산예측.docx");
Packer.toBuffer(doc).then(buf => { fs.writeFileSync(out, buf); console.log(out); });
