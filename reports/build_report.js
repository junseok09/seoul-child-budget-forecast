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
  num("q", [b("아동 수 변화의 규칙: "), "서울 행정동의 0~8세 아동 수 변화에는 그래프로 확인하고 식으로 나타낼 수 있는 간단한 규칙(규모 법칙, 프랙털과 같은 척도 불변 성질)이 있는가?"]),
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
  h2("2.1 서울 행정동 아동 수 변화에는 어떤 규칙이 있는가"),
  p("세부 질문 (1)에 답하기 위해, 경계 변경을 보정한 서울 422개 행정동 단위의 월별 0~8세 아동 수(2015년 1월 ~ 2026년 10월, 142개월)로 " +
    "아동 수 변화를 설명하는 간단한 규칙을 찾았다. 카오스·나비효과·프랙털·인구이동모형을 포함해 여러 규칙을 검정했고, " +
    "그중 그래프로 분명하게 확인되고 아동 수 예측에 바로 쓸 수 있는 두 규칙을 정리했다(표 1). " +
    "모든 수치에는 95% 신뢰구간을 함께 적었고, 월간 변화율은 한 달 사이 아동 수의 로그 차이 g = ln N(t+1) − ln N(t)로 계산했다."),
  table([1900, 2700, 2300, 2406],
    ["규칙", "무엇을 확인하나", "결과 (95% 구간)", "예측에 쓰는 곳"],
    [
      ["① 변동 크기의 규모 법칙", "아이가 적은 동일수록 아동 수가 더 크게 흔들리는지 (생태학의 테일러 법칙과 같은 생각)",
       "σ ∝ N^−0.41, β = 0.41 (0.38~0.43), R² 0.99", "작은 동을 구 평균 쪽으로 당기고, 오차 범위를 동 크기에 맞게 정함"],
      ["② 급변 크기의 멱법칙", "급변 크기가 척도에 상관없이 같은 모양인지 (프랙털의 성질, 지진·산불과 같은 분포)",
       "증가 α = 2.63 (2.47~2.83), 감소 α = 5.13 (4.80~5.51)", "입주로 아동이 급증한 동을 일회성 사건으로 따로 처리함"],
    ]),
  note("표 1. 그래프로 확인한 0~8세 아동 수 변화 규칙 (계산: scripts/model_child_rules.py)"),

  h3("① 변동 크기의 규모 법칙: 아이가 적은 동일수록 크게 흔들린다"),
  eq(["σ(N) = 0.89% × (N / 1,000)"], ["−0.41", true], ["      β = 0.41 (0.38 ~ 0.43),  R² = 0.99"]),
  p("동을 0~8세 아동 수(N)에 따라 10개 구간으로 나누어 한 달 변동의 크기(σ)를 구하면, 아동이 많을수록 변동이 일정한 비율로 작아진다(그림 3). " +
    "두 축을 모두 로그 눈금으로 그리면 10개 점이 거의 한 직선 위에 놓이고, 그 기울기가 β이다. " +
    "아동 210명 안팎인 동은 한 달 변동이 1.68%인데, 3,100명 안팎인 동은 0.58%로 약 2.9배 차이가 난다. " +
    "가족이 각자 따로 이사한다면 β = 0.5, 동 전체가 한꺼번에 움직인다면 β = 0이어야 한다. " +
    "β = 0.41은 0.5에 가까워서, 아동 수는 주로 가족 단위의 개별 이사로 움직이고 일부만 단지 단위로 함께 움직인다는 뜻이다. " +
    "같은 분석을 전체 인구로 하면 β = 0.38(R² 0.96)로, 아동 수에서 규칙이 더 뚜렷했다. " +
    "이 규칙은 아이가 적은 동의 예측값이 크게 흔들린다는 것을 보여 주며, 아동 수 예측에서 작은 동을 구 평균 쪽으로 당겨 주는 근거가 된다."),
  ...figure("그림3_0-8세_변동크기_규모법칙.png", 430,
    "그림 3. 동의 0~8세 아동 수와 한 달 변동 크기 (아동 수 10분위 구간, 두 축 모두 로그 눈금)",
    "자료: 행정안전부 주민등록 인구통계, 서울 422개 행정동 보정 단위 × 141개월 (0~8세). Flourish로 작성"),

  h3("② 급변 크기의 멱법칙: 급증은 꼬리가 두껍고, 급감은 얇다"),
  eq(["Pr(|ΔN| ≥ x) ∝ x"], ["−(α−1)", true], ["      증가 α = 2.63 (2.47~2.83),  감소 α = 5.13 (4.80~5.51)"]),
  p("한 달 0~8세 아동 수 증감이 x명 이상일 확률을 두 축 모두 로그 눈금으로 그리면, 증가는 102명, 감소는 46명부터 곡선이 직선에 가까워진다(그림 4). " +
    "직선이라는 것은 크기를 몇 배로 바꿔도 확률이 같은 비율로 줄어든다는 뜻으로, 프랙털과 같은 척도 불변의 성질이다. " +
    "두 방향의 모양은 크게 다르다. 증가는 α = 2.63으로 직선이 완만해서, 한 달에 수백 명씩 늘어나는 큰 급증이 드물지만 꾸준히 나타난다(최대 1,078명). " +
    "대단지 입주 때 아이가 있는 가족이 한꺼번에 전입하기 때문이다. " +
    "반면 감소는 α = 5.13으로 매우 가팔라서 큰 급감은 거의 없다(최대 298명). " +
    "아이들은 이사나 9세가 되는 것으로 여러 달에 나눠 빠져나가기 때문이다. " +
    "통계적으로는 두 방향 모두 지수분포보다 조금 더 잘 맞았지만(p ≈ 0.02), 로그정규분포와는 구별되지 않았다(증가 p = 0.18, 감소 p = 0.65). " +
    "그래서 ‘프랙털이다’라고 단정하지 않고 ‘급증 쪽 꼬리가 두껍다’라고 결론지었다. " +
    "큰 급증은 평균적인 추세로 예측할 수 없으므로 입주 일정처럼 따로 다뤄야 하고, 감소는 추세로 따라갈 수 있다."),
  ...figure("그림4_0-8세_한달아동증감크기_분포.png", 430,
    "그림 4. 한 달 0~8세 아동 수 증감 크기의 분포 (그 크기 이상일 확률, 두 축 모두 로그 눈금, 연한 점선 = 멱법칙 적합)",
    "자료: 행정안전부 주민등록 인구통계, 서울 422개 행정동 보정 단위 × 141개월 (0~8세). Flourish로 작성"),

  h3("2.1의 결과 분석"),
  p("두 규칙을 합치면, 동의 아동 수는 평소에는 아동 수 크기에 따라 정해지는 작은 흔들림(①)으로 움직이고, " +
    "가끔 대단지 입주로 아동이 한꺼번에 늘어나는 큰 급증(②)이 끼어든다. 큰 급감은 거의 없다. " +
    "작은 흔들림은 아동 수를 알면 범위를 예측할 수 있지만, 큰 급증은 평균 추세로는 맞힐 수 없다. " +
    "이 결과에 따라 다음 절의 아동 수 예측에서는 아이가 적은 동을 구 평균 쪽으로 당기고(①의 근거), " +
    "최근 급변(주로 입주로 인한 급증)이 있었던 동은 일회성 사건으로 따로 처리했다(②의 근거)."),

  // 2.2 아동 수 예측
  h2("2.2 0~8세 아동 수를 1년 앞까지 얼마나 정확하게 예측할 수 있는가"),
  p("세부 질문 (2)에 답하기 위해 행정동별 0~8세 아동 수를 1년 앞까지 예측하는 식을 만들고, 과거 자료로 정확도를 검증했다. " +
    "방법은 소지역의 연령별 인구 추계에 널리 쓰이는 코호트 변화율법(Hamilton–Perry 방법)이다. " +
    "올해 a−1세인 아이들은 1년 뒤 a세가 되므로, 그 사이 전입·전출로 남는 비율(코호트 변화율, CCR)을 최근 자료에서 구해 곱한다."),
  eq(["N̂"], ["d,a", "sub"], ["(t+12) = N"], ["d,a−1", "sub"], ["(t) × CCR"], ["d,a", "sub"], ["      (a = 1, …, 8세)"]),
  eq(["CCR"], ["d,a", "sub"], [" = w × CCR"], ["동", "sub"], [" + (1 − w) × CCR"], ["구", "sub"], ["      w = 기준 아동 수 ÷ (기준 아동 수 + 1,000)"]),
  eq(["N̂"], ["d,0", "sub"], ["(t+12) = N"], ["d,0", "sub"], ["(t) × N"], ["구,0", "sub"], ["(t) ÷ N"], ["구,0", "sub"], ["(t−12)"]),
  p("d는 행정동(경계 보정 단위), a는 만 나이, t는 월이다. " +
    "그림 3에서 아이가 적은 동일수록 크게 흔들린다는 것을 확인해 작은 동을 구 평균 쪽으로 당겼고, 그림 4에서 입주로 인한 큰 급증이 일회성 사건임을 확인해 급변한 동을 따로 처리했다. " +
    "이렇게 그림으로 정한 설정의 방향 위에서, 구체적인 값은 과거 자료 검증으로 골랐다(표 2)."),
  table([2100, 3000, 4206],
    ["설정", "값", "근거"],
    [
      ["변화율을 구하는 기간", "최근 24개월", "12·24·36개월 가운데 검증 오차가 가장 작음"],
      ["구 평균 쪽으로 당기는 강도", "K = 1,000명", "2.1절 ①: 아이가 적은 동은 크게 흔들림. K를 0·200·1,000·5,000·무한대로 바꿔 검증해 선택"],
      ["급변 동 처리", "최근 3년 안에 석 달 사이 아동 수가 30% 넘게 변한 동은 구 평균 변화율만 적용", "2.1절 ②: 입주로 인한 급증은 일회성 사건. 기준을 10·15·20·30%로 바꿔 검증해 선택. 해당 13개 동"],
      ["0세", "구 전체 0세의 최근 1년 증감률 적용", "아직 태어나지 않은 아이라 비율로 추정. 출생 반등이 멈추는 ‘출생 정체’ 시나리오를 함께 계산"],
      ["월별 경로", "2026년 10월에서 12개월 뒤까지 직선으로 잇고, 2027년 11·12월은 같은 기울기로 연장", "가장 최근 자료에서 출발해 예산 기간(2027년 1~12월)을 채움"],
    ]),
  note("표 2. 예측 식의 설정과 근거 (계산: scripts/forecast_child_budget.py)"),

  h3("예측 정확도 검증"),
  p("2023년 1월부터 2025년 10월까지 각 달을 기준으로 그때까지의 자료만 써서 12개월 뒤를 예측하고, 실제 값(2024년 1월 ~ 2026년 10월)과 비교했다(표 3). " +
    "비교 대상은 ‘1년 뒤에도 지금과 같다’고 놓는 예측이다."),
  table([1700, 1300, 1600, 1500, 1300, 1906],
    ["단위", "비교 건수", "오차 중앙값", "오차 90분위", "치우침", "‘지금과 같다’ 예측 오차"],
    [
      ["행정동 (아동 100명 이상)", "14,153", "3.0%", "8.9%", "−0.3%", "8.1% (7.7% 과대)"],
      ["자치구", "850", "1.4%", "3.7%", "−1.1%", "6.9%"],
      ["서울 전체", "34", "1.5%", "2.3%", "−1.5%", "6.1%"],
    ], [AlignmentType.LEFT, R, R, R, R, R]),
  note("표 3. 12개월 뒤 0~8세 아동 수 예측의 오차 (2023~2025년 기준 검증)"),
  p("이 식의 오차는 행정동 3.0%, 자치구 1.4%로 ‘지금과 같다’ 예측의 절반 이하였다. ‘지금과 같다’ 예측은 아동이 줄던 시기에 7~8%를 항상 많게 잡아서, " +
    "이 방식으로 예산을 짜면 해마다 과다 편성이 된다. 남은 치우침(자치구 −1.1%)은 해마다 어딘가에서 생기는 새 입주를 식이 미리 알 수 없어서 생긴다. " +
    "이 검증 오차의 95% 분위수로 예측 범위를 정했다. 12개월 뒤 기준으로 행정동은 아동 수 규모에 따라 ±11~20%, 자치구는 ±5.6%이다."),

  h3("2027년 0~8세 아동 수 예측 결과"),
  p("서울의 0~8세 아동은 2026년 10월 393,921명에서 2027년 10월 397,226명으로 0.8% 늘어날 것으로 예측된다" +
    "(95% 범위 374,810 ~ 419,643명). 출생 반등이 멈춘다고 가정한 ‘출생 정체’ 시나리오에서는 389,575명으로 1.1% 줄어든다."),
  table([1500, 1300, 1300, 1300, 1300, 1300, 1306],
    ["구분", "0세", "1세", "2세", "3세", "4~6세", "7~8세"],
    [
      ["2026년 10월 실제", "49,818", "42,831", "38,311", "37,548", "126,261", "99,152"],
      ["2027년 10월 예측", "57,470", "49,598", "41,871", "37,603", "118,975", "91,709"],
      ["증감", "+15.4%", "+15.8%", "+9.3%", "+0.1%", "−5.8%", "−7.5%"],
    ], [AlignmentType.LEFT, R, R, R, R, R, R]),
  note("표 4. 서울 나이별 0~8세 아동 수 (2026년 10월 실제, 2027년 10월 예측)"),
  p("나이별로 보면 2024년부터 늘어난 출생이 한 살씩 올라가면서 0~2세는 9~16% 늘고, 출생이 적었던 해에 태어난 4~8세는 6~8% 줄어든다(표 4). " +
    "자치구별로는 25개 구 가운데 17곳에서 늘고 8곳에서 줄어든다(그림 5). 가장 많이 느는 곳은 동대문구(+5.5%), 성동구(+4.0%), 강서구(+2.6%)이고, " +
    "가장 많이 주는 곳은 도봉구(−2.3%), 양천구(−2.0%), 금천구(−1.6%)이다. " +
    "최근 입주로 아동이 급증한 13개 동(예: 동대문구 이문제1동 2,042 → 2,280명, 강동구 둔촌제1동 3,135 → 3,210명)은 " +
    "구 평균 변화율만 적용했으므로, 추가 입주가 예정되어 있다면 그 세대수만큼 더해야 한다."),
  ...figure("그림5_구별_0-8세_월별추이와_2027예측.png", 560,
    "그림 5. 자치구별 0~8세 아동 수 월별 추이와 2027년 예측 (2020년 1월 ~ 2027년 12월, 연한 점선 = 95% 범위)",
    "자료: 행정안전부 주민등록 인구통계 (2026년 10월 기준), 예측: 코호트 변화율법. Flourish로 작성"),

  // 2.3 예산
  h2("2.3 2027년 자치구별 아동지원 예산은 얼마인가"),
  p("세부 질문 (3)에 답하기 위해, 2.2절에서 예측한 월별·나이별 아동 수에 제도별 1인당 월 지급액을 곱해 자치구별로 합쳤다."),
  eq(["2027년 예산"], ["구", "sub"], [" = Σ"], ["월=1~12", "sub"], [" Σ"], ["a=0~8", "sub"], [" N̂"], ["구,a", "sub"], ["(월) × 월 단가(a)"]),
  table([2200, 2400, 2200, 2506],
    ["제도", "대상", "월 단가 (2026년 기준)", "비고"],
    [
      ["부모급여", "만 0세 (0~11개월)", "100만 원", "어린이집 이용 시 보육료 바우처로 지급"],
      ["부모급여", "만 1세 (12~23개월)", "50만 원", "어린이집 이용 시 현금 차액이 없을 수 있음"],
      ["아동수당", "만 0~8세 (만 9세 미만)", "10만 원", "2026년부터 대상 확대"],
    ], [AlignmentType.LEFT, AlignmentType.LEFT, R, AlignmentType.LEFT]),
  note("표 5. 예산 계산에 쓴 월 단가 (출처: 웹 정리 자료, 보건복지부·복지로 공식 기준으로 확인 필요)"),
  p("2027년 서울 전체 아동지원 예산은 1조 4,241억 원으로 추정된다(95% 범위 1조 2,656억 ~ 1조 5,826억 원). " +
    "이 가운데 부모급여가 9,486억 원(67%), 아동수당이 4,755억 원이다. 출생 정체 시나리오에서는 1조 3,526억 원으로 715억 원(5.0%) 적다. " +
    "95% 범위는 자치구 월 예산의 검증 오차(±11.1%)로 정했다."),
  ...figure("그림6_구별_2027_아동지원예산.png", 520,
    "그림 6. 2027년 자치구별 아동지원 예산 추정 (부모급여 + 아동수당, 단위: 억 원)",
    "자료: 행정안전부 주민등록 인구통계 (2026년 10월 기준), 예측: 코호트 변화율법, 단가: 2026년 기준. Flourish로 작성"),
  p("자치구별로는 송파구 1,125억 원, 강동구 941억 원, 강서구 905억 원, 강남구 839억 원, 서초구 732억 원 순으로 많고, " +
    "종로구 137억 원, 중구 170억 원, 금천구 263억 원 순으로 적다(그림 6). " +
    "예산 순위는 0~8세 아동 수 순위와 다르다. 강서구는 0~8세가 22,958명으로 강남구(26,123명)보다 적지만 0~1세가 많아 부모급여가 624억 원으로 더 많고, " +
    "예산도 강남구보다 66억 원 많다. 반대로 양천구는 0~8세가 18,222명으로 많은 편이지만 0~1세가 적어 예산은 524억 원으로 16위이다. " +
    "1인당 금액이 가장 큰 부모급여가 0~1세에 몰려 있어서, 예산은 전체 아동 수보다 ‘최근에 태어난 아이 수’에 더 크게 좌우된다."),

  h3("2.2·2.3의 결과 분석"),
  p("코호트 변화율법은 이미 태어난 아이들이 한 살씩 나이를 먹는 구조를 이용하기 때문에, 1년 뒤 0~8세 아동 수를 자치구 단위에서 1~2% 오차로 맞힐 수 있었다. " +
    "가장 불확실한 부분은 아직 태어나지 않은 0세이며, 출생 반등이 이어지는지에 따라 서울 예산이 715억 원까지 달라진다. " +
    "따라서 예산은 매달 공개되는 주민등록 0세 인구로 출생 추세를 갱신하면서 편성하고, 입주 예정 단지가 있는 동은 세대수를 따로 더하는 것이 바람직하다."),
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
