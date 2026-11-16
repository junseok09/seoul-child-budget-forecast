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
// 참고문헌 항목: 둘째 줄부터 들여쓰기
const ref = t => new Paragraph({ spacing: { after: 100, line: 320 }, indent: { left: 560, hanging: 560 },
  children: [new TextRun({ text: t, size: 20 })] });

// 아직 그리지 않은 그림 자리 (점선 상자 + 캡션)
function figureSlot(caption, howto) {
  const dash = { style: BorderStyle.DASHED, size: 6, color: "9AA4B2" };
  return [
    new Table({
      width: { size: TEXT_W, type: WidthType.DXA }, columnWidths: [TEXT_W],
      rows: [new TableRow({ children: [new TableCell({
        width: { size: TEXT_W, type: WidthType.DXA },
        borders: { top: dash, bottom: dash, left: dash, right: dash },
        margins: { top: 600, bottom: 600, left: 240, right: 240 },
        children: [new Paragraph({ alignment: AlignmentType.CENTER, children: [
          new TextRun({ text: "[그림 자리] " + howto, size: 19, color: MUTED })] })],
      })] })],
    }),
    new Paragraph({ alignment: AlignmentType.CENTER, spacing: { before: 80, after: 200 },
      children: [new TextRun({ text: caption, bold: true, size: 19 })] }),
  ];
}

const R = AlignmentType.RIGHT;
const C = AlignmentType.CENTER;

