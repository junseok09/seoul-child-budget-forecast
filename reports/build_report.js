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

const R = AlignmentType.RIGHT;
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