const children = [
  // 표지 부분
  new Paragraph({ alignment: AlignmentType.LEFT, spacing: { after: 80 },
    children: [new TextRun({ text: "개인 보고서", size: 20, color: MUTED })] }),
  new Paragraph({ heading: HeadingLevel.TITLE,
    children: [new TextRun("서울 행정동별 아동 수 예측으로 추정한 2027년 자치구별 아동지원 예산")] }),
  new Paragraph({
    spacing: { after: 360 },
    border: { bottom: { style: BorderStyle.SINGLE, size: 6, color: RULE, space: 8 } },
    children: [new TextRun({ text: "자료: 행정안전부 주민등록 인구통계 (2015년 1월 ~ 2026년 10월)",
      size: 19, color: MUTED })],
  }),

  // 1장
  h1("1. 탐구할 질문과 질문을 선택한 이유"),
  h2("1.1 탐구 질문"),
  questionBox,
  p("이 질문에 답하기 위해 다음 세 가지 세부 질문을 차례로 탐구한다. 분석은 행정동 단위로 하고, 결과는 자치구 단위로 합쳐 제시한다.", { spacing: { before: 240, after: 120 } }),
  num("q", [b("아동 수 변화의 규칙: "), "서울 행정동의 0~8세 아동 수 변화에는 그래프로 확인하고 식으로 나타낼 수 있는 간단한 규칙(규모 법칙, 프랙털과 같은 척도 불변 성질)이 있는가?"]),
  num("q", [b("아동 수 예측: "), "행정동별 0~8세 아동 수를 1년 앞까지 얼마나 정확하게 예측할 수 있는가?"]),
  num("q", [b("예산 추정: "), "예측한 아동 수를 자치구 단위로 합치면 2027년 부모급여·아동수당 예산은 얼마이며, 오차는 어느 정도인가?"]),

  h2("1.2 질문을 선택한 이유"),

  p([b("① 정책은 ‘대상이 몇 명인가’에서 출발한다.  "),
    "부모급여나 아동수당처럼 한 사람에게 주는 금액이 정해진 제도는 대상 아동 수가 곧 예산이 된다. " +
    "이 지원금은 주민센터에서 신청을 받아 자치구가 지급하므로, 예산도 자치구 단위로 따져야 한다. " +
    "그래서 자치구별 아동 수를 미리, 그리고 근거 있게 예측하는 일이 정책 설계의 첫 단계라고 생각했다."]),

  p([b("② 자치구마다 아동 수가 다르게 변하고 있다.  "),
    "25개 자치구를 모두 합친 서울의 0세 아동은 2015년 1월 77,126명에서 2024년 3월 36,904명으로 절반 넘게(−52%) 줄었다가, " +
    "2026년 10월 49,818명으로 다시 늘었다(최저점 대비 +35%). 0~8세 전체는 같은 기간 718,712명에서 393,921명으로 45% 줄었다. " +
    "그러나 줄고 늘어난 크기는 자치구마다 크게 다르다(그림 1, 그림 2)."]),
  ...figure("그림1_구별_0세_월별추이_2015-2026.png", 480,
    "그림 1. 서울 자치구별 0세 아동 수 월별 추이 (2015년 1월 ~ 2026년 10월, 단위: 명)",
    "자료: 행정안전부 주민등록 인구통계. Flourish로 작성"),
  p("그림 1을 보면 25개 자치구가 모두 ‘줄다가 다시 느는’ 같은 모양을 보인다. " +
    "2015년 1월부터 가장 낮았던 달까지 0세 아동은 구마다 39~70% 줄었고(강북구 −70%로 가장 큼), " +
    "가장 낮았던 달은 25개 구 가운데 22개 구가 2024년이었다. 그 뒤로는 모든 구에서 20% 넘게 다시 늘었지만, " +
    "늘어난 폭은 양천구 21%부터 동대문구 78%까지 크게 다르다."),
  ...figure("그림2_구별_0-8세_월별추이_2015-2026.png", 480,
    "그림 2. 서울 자치구별 0~8세 아동 수 월별 추이 (2015년 1월 ~ 2026년 10월, 단위: 명)",
    "자료: 행정안전부 주민등록 인구통계. Flourish로 작성"),
  p("그림 2를 보면 0세가 2024년부터 다시 늘어난 것과 달리, 0~8세 전체는 대부분의 구에서 계속 줄었고 2026년 10월에는 25개 구 모두 2015년보다 적다. " +
    "8년 전에 더 많이 태어난 아이들이 9세가 되어 빠져나가는 수가 새로 태어나는 수보다 아직 많기 때문이다. " +
    "감소 폭은 강동구 −22%부터 관악구·강북구 −63%까지 세 배 가까이 차이 난다. " +
    "따라서 서울 전체의 추세를 모든 구에 똑같이 적용하면 자치구별 예산이 틀리게 된다."),

  p([b("③ 자치구의 변화는 행정동에서 시작된다.  "),
    "같은 구 안에서도 동마다 아동 수의 크기와 변화가 전혀 다르다. 2026년 10월 행정동별 0~8세 아동은 중구 명동 46명부터 " +
    "강동구 상일동·강일동 6,569명까지 차이가 크다(중앙값 769명). 최근 3년(2023년 10월~2026년 10월) 동안 422개 단위 가운데 " +
    "아동이 늘어난 곳은 38곳뿐이고 58%는 15% 넘게 줄었지만, 강동구 둔촌제1동은 1명에서 3,135명으로 늘었고 동작구 노량진제2동은 66% 줄었다. " +
    "그림 2에서 강동구(2020년 3월), 송파구(2019년 3월), 강남구(2024년 2월), 서초구(2026년 10월), 서대문구(2016년 1월)에 보이는 " +
    "석 달 만에 1,000명 넘게 늘어나는 계단도, 같은 구의 한 동(상일·강일동, 가락1동, 개포1동, 방배2동, 남가좌제1동)에서 일어난 급증이다. " +
    "이런 변화는 재건축 이주와 대단지 입주로 보이며, 구 전체의 추세로는 미리 알 수 없다. " +
    "그래서 행정동 자료로 예측한 뒤 자치구 단위로 합치는 방법을 택했다."]),

  p([b("④ ‘작년과 같다’고 놓는 예산 편성은 위험하다.  "),
    "아동 수가 줄어드는 시기에는 예산이 남고, 늘어나는 시기에는 모자란다. " +
    "근거 있는 예측값과 함께 ‘얼마나 틀릴 수 있는지’(오차 범위)를 알아야 예비비를 얼마나 잡을지 정할 수 있다. " +
    "그래서 예측값 하나가 아니라 오차 범위까지 함께 제시하는 것을 목표로 삼았다."]),

  p([b("⑤ 누구나 확인할 수 있는 공개 자료로 탐구할 수 있다.  "),
    "행정안전부 주민등록 인구통계는 행정동별·나이별 인구를 매달 공개한다. " +
    "그래서 행정동 자료로 예측해 자치구로 합치는 이 탐구가 가능하고, 같은 자료와 방법을 쓰면 다른 사람도 결과를 다시 계산해 검증하거나 매달 새 자료로 갱신할 수 있다."]),

  h2("1.3 탐구 범위"),
  table([2200, 7106],
    ["항목", "내용"],
    [
      ["분석 단위", "서울 행정동 427개 (분동·통합 등 경계 변경을 보정해 422개 단위로 분석)"],
      ["결과 단위", "서울 25개 자치구 (서울 전체는 25개 구의 합계로만 제시)"],
      ["대상", "만 0~8세 아동 (2026년 아동수당 대상인 만 9세 미만과 같은 범위). 그중 0세는 출생 흐름을 보는 지표로 따로 다룸"],
      ["기간", "자료 2015년 1월 ~ 2026년 10월 (월별), 예측 대상 2027년"],
      ["정책", "부모급여(만 0~1세), 아동수당(만 9세 미만)"],
      ["자료", "행정안전부 주민등록 인구통계 › 연령별 인구현황 (jumin.mois.go.kr)"],
    ]),

  // 2장
  new Paragraph({ heading: HeadingLevel.HEADING_1, pageBreakBefore: true,
    children: [new TextRun("2. 결과 그래프, 계산 결과와 결과 분석")] }),
  h2("2.1 행정동 아동 수 변화에는 어떤 규칙이 있는가"),
  p("세부 질문 (1)을 확인하려고 서울 422개 행정동의 월별 0~8세 아동 수(2015년 1월 ~ 2026년 10월)를 살펴봤다(행정안전부, 2026). " +
    "카오스·나비효과(Sugihara & May, 1990; Sugihara, 1994), 프랙털 같은 여러 규칙을 검정했고, " +
    "그중 그래프로 분명하게 보이고 예측에 바로 쓸 수 있는 두 규칙을 정리했다(표 1)."),
  p("아동 수의 변화는 ‘한 달 변화율’로 쟀다. 예를 들어 1,000명이던 동이 다음 달 1,010명이 되면 한 달 변화율은 약 1%이다. " +
    "실제 계산에는 로그 차이 g = ln N(t+1) − ln N(t)를 썼다. 작은 변화에서는 % 변화와 거의 같고, " +
    "아이 수가 크게 다른 동끼리도 같은 기준으로 비교할 수 있기 때문이다."),
  table([2000, 2900, 2200, 2206],
    ["규칙", "한 줄 요약", "측정 결과 (95% 구간)", "예측에서 쓰는 곳"],
    [
      ["① 동 크기와 흔들림", "아이가 적은 동일수록 한 달 변화율이 크게 흔들린다",
       "흔들림 ∝ N^−0.41, 지수 0.41 (0.38~0.43), R² 0.99", "작은 동은 구 평균을 더 믿게 한다 (2.2절의 w)"],
      ["② 큰 급변", "큰 급증은 드물지만 꾸준히 생기고, 큰 급감은 거의 없다",
       "증가 α = 2.63 (2.47~2.83), 감소 α = 5.13 (4.80~5.51)", "급변한 동은 그 해의 변화를 쓰지 않는다"],
    ]),
  note("표 1. 그래프로 확인한 0~8세 아동 수 변화 규칙 (계산: scripts/model_child_rules.py)"),

  h3("① 동 크기와 흔들림: 아이가 적은 동일수록 크게 흔들린다"),
  eq(["σ(N) = 0.89% × (N / 1,000)"], ["−0.41", true]),
  p("먼저 동을 0~8세 아동 수(N)에 따라 10개 그룹으로 나누고, 그룹마다 한 달 변화율이 보통 얼마나 오르내리는지(σ, 흔들림의 크기)를 쟀다. " +
    "두 축을 모두 로그 눈금으로 그리면 10개 점이 거의 한 직선 위에 놓인다(그림 3). 이 직선을 식으로 쓴 것이 위 식이며, 직선에 맞는 정도(R²)는 0.99로 매우 높다."),
  p("식을 읽는 법은 다음과 같다. 아동 1,000명인 동은 한 달에 보통 0.89% 오르내리고, 250명인 동은 약 1.57%, 4,000명인 동은 약 0.50% 오르내린다. " +
    "즉 아동 수가 4배 적으면 흔들림은 약 1.8배 커진다. 지수 0.41에도 뜻이 있다. 가족들이 서로 상관없이 따로 이사한다면 0.5, " +
    "동 전체가 한꺼번에 움직인다면 0이 되는데, 0.41은 대부분 따로 이사하지만 일부는 아파트 단지처럼 함께 움직인다는 뜻으로 볼 수 있다. " +
    "크기가 클수록 흔들림이 일정한 비율로 줄어드는 이런 관계는 기업의 성장률에서도 발견된 적이 있다(Stanley 외, 1996)."),
  p("이 규칙은 ‘아이가 적은 동의 최근 변화율에는 우연이 많이 섞여 있어 그대로 믿으면 안 된다’는 뜻이다. " +
    "그래서 2.2절의 예측에서 작은 동은 구 평균을 더 많이 쓰게 하는 근거가 된다."),
  ...figure("그림3_0-8세_변동크기_규모법칙.png", 430,
    "그림 3. 동의 0~8세 아동 수와 한 달 변동 크기 (아동 수 10분위 구간, 두 축 모두 로그 눈금)",
    "자료: 행정안전부(2026) 주민등록 인구통계, 서울 422개 행정동 보정 단위 × 141개월 (0~8세). Flourish로 작성"),

  h3("② 큰 급변: 급증은 드물지만 꾸준히 생기고, 급감은 거의 없다"),
  eq(["Pr(|ΔN| ≥ x) ∝ x"], ["−(α−1)", true]),
  p("이번에는 한 달에 몇 명이 늘거나 줄었는지(ΔN)를 모아 ‘한 달 증감이 x명 이상일 확률’을 그렸다(그림 4). " +
    "두 축을 로그 눈금으로 그리면 증가는 102명, 감소는 46명부터 거의 직선이 되는데, 이런 분포를 멱법칙이라고 한다. " +
    "α는 직선이 얼마나 가파른지를 나타내는 값으로, 작을수록 큰 급변이 자주 생긴다는 뜻이다. " +
    "분포를 맞추고 검정하는 방법은 Clauset 외(2009)와 Vuong(1989)을 따랐다."),
  p("식을 읽는 법은 다음과 같다. 증가는 α = 2.63이라 x를 2배로 키워도 확률이 약 1/3로만 줄어든다. 실제로 한 달에 100명 넘게 늘어난 경우가 1.7%, " +
    "300명 넘게 늘어난 경우가 0.32%였다(최대 1,078명). 반면 감소는 α = 5.13이라 x를 2배로 키우면 확률이 약 1/18로 줄어, 큰 급감은 거의 없다(최대 298명). " +
    "증가 쪽은 대단지 입주 때 아이가 있는 가족이 한꺼번에 들어오기 때문이고, 감소 쪽은 아이들이 이사나 9세가 되는 것으로 여러 달에 나눠 빠져나가기 때문으로 보인다."),
  p("다만 이 분포는 멱법칙이 아닌 다른 분포(로그정규분포)와도 통계적으로 구별되지 않았다. 그래서 ‘프랙털이다’라고 단정하지 않고 " +
    "‘큰 급증이 생각보다 자주 생긴다’고 결론지었다. 큰 급증은 평균 추세로는 예측되지 않는 일회성 사건이므로, 2.2절에서 급변한 동을 따로 처리하는 근거가 된다."),
  ...figure("그림4_0-8세_한달아동증감크기_분포.png", 430,
    "그림 4. 한 달 0~8세 아동 수 증감 크기의 분포 (그 크기 이상일 확률, 두 축 모두 로그 눈금, 연한 점선 = 멱법칙 적합)",
    "자료: 행정안전부(2026) 주민등록 인구통계, 서울 422개 행정동 보정 단위 × 141개월 (0~8세). Flourish로 작성"),

  h3("2.1의 결과 분석"),
  p("두 규칙을 합치면, 동의 아동 수는 평소에는 동 크기에 따라 정해지는 작은 흔들림(①)으로 움직이고, " +
    "가끔 대단지 입주로 아동이 한꺼번에 늘어나는 큰 급증(②)이 끼어든다. 작은 흔들림은 동 크기를 알면 범위를 예상할 수 있지만, " +
    "큰 급증은 평균 추세로는 맞힐 수 없다. 이 두 결과가 다음 절 예측 식의 두 가지 설계(작은 동은 구 평균 쪽으로 당기기, 급변한 동은 따로 처리하기)의 근거이다."),

  // 2.2 아동 수 예측
  h2("2.2 0~8세 아동 수를 1년 앞까지 얼마나 정확하게 예측할 수 있는가"),
  p("세부 질문 (2)에 답하려고 행정동별 0~8세 아동 수를 1년 앞까지 예측했다. 방법은 작은 지역의 나이별 인구를 예측할 때 널리 쓰이는 " +
    "코호트 변화율법이다(Hamilton & Perry, 1962; Swanson 외, 2010)."),
  h3("예측 식"),
  p([b("(가) 1~8세: "), "올해 3세인 아이들은 내년에 4세가 된다. 따라서 내년 4세 수는 ‘올해 3세 수 × 1년 동안 남는 비율’이다. " +
    "이 남는 비율을 코호트 변화율(CCR)이라고 하며, 이사 나가는 아이가 많으면 1보다 작고 들어오는 아이가 많으면 1보다 크다."]),
  eq(["내년 a세 수 = 올해 (a−1)세 수 × CCR      (a = 1, …, 8세)"]),
  p("예를 들어 어떤 동의 3세가 100명이고 CCR이 0.95라면 내년 4세는 95명으로 예측한다. CCR은 최근 24개월 자료에서 " +
    "‘1년 전 (a−1)세 아이 수 대비 1년 뒤 a세 아이 수’로 계산했다."),
  p([b("(나) 동의 비율과 구의 비율 섞기: "), "2.1절 ①에서 본 것처럼 아이가 적은 동은 CCR도 우연히 크게 흔들린다. 그래서 그 동의 CCR과 같은 구 전체의 CCR을 섞어 썼다."]),
  eq(["CCR = w × CCR"], ["동", "sub"], [" + (1 − w) × CCR"], ["구", "sub"], ["      w = n ÷ (n + 1,000)"]),
  p("n은 최근 24개월 동안 그 나이 아동 수를 모두 더한 값이다. 3세가 매달 10명뿐인 작은 동은 n = 240이라 w ≈ 0.19, 즉 구 평균을 81% 믿고, " +
    "매달 100명인 큰 동은 n = 2,400이라 w ≈ 0.71로 자기 동의 비율을 더 믿는다. 표본이 작을수록 전체 평균 쪽으로 당기는 이 방식은 " +
    "보험료를 정할 때 쓰는 신뢰도 이론과 같은 형태이다(Bühlmann, 1967). " +
    "또 2.1절 ②에 따라, 최근 3년 안에 석 달 사이 아동 수가 30% 넘게 변한 13개 동은 입주 같은 일회성 사건이 있었다고 보고 w = 0, 즉 구 평균 비율만 썼다."),
  p([b("(다) 0세: "), "0세는 ‘1년 전 −1세’가 없어서 (가)를 쓸 수 없다. 그래서 동의 지금 0세 수에 구 전체 0세가 지난 1년 동안 늘어난 비율을 곱했다. " +
    "예를 들어 구 전체 0세가 1년 사이 15% 늘었다면 이 동의 0세 100명은 내년 115명으로 예측한다. 이 부분은 원래 방법에 없는, 이번 탐구에서 정한 단순화이다."]),
  eq(["내년 0세 수"], ["동", "sub"], [" = 올해 0세 수"], ["동", "sub"], [" × (올해 0세 수"], ["구", "sub"], [" ÷ 1년 전 0세 수"], ["구", "sub"], [")"]),

  h3("설정값을 정한 근거"),
  p("식에 들어가는 값은 여러 후보를 과거 자료로 시험해서 정했다. 2023년 1월 ~ 2025년 10월의 각 달에서 그때까지의 자료만으로 12개월 뒤를 예측하고, " +
    "실제 값(2024년 1월 ~ 2026년 10월)과 비교했다. 이 탐구의 최종 결과는 자치구 예산이므로, 자치구 단위 오차가 가장 작은 값을 골랐다(표 2)."),
  table([1900, 3700, 3706],
    ["설정", "시험한 값 → 자치구 오차 중앙값", "고른 값과 이유"],
    [
      ["CCR을 구하는 기간", "12개월 1.44% · 24개월 1.43% · 36개월 1.70%",
       "24개월. 오차가 가장 작다. 36개월은 출생이 줄던 예전 시기가 섞여 오차가 커진다."],
      ["구 평균 쪽으로 당기는 강도 (식의 1,000)", "0(동 비율만) 1.45% · 200: 1.44% · 1,000: 1.43% · 5,000: 1.46% · 무한대(구 평균만) 1.61%",
       "1,000. 오차가 가장 작다. 동 비율만 쓰거나 구 평균만 쓰는 것보다 둘을 섞는 것이 낫다. 구 평균만 쓰면 행정동 오차가 3.96%로 크게 나빠진다."],
      ["급변 동 기준", "처리 안 함 1.50% · 10%: 1.85% · 15%: 1.68% · 20%: 1.61% · 30%: 1.43%",
       "30%. 오차가 가장 작다. 처리하지 않으면 입주가 있었던 이문제1동이 내년에 또 77% 는다고 잘못 예측하고, 기준을 낮추면 평범한 동까지 구 평균으로 바꿔 오히려 나빠진다."],
      ["0세 예측 방식", "지금 수준 유지: 0세 오차 8.7%, 2026년 예산 −5.7% · 구 0세 최근 1년 증감률: 0세 오차 8.5%, 2026년 예산 −2.0%",
       "구 0세 최근 1년 증감률. 0세 오차가 더 작고, 출생이 다시 늘어난 최근(2026년)에는 예산 오차가 훨씬 작다. 다만 검증 기간 전체로는 ‘지금 수준 유지’의 예산 오차가 조금 작아서(3.8% 대 4.2%), 이 방식을 ‘출생 정체’ 시나리오로 함께 제시했다."],
      ["2027년 월별 경로", "–",
       "가장 최근 자료(2026년 10월)에서 12개월 뒤까지 직선으로 잇고, 자료가 없는 2027년 11·12월은 같은 기울기로 연장했다(가정)."],
    ]),
  note("표 2. 설정값을 정한 근거 (2023~2025년 과거 자료 검증, 결과 파일: 서울_아동수예측모형_설정값비교.csv)"),

  h3("예측 정확도"),
  p("최종 설정으로 같은 검증을 하면 오차는 표 3과 같다. ‘오차 중앙값’은 검증한 경우의 절반이 이보다 오차가 작았다는 뜻이다. " +
    "비교 대상은 ‘1년 뒤에도 지금과 같다’고 놓는 단순한 예측이다."),
  table([1700, 1300, 1600, 1500, 1300, 1906],
    ["단위", "비교 건수", "오차 중앙값", "10건 중 9건의 오차 이내", "많게(+)/적게(−) 잡은 정도", "‘지금과 같다’ 예측 오차"],
    [
      ["행정동 (아동 100명 이상)", "14,153", "3.0%", "8.9%", "−0.3%", "8.1%"],
      ["자치구", "850", "1.4%", "3.7%", "−1.1%", "6.9%"],
      ["25개 구 합계 (서울)", "34", "1.5%", "2.3%", "−1.5%", "6.1%"],
    ], [AlignmentType.LEFT, R, R, R, R, R]),
  note("표 3. 12개월 뒤 0~8세 아동 수 예측의 오차 (2023~2025년 기준 검증)"),
  p("이 식의 오차는 행정동 3.0%, 자치구 1.4%로 ‘지금과 같다’ 예측의 절반 이하였다. ‘지금과 같다’ 예측은 아동이 줄던 시기에 7% 안팎을 항상 많게 잡아서, " +
    "이 방식으로 예산을 짜면 해마다 과다 편성이 된다. 이 식은 반대로 자치구를 1% 정도 적게 잡는 경향이 있는데, 해마다 어딘가에서 생기는 새 입주를 식이 미리 알 수 없기 때문이다. " +
    "예측 범위는 과거 오차의 95%가 들어간 범위로 정했다. 12개월 뒤 기준으로 행정동은 아동 수 규모에 따라 ±11~20%, 자치구는 ±5.6%이다."),

  h3("2027년 예측 결과: 행정동별 예측을 자치구로 합치기"),
  p("먼저 422개 행정동마다 2027년 10월 0~8세 아동 수를 예측했다. 216개 동은 늘고 200개 동은 줄어들며, 동 가운데 80%는 −4.7% ~ +7.4% 사이에 있다. " +
    "25개 구 모두 안에 늘어나는 동과 줄어드는 동이 섞여 있어서, 구 전체의 추세 하나로는 동의 변화를 설명할 수 없다. " +
    "최근 입주로 아동이 급증한 13개 동(예: 동대문구 이문제1동 2,042 → 2,280명, 강동구 둔촌제1동 3,135 → 3,210명)은 " +
    "구 평균 변화율만 적용했으므로, 추가 입주가 예정되어 있다면 그 세대수만큼 더해야 한다."),
  p("동별 예측을 자치구별로 합치면 25개 구 가운데 17곳에서 늘고 8곳에서 줄어든다(그림 5). 가장 많이 느는 곳은 동대문구(+5.5%), 성동구(+4.0%), 강서구(+2.6%)이고, " +
    "가장 많이 주는 곳은 도봉구(−2.3%), 양천구(−2.0%), 금천구(−1.6%)이다."),
  ...figure("그림5_구별_0-8세_월별추이와_2027예측.png", 560,
    "그림 5. 자치구별 0~8세 아동 수 월별 추이와 2027년 예측 (2020년 1월 ~ 2027년 12월, 연한 점선 = 95% 범위)",
    "자료: 행정안전부 주민등록 인구통계 (2026년 10월 기준), 예측: 코호트 변화율법. Flourish로 작성"),
  p("25개 구를 모두 합치면 0~8세 아동은 2026년 10월 393,921명에서 2027년 10월 397,226명으로 0.8% 늘어날 것으로 예측된다" +
    "(95% 범위 374,810 ~ 419,643명). 출생 반등이 멈춘다고 가정한 ‘출생 정체’ 시나리오에서는 389,575명으로 1.1% 줄어든다."),

  // 2.3 예산
  h2("2.3 2027년 자치구별 아동지원 예산은 얼마인가"),
  p("세부 질문 (3)에 답하기 위해, 2.2절에서 행정동별로 예측한 월별·나이별 아동 수를 자치구별로 합치고 제도별 1인당 월 지급액을 곱했다."),
  eq(["2027년 예산"], ["구", "sub"], [" = Σ"], ["월=1~12", "sub"], [" Σ"], ["a=0~8", "sub"], [" N̂"], ["구,a", "sub"], ["(월) × 월 단가(a),     N̂"], ["구,a", "sub"], [" = Σ"], ["구 안의 동 d", "sub"], [" N̂"], ["d,a", "sub"]),
  table([2200, 2400, 2200, 2506],
    ["제도", "대상", "월 단가 (2026년 기준)", "비고"],
    [
      ["부모급여", "만 0세 (0~11개월)", "100만 원", "어린이집 이용 시 보육료 바우처로 지급"],
      ["부모급여", "만 1세 (12~23개월)", "50만 원", "어린이집 이용 시 현금 차액이 없을 수 있음"],
      ["아동수당", "만 0~8세 (만 9세 미만)", "10만 원", "2026년부터 대상 확대"],
    ], [AlignmentType.LEFT, AlignmentType.LEFT, R, AlignmentType.LEFT]),
  note("표 4. 예산 계산에 쓴 월 단가 (출처: 위키독스, 2026; 베이비뉴스, 2026. 보건복지부·복지로 공식 기준으로 확인 필요)"),
  p("자치구별 2027년 아동지원 예산은 송파구 1,125억 원, 강동구 941억 원, 강서구 905억 원, 강남구 839억 원, 서초구 732억 원 순으로 많고, " +
    "종로구 137억 원, 중구 170억 원, 금천구 263억 원 순으로 적다(그림 6). 과거 자료로 같은 방식의 예산을 검증하면 자치구 예산의 오차 중앙값은 4.2%였고, " +
    "새 입주를 미리 알 수 없어 3% 정도 적게 잡는 경향이 있었다. 그래서 자치구 예산의 95% 범위는 ±11.1%로 넓게 잡았다."),
  ...figure("그림6_구별_2027_아동지원예산.png", 520,
    "그림 6. 2027년 자치구별 아동지원 예산 추정 (부모급여 + 아동수당, 단위: 억 원)",
    "자료: 행정안전부 주민등록 인구통계 (2026년 10월 기준), 예측: 코호트 변화율법, 단가: 2026년 기준. Flourish로 작성"),
  p("예산 순위는 0~8세 아동 수 순위와 다르다. 강서구는 0~8세가 22,958명으로 강남구(26,123명)보다 적지만 0~1세가 많아 부모급여가 624억 원으로 더 많고, " +
    "예산도 강남구보다 66억 원 많다. 반대로 양천구는 0~8세가 18,222명으로 많은 편이지만 0~1세가 적어 예산은 524억 원으로 16위이다. " +
    "1인당 금액이 가장 큰 부모급여가 0~1세에 몰려 있어서, 예산은 전체 아동 수보다 ‘최근에 태어난 아이 수’에 더 크게 좌우된다. " +
    "25개 구를 합친 나이별 아동 수를 보면(표 5), 2024년부터 늘어난 출생이 한 살씩 올라가면서 0~2세는 9~16% 늘고 4~8세는 6~8% 줄어든다. " +
    "그래서 2027년에는 부모급여 대상은 늘고 아동수당 대상 가운데 큰 아이들은 줄어든다."),
  table([1500, 1300, 1300, 1300, 1300, 1300, 1306],
    ["구분", "0세", "1세", "2세", "3세", "4~6세", "7~8세"],
    [
      ["2026년 10월 실제", "49,818", "42,831", "38,311", "37,548", "126,261", "99,152"],
      ["2027년 10월 예측", "57,470", "49,598", "41,871", "37,603", "118,975", "91,709"],
      ["증감", "+15.4%", "+15.8%", "+9.3%", "+0.1%", "−5.8%", "−7.5%"],
    ], [AlignmentType.LEFT, R, R, R, R, R, R]),
  note("표 5. 25개 자치구 합계 나이별 0~8세 아동 수 (2026년 10월 실제, 2027년 10월 예측)"),
  p("25개 구의 예산을 합치면 서울 전체 2027년 아동지원 예산은 1조 4,241억 원이다(95% 범위 1조 2,656억 ~ 1조 5,826억 원). " +
    "이 가운데 부모급여가 9,486억 원(67%), 아동수당이 4,755억 원이다. 출생 정체 시나리오에서는 1조 3,526억 원으로 715억 원(5.0%) 적다."),

  h3("2.2·2.3의 결과 분석"),
  p("행정동별로 예측해 자치구로 합친 결과, 1년 뒤 0~8세 아동 수를 행정동에서 3.0%, 자치구에서 1.4% 오차로 맞힐 수 있었다. " +
    "같은 구 안에서도 동마다 늘고 주는 방향이 달라서 동 단위 예측이 필요했고, 동의 작은 흔들림은 구로 합치면 서로 상쇄되어 자치구 예측이 더 정확해졌다. " +
    "가장 불확실한 부분은 아직 태어나지 않은 0세이며, 출생 반등이 이어지는지에 따라 25개 구 합계 예산이 715억 원까지 달라진다. " +
    "따라서 구 예산은 매달 공개되는 주민등록 0세 인구로 출생 추세를 갱신하면서 편성하고, 입주 예정 단지가 있는 동은 세대수를 따로 더하는 것이 바람직하다."),

  // 3장
  new Paragraph({ heading: HeadingLevel.HEADING_1, pageBreakBefore: true,
    children: [new TextRun("3. 결론 및 논의")] }),
  h2("3.1 결론"),
  p("서울 행정동별 0~8세 아동 수를 1년 앞까지 예측하고 자치구 단위로 합쳐 2027년 아동지원 예산을 오차 범위와 함께 추정할 수 있었다. " +
    "1장에서 세운 세 가지 세부 질문에 대한 답은 표 6과 같다."),
  table([2300, 7006],
    ["세부 질문", "답"],
    [
      ["(1) 아동 수 변화에 간단한 규칙이 있는가",
       "있다. 아이가 적은 동일수록 아동 수가 크게 흔들리고(아동 수가 4배 적으면 흔들림 약 1.8배, R² 0.99), 큰 급증은 드물지만 꾸준히 생기는 반면 큰 급감은 거의 없다. 카오스(나비효과)의 증거는 찾지 못했다."],
      ["(2) 1년 앞까지 얼마나 정확하게 예측할 수 있는가",
       "코호트 변화율법으로 행정동별 0~8세 아동 수를 1년 뒤 3.0% 오차로 예측했고, 이를 자치구로 합치면 오차가 1.4%로 줄었다. ‘지금과 같다’고 놓는 예측(8.1%, 6.9%)의 절반 이하이다. 2027년에는 25개 구 가운데 17곳에서 아동이 늘 것으로 예측된다."],
      ["(3) 2027년 예산은 얼마이며 오차는 어느 정도인가",
       "자치구별로 종로구 137억 원부터 송파구 1,125억 원까지이며(각 ±11.1%), 25개 구를 합치면 1조 4,241억 원(95% 범위 1조 2,656억 ~ 1조 5,826억 원)이다. 부모급여가 67%를 차지하고, 출생 반등이 멈추면 합계가 715억 원(5.0%) 적어진다."],
    ]),
  note("표 6. 세부 질문에 대한 답"),
  p("가장 중요한 발견은 두 가지이다. 첫째, 아동 수는 대부분 이미 태어난 아이들이 한 살씩 나이를 먹으며 이어지기 때문에 1년 앞은 꽤 정확하게 예측할 수 있고, " +
    "동별 예측을 구로 합치면 더 정확해진다. 둘째, 자치구 예산을 가장 크게 흔드는 것은 전체 아동 수가 아니라 0~1세, 즉 최근의 출생과 특정 동의 대단지 입주이다. " +
    "1인당 금액이 가장 큰 부모급여가 0~1세에 몰려 있고, 입주로 인한 아동 급증은 평균 추세로 예측되지 않기 때문이다."),

  h2("3.2 정책 제안"),
  p("결과를 바탕으로, 행정동 자료를 다루는 방법부터 자치구 예산 편성과 운영까지 순서대로 다섯 가지를 제안한다."),
  num("pol", [b("[행정동] 대단지 입주 일정을 동별 예측에 연결한다.  "),
    "입주로 인한 아동 급증은 한 달에 수백 명에서 천 명이 넘는 규모로 나타나지만 통계 추세로는 맞힐 수 없다(그림 4). 정비사업·입주 예정 단지의 세대수와 입주 시기를 미리 받아 해당 동의 예측에 더한다."]),
  num("pol", [b("[행정동] 아이가 적은 동은 구 평균에 기대어 판단한다.  "),
    "아동 수가 적은 동은 한 달 변동이 크게 흔들려서(그림 3) 동 단위 숫자만으로 시설이나 예산을 늘리거나 줄이면 잘못 판단하기 쉽다. 작은 동은 구 평균에 기댄 예측값과 범위를 함께 보고 결정한다."]),
  num("pol", [b("[자치구] ‘작년 인원’ 대신 동별 예측을 합친 예측값과 오차 범위로 예산을 편성한다.  "),
    "작년 아동 수를 그대로 쓰면 아동이 줄던 시기에 7% 안팎씩 과다 편성된다(표 3). 동별 예측을 합친 자치구 예측값으로 본예산을 잡고, 95% 범위(±11%)를 근거로 예비비 규모를 정한다."]),
  num("pol", [b("[자치구] 최근 출생이 많은 구에 부모급여 예산과 영아 돌봄을 우선 배정한다.  "),
    "예산 순위는 전체 아동 수가 아니라 0~1세 아동 수를 따른다. 강서구처럼 0~1세가 많은 구는 부모급여 예산과 영아 보육 수요가 먼저 늘어나고, 도봉·양천·금천구처럼 아동이 줄어드는 구는 기존 시설의 역할 조정을 함께 검토할 필요가 있다."]),
  num("pol", [b("[운영] 0세 인구로 출생 추세를 매달 점검하고 분기마다 예산을 다시 추계한다.  "),
    "출생 반등이 이어지는지에 따라 25개 구 합계 예산이 715억 원까지 달라진다. 주민등록 인구는 매달 공개되므로 동별 0세 인구 변화를 보고 구별 추경 여부를 빠르게 판단할 수 있다."]),

  h2("3.3 한계와 앞으로의 과제"),
  h3("한계"),
  num("lim", [b("단가 출처: "), "2026년 부모급여·아동수당 단가는 웹 정리 자료에서 가져왔다. 보건복지부·복지로의 공식 기준으로 확인해야 한다."]),
  num("lim", [b("예산의 성격: "), "추정 예산은 상한에 가깝다. 어린이집을 이용하는 1세의 보육료 바우처 대체, 미신청 아동, 국비·시비·구비 분담 비율은 반영하지 않았다."]),
  num("lim", [b("자료의 성격: "), "주민등록 인구는 실제 거주 인구와 다를 수 있고, 연령은 만 나이로 가정했다. 경계 변경 6건은 보정했지만 코드 변경 없이 경계만 바뀐 경우는 잡지 못했을 수 있다."]),
  num("lim", [b("예측의 가정: "), "0세는 최근 1년의 출생 추세가 이어진다고 가정했고, 2027년 11·12월은 자료가 없어 추세를 연장했다. 새 입주를 미리 알 수 없어 과거 검증에서 자치구 아동 수는 1% 정도, 자치구 예산은 3% 정도 적게 나오는 경향이 있었다."]),
  num("lim", [b("검증 기간: "), "정확도는 2023~2025년 기준으로 확인했다. 이 시기는 아동 감소에서 출생 반등으로 넘어가는 시기여서, 다른 시기에는 정확도가 다를 수 있다."]),
  num("lim", [b("규칙 검정: "), "급변 크기의 분포는 멱법칙과 로그정규분포를 통계적으로 구별하지 못했고, 동별 141개월은 카오스를 판정하기에 짧다. 출발지·도착지 이동 자료가 없어 인구이동모형도 맞추지 못했다."]),
  h3("앞으로의 과제"),
  p("첫째, 정비사업·입주 일정 자료와 통계청의 출생·인구이동 자료를 결합해 0세와 입주 동의 예측을 개선한다. " +
    "둘째, 매달 새 주민등록 자료로 예측과 예산을 자동으로 갱신하는 도구를 만든다. " +
    "셋째, 같은 방법을 다른 시·도에 적용해 지역에 따라 정확도가 어떻게 달라지는지 확인한다."),

  // 4장
  new Paragraph({ heading: HeadingLevel.HEADING_1, pageBreakBefore: true,
    children: [new TextRun("4. 처리한 자료와 사용 도구, 사용 방법")] }),
  h2("4.1 사용한 자료"),
  p("모든 인구 자료는 행정안전부 주민등록 인구통계의 연령별 인구현황(jumin.mois.go.kr/ageStatMonth.do)에서 직접 내려받았다(2026년 11월 12·16일). " +
    "보고서 분석에 쓴 원본 자료는 표 7과 같다."),
  table([2600, 3300, 1200, 2206],
    ["자료", "사이트 조회 조건", "파일 수", "보고서에서 쓴 곳"],
    [
      ["서울 행정동 월별 0~8세 인구 (1세 단위, 2015년 1월 ~ 2026년 10월)",
       "행정구역: 서울특별시 + 자치구 하나씩 · 조회기간: 월간 · 연령 구분: 1세, 0~8세 · 계만 · 다운로드: 현재화면",
       "25 (자치구별)", "1장 추세, 2.1 규칙, 2.2 예측, 2.3 예산, 그림 1~6"],
      ["서울 행정동 월별 총인구 (2015년 1월 ~ 2026년 10월)",
       "같은 조건, 연령 구분 10세, 0~100세 이상",
       "25 (자치구별)", "행정동 분동·통합·명칭 변경 6건을 찾아 경계 보정"],
      ["아동지원 월 단가표 (2026년 기준)",
       "부모급여·아동수당 단가를 웹 정리 자료에서 옮겨 적은 입력값",
       "1", "2.3 예산 계산 (표 4)"],
    ]),
  note("표 7. 보고서 분석에 쓴 자료 (전국·읍면동 자료도 탐색 단계에서 내려받았지만 보고서 분석에는 쓰지 않았다)"),

  h2("4.2 자료 처리 과정"),
  num("proc", [b("내려받기: "), "자치구를 하나씩 고르고 ‘현재화면’ 범위로 CSV를 받았다. 이 방식은 기간 제한이 없어 2015~2026년을 자치구당 한 번에 받을 수 있다."]),
  num("proc", [b("형식 정리: "), "CP949로 저장된 원본을 읽어 숫자의 천 단위 쉼표를 없애고, ‘연월 × 행정동 × 나이’마다 한 줄인 긴 형식 표로 바꿨다."]),
  num("proc", [b("경계 보정: "), "행정기관코드가 생기거나 사라진 달과 이웃 동의 인구 증감을 맞춰 보며 분동·통합·명칭 변경 6건을 찾고, 관련된 동을 하나의 단위로 묶었다(기간 중 존재한 436개 행정동 → 422개 보정 단위)."]),
  num("proc", [b("검증: "), "모든 달에서 행정동 합계가 서울 합계와 같은지, 나이별 합계가 총계와 같은지 확인했다."]),
  num("proc", [b("규칙 검정 (2.1절): "), "동을 아동 수 크기에 따라 10개 그룹으로 나눠 흔들림을 재고 직선을 맞췄다. 한 달 증감 크기는 분포를 그려 기울기(α)를 구했다(Clauset 외, 2009). 95% 구간은 자료를 여러 번 다시 뽑아 계산을 반복하는 방법(부트스트랩)으로 구했다."]),
  num("proc", [b("예측과 검증 (2.2절): "), "코호트 변화율법으로 동별·나이별 12개월 뒤를 예측했다(Hamilton & Perry, 1962). 설정값은 후보를 바꿔 가며 2023~2025년 자료로 시험해 자치구 오차가 가장 작은 값을 골랐고(표 2), 같은 검증 결과로 95% 예측 범위를 정했다."]),
  num("proc", [b("예산 계산 (2.3절): "), "2026년 11월 ~ 2027년 12월의 월별·나이별 예측 아동 수에 단가표를 곱해 자치구별로 합쳤다."]),
  num("proc", [b("그림 작성: "), "계산 결과를 Flourish에 맞는 형식(BOM 없는 UTF-8, 쉼표 없는 숫자, YYYY-MM-DD 날짜)의 CSV로 내보내고, Flourish로 그림 1~6을 그렸다."]),

  h2("4.3 사용 도구"),
  table([2400, 2300, 4606],
    ["도구", "버전", "쓴 곳"],
    [
      ["행정안전부 주민등록 인구통계", "2026년 10월 자료", "원자료 내려받기"],
      ["Python", "3.13", "자료 정리, 경계 보정, 규칙 검정, 예측, 예산 계산"],
      ["pandas · NumPy", "3.0 · 2.5", "표 정리와 계산 (McKinney, 2010; Harris 외, 2020)"],
      ["SciPy", "1.18", "직선 맞추기, 분포 맞추기와 비교 검정 (Virtanen 외, 2020)"],
      ["Flourish", "웹 서비스", "그림 1~6 작성 (산점도, 선, 막대, 작은 그래프 여러 개)"],
      ["GitHub", "저장소 junseok09/hi", "원본·가공 자료, 코드, 그림, 보고서 보관과 변경 기록"],
      ["Claude Code", "–", "자료 수집·분석 코드 작성, 계산 결과 점검, 보고서 문장 초안 작성을 도움. 질문 설정, 그림 작성, 결과 해석과 최종 판단은 직접 함"],
    ]),
  note("표 8. 사용 도구"),

  h2("4.4 사용 방법 (다시 계산하기)"),
  p("모든 자료와 코드는 GitHub 저장소(github.com/junseok09/hi)에 있다. 폴더 구성은 표 9와 같다."),
  table([3900, 5406],
    ["폴더", "내용"],
    [
      ["data/원본데이터_행정안전부_주민등록인구통계", "사이트에서 받은 원본 CSV와 조회 조건 설명(README)"],
      ["data/가공데이터_출처_행정안전부_주민등록인구통계", "정리한 표, 규칙 검정 결과, 예측, 예산, 검증 결과"],
      ["data/차트용_Flourish_출처_행정안전부_주민등록인구통계", "Flourish에 올린 CSV와 열 연결 방법(README)"],
      ["data/정책입력값", "아동지원 월 단가표 (바꾸면 예산이 다시 계산됨)"],
      ["scripts", "계산 코드 (Python)"],
      ["reports", "이 보고서와 그림"],
    ]),
  note("표 9. 저장소 폴더 구성"),
  p("다시 계산하는 순서는 다음과 같다(난수 시드를 고정해 두어 같은 숫자가 나온다)."),
  num("run", ["필요한 패키지 설치: pip install -r requirements.txt"]),
  num("run", ["예측·예산·차트용 표 만들기: scripts 폴더에서 python3 forecast_child_budget.py"]),
  num("run", ["2.1절 규칙 검정: scripts 폴더에서 python3 model_child_rules.py"]),
  num("run", ["표 2 설정값 비교: scripts 폴더에서 python3 sensitivity_child_forecast.py"]),
  num("run", ["단가가 바뀌면 단가표만 고치고 2번을, 새 달 자료가 나오면 원본 폴더에 받아 2~4번을 다시 실행한다."]),

  // 5장
  new Paragraph({ heading: HeadingLevel.HEADING_1, pageBreakBefore: true,
    children: [new TextRun("5. 참고문헌")] }),
  h3("자료"),
  ref("행정안전부. (2026). 주민등록 인구통계: 연령별 인구현황 [데이터 세트]. https://jumin.mois.go.kr/ageStatMonth.do (2026년 11월 12일, 16일 내려받음)"),
  ref("위키독스. (2026). 2026년 부모급여 신청 방법과 지급액, 아동수당 차이 총정리. https://wikidocs.net/blog/@openwiki/20856/ (부모급여 단가)"),
  ref("베이비뉴스. (2026). 아동수당 2026년 확대 관련 기사. https://www.ibabynews.com/contents/child-allowance-2026-expansion (아동수당 대상과 단가, 기사 제목은 원문 확인 필요)"),
  h3("방법 (논문)"),
  ref("Bühlmann, H. (1967). Experience rating and credibility. ASTIN Bulletin, 4(3), 199–207."),
  ref("Clauset, A., Shalizi, C. R., & Newman, M. E. J. (2009). Power-law distributions in empirical data. SIAM Review, 51(4), 661–703."),
  ref("Hamilton, C. H., & Perry, J. (1962). A short method for projecting population by age from one decennial census to another. Social Forces, 41(2), 163–170."),
  ref("Stanley, M. H. R., Amaral, L. A. N., Buldyrev, S. V., Havlin, S., Leschhorn, H., Maass, P., Salinger, M. A., & Stanley, H. E. (1996). Scaling behaviour in the growth of companies. Nature, 379, 804–806."),
  ref("Sugihara, G. (1994). Nonlinear forecasting for the classification of natural time series. Philosophical Transactions of the Royal Society of London A, 348, 477–495."),
  ref("Sugihara, G., & May, R. M. (1990). Nonlinear forecasting as a way of distinguishing chaos from measurement error in time series. Nature, 344, 734–741."),
  ref("Swanson, D. A., Schlottmann, A., & Schmidt, B. (2010). Forecasting the population of census tracts by age and sex: An example of the Hamilton–Perry method in action. Population Research and Policy Review, 29(1), 47–63."),
  ref("Vuong, Q. H. (1989). Likelihood ratio tests for model selection and non-nested hypotheses. Econometrica, 57(2), 307–333."),
  h3("소프트웨어와 도구"),
  ref("Harris, C. R., et al. (2020). Array programming with NumPy. Nature, 585, 357–362."),
  ref("McKinney, W. (2010). Data structures for statistical computing in Python. Proceedings of the 9th Python in Science Conference, 56–61. (pandas)"),
  ref("Virtanen, P., et al. (2020). SciPy 1.0: Fundamental algorithms for scientific computing in Python. Nature Methods, 17, 261–272."),
  ref("Flourish. (2026). Flourish 데이터 시각화 도구. https://flourish.studio (그림 1~6 작성)"),
  ref("Anthropic. (2026). Claude Code. https://claude.ai/code (코드 작성·분석·문장 초안 보조)"),
  ref("junseok09. (2026). 서울 행정동별 아동 수 예측과 2027년 아동지원 예산 추정: 자료와 코드 [GitHub 저장소]. https://github.com/junseok09/hi"),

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
  numbering: { config: [
  ...["pol", "lim", "proc", "run"].map(r => ({ reference: r,
    levels: [{ level: 0, format: LevelFormat.DECIMAL, text: "%1.", alignment: AlignmentType.LEFT,
      style: { paragraph: { indent: { left: 560, hanging: 360 } } } }] })),
  {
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
