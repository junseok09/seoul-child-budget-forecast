"""서울 행정동 0~8세 아동 수를 1년 앞까지 예측하고, 구 단위로 합쳐 2027년 아동지원 예산을 추정한다.

방법: 코호트 변화율법 (Hamilton-Perry). 올해 a-1세였던 아이들이 1년 뒤 a세가 될 때
남는 비율(전입·전출·사망을 모두 포함한 순변화율)을 최근 24개월 자료로 구해 곱한다.

  1~8세:  N[d,a](t+12) = N[d,a-1](t) × CCR[d,a]
          CCR[d,a] = w × CCR_동 + (1 - w) × CCR_구,   w = 기준아동수 / (기준아동수 + K)
          (최근 3년 안에 3개월 사이 30% 이상 급변한 동은 w = 0, 구 평균에서도 제외)
  0세:    N[d,0](t+12) = N[d,0](t) × (구 전체 0세(t) / 구 전체 0세(t-12))   (급변 동 제외)

입력
  data/원본데이터_행정안전부_주민등록인구통계/서울_자치구별_행정동_월별_1세단위_0-8세_2015-01_2026-10/*.csv
  data/정책입력값/아동지원_월단가표_2026.csv
출력 (가공데이터 폴더)
  서울행정동_월별_1세단위_0-8세인구_경계보정_2015-01_2026-10.csv
  서울행정동_0-8세_2027년10월_예측.csv
  서울구별_2027_아동지원예산_추정.csv
  서울_아동수예측모형_백테스트오차.csv
출력 (Flourish 차트용 폴더) 1_~5_*.csv
"""
from pathlib import Path

import numpy as np
import pandas as pd

from process_jumin_age_month import load
from process_seoul_dong_total import MERGES

ROOT = Path(__file__).resolve().parents[1]
RAW = (ROOT / "data" / "원본데이터_행정안전부_주민등록인구통계"
       / "서울_자치구별_행정동_월별_1세단위_0-8세_2015-01_2026-10")
OUT = ROOT / "data" / "가공데이터_출처_행정안전부_주민등록인구통계"
FLO = ROOT / "data" / "차트용_Flourish_출처_행정안전부_주민등록인구통계"
RATES = ROOT / "data" / "정책입력값" / "아동지원_월단가표_2026.csv"

AGES = 9            # 0~8세
WIN = 24            # 코호트 변화율을 구하는 최근 기간(개월)
K = 1000            # 동 변화율을 구 변화율 쪽으로 당기는 강도 (백테스트로 선택)
JUMP = 0.30         # 최근 3년 안에 3개월 사이 0~8세가 30% 이상 변한 동 = 일회성 입주·이주로 보고 구 평균 적용
BT_FROM, BT_TO = "2023-01", "2025-10"   # 백테스트 예측 시점 (12개월 뒤 2024-01 ~ 2026-10과 비교)
TARGET_YEAR = 2027
ENC = "utf-8-sig"


# ---------------------------------------------------------------- 자료
def load_children():
    df = pd.concat([load(p) for p in sorted(RAW.glob("*.csv"))], ignore_index=True)
    df = df[(df["행정기관코드"].str[5:] != "00000") & df["연령구간"].str.fullmatch(r"\d+세")]
    names = df["행정구역명"].str.split()
    df["자치구"] = names.str[1]
    dong = names.str[2]
    unit = dong.copy()
    for (gu, name), members in MERGES.items():
        unit[(df["자치구"] == gu) & dong.isin(members)] = name
    df["보정단위"] = unit
    df["나이"] = df["연령구간"].str[:-1].astype(int)
    long = (df.groupby(["연월", "자치구", "보정단위", "나이"])["인구수"].sum().reset_index())
    return long


def to_array(long):
    cols = sorted(long["연월"].unique())
    units = (long[["자치구", "보정단위"]].drop_duplicates()
             .sort_values(["자치구", "보정단위"]).reset_index(drop=True))
    key = {(g, u): i for i, (g, u) in enumerate(units.itertuples(index=False))}
    A = np.zeros((len(units), AGES, len(cols)))
    A[[key[(g, u)] for g, u in zip(long["자치구"], long["보정단위"])],
      long["나이"].values, [cols.index(c) for c in long["연월"]]] = long["인구수"].values
    return A, cols, units


# ---------------------------------------------------------------- 모형
def forecast(A, gu_of, o, age0="trend"):
    """시점 o의 자료만으로 o+12 시점의 0~8세를 예측 (units × ages)."""
    tau = np.arange(o - 12 - WIN + 1, o - 12 + 1)          # 목표가 o를 넘지 않도록
    num = A[:, 1:, tau + 12].sum(2)
    den = A[:, :-1, tau].sum(2)
    ccr_d = np.divide(num, den, out=np.ones_like(num), where=den > 0)
    flag = jump_flag(A, o)
    out = np.zeros(A.shape[:2])
    for g in np.unique(gu_of):
        m = gu_of == g
        ok = m & ~flag                                   # 급변 동은 구 평균 계산에서 뺀다
        ccr_g = num[ok].sum(0) / den[ok].sum(0)
        w = den[m] / (den[m] + K)
        w[flag[m]] = 0                                   # 급변 동은 구 평균 변화율만 적용
        out[m, 1:] = A[m, :-1, o] * (w * ccr_d[m] + (1 - w) * ccr_g)
        trend = A[ok, 0, o].sum() / A[ok, 0, o - 12].sum() if age0 == "trend" else 1.0
        out[m, 0] = A[m, 0, o] * trend
    return out


def jump_flag(A, o):
    """시점 o 이전 36개월 안에 3개월 사이 0~8세 합계가 JUMP 이상 변한 동"""
    tot = A[:, :, o - WIN - 12:o + 1].sum(1)
    change = np.abs(tot[:, 3:] / np.maximum(tot[:, :-3], 1) - 1)
    return change.max(1) >= JUMP


def monthly_budget(N, rates):
    """N: (..., 나이) 아동 수 -> 제도별 월 예산(원)"""
    out = {}
    for prog, g in rates.groupby("제도"):
        unit = np.zeros(AGES)
        for r in g.itertuples():
            unit[r.대상나이_시작:r.대상나이_끝 + 1] += r.월단가_원
        out[prog] = (N * unit).sum(-1)
    return out


def monthly_path(A, gu_of, cols, last):
    """N(h) = N(0) + (N̂(12) - N(0)) × h/12,  h = 1 ~ 14개월 (2026-11 ~ 2027-12)"""
    base = A[:, :, last]
    end = {"trend": forecast(A, gu_of, last), "flat": forecast(A, gu_of, last, age0="flat")}
    y, m = int(cols[last][:4]), int(cols[last][5:])
    paths = {"trend": {}, "flat": {}}
    H = {}
    for h in range(1, 12 * (TARGET_YEAR + 1 - y) - m + 1):
        mm = m + h
        label = f"{y + (mm - 1) // 12}-{(mm - 1) % 12 + 1:02d}"
        H[label] = h
        for k in paths:
            paths[k][label] = np.maximum(base + (end[k] - base) * h / 12, 0)
    return paths["trend"], paths["flat"], H


# ---------------------------------------------------------------- 백테스트
def backtest(A, cols, units, rates):
    gu_of = units["자치구"].values
    gus = sorted(set(gu_of))
    rows, dong_err = [], []
    for o in range(cols.index(BT_FROM), cols.index(BT_TO) + 1):
        f, obs = forecast(A, gu_of, o), A[:, :, o + 12]
        for lvl, groups in [("동", [(units.loc[i, "보정단위"], np.array([i])) for i in range(len(units))]),
                            ("구", [(g, np.where(gu_of == g)[0]) for g in gus]),
                            ("서울", [("서울", np.arange(len(units)))])]:
            for name, m in groups:
                fp, op = f[m].sum(0), obs[m].sum(0)
                fb, ob = monthly_budget(fp, rates), monthly_budget(op, rates)
                rows.append({
                    "예측시점": cols[o], "목표시점": cols[o + 12], "단위": lvl, "이름": name,
                    "실제_0-8세": op.sum(), "예측_0-8세": fp.sum(),
                    "실제_월예산": sum(ob.values()), "예측_월예산": sum(fb.values()),
                    "기준_0-8세": A[m, :, o].sum(),
                })
    bt = pd.DataFrame(rows)
    for c in ["0-8세", "월예산"]:
        bt[f"상대오차_{c}"] = (bt[f"예측_{c}"] - bt[f"실제_{c}"]) / bt[f"실제_{c}"].where(bt[f"실제_{c}"] > 0)
    bt["무변화예측_상대오차_0-8세"] = (bt["기준_0-8세"] - bt["실제_0-8세"]) / bt["실제_0-8세"].where(bt["실제_0-8세"] > 0)
    return bt


SIZE_BINS = [0, 500, 1000, 2000, np.inf]   # 0~8세 아동 수 기준
SIZE_LABELS = ["500명 미만", "500~1,000명", "1,000~2,000명", "2,000명 이상"]


def error_quantiles(bt):
    """수준별(동은 아동 규모 구간별) 절대 상대오차의 80%·95% 분위수 -> 예측 ± 구간"""
    q = {}
    d = bt[bt["단위"] == "동"].copy()
    d["규모"] = pd.cut(d["기준_0-8세"], SIZE_BINS, labels=SIZE_LABELS, right=False)
    for lab, g in d.groupby("규모", observed=True):
        q[("동", lab)] = g["상대오차_0-8세"].abs().quantile([0.8, 0.95]).values
    for lvl in ["구", "서울"]:
        g = bt[bt["단위"] == lvl]
        q[(lvl, "0-8세")] = g["상대오차_0-8세"].abs().quantile([0.8, 0.95]).values
        q[(lvl, "월예산")] = g["상대오차_월예산"].abs().quantile([0.8, 0.95]).values
    return q


def summarize_bt(bt):
    rows = []
    for lvl in ["동", "구", "서울"]:
        g = bt[bt["단위"] == lvl]
        if lvl == "동":
            g = g[g["실제_0-8세"] >= 100]
        e, n, b = g["상대오차_0-8세"], g["무변화예측_상대오차_0-8세"], g["상대오차_월예산"]
        rows.append({
            "단위": lvl, "비교건수": len(g),
            "0-8세_절대오차중앙값(%)": e.abs().median() * 100,
            "0-8세_절대오차90분위(%)": e.abs().quantile(0.9) * 100,
            "0-8세_치우침중앙값(%)": e.median() * 100,
            "무변화예측_절대오차중앙값(%)": n.abs().median() * 100,
            "무변화예측_치우침중앙값(%)": n.median() * 100,
            "월예산_절대오차중앙값(%)": b.abs().median() * 100,
            "월예산_절대오차90분위(%)": b.abs().quantile(0.9) * 100,
        })
    return pd.DataFrame(rows).round(2)


# ---------------------------------------------------------------- 2027 예측
def main():
    long = load_children()
    long.to_csv(OUT / "서울행정동_월별_1세단위_0-8세인구_경계보정_2015-01_2026-10.csv",
                index=False, encoding=ENC)
    A, cols, units = to_array(long)
    gu_of = units["자치구"].values
    rates = pd.read_csv(RATES)

    bt = backtest(A, cols, units, rates)
    bt.to_csv(OUT / "서울_아동수예측모형_백테스트오차.csv", index=False, encoding=ENC)
    summ = summarize_bt(bt)
    q = error_quantiles(bt)

    # 월별 예측 경로: 가장 최근 자료(2026-10)에서 12개월 뒤를 예측하고, 그 사이 달은
    # 한 달에 1/12씩 옮겨 간다고 보고 직선으로 잇는다 (나이별·동별). 2027-11, 12는 같은 기울기로 연장.
    last = len(cols) - 1
    F, Fflat, H = monthly_path(A, gu_of, cols, last)
    months = [f"{TARGET_YEAR}-{m:02d}" for m in range(1, 13)]
    oct27 = F[f"{TARGET_YEAR}-10"]

    # 동별 예측표
    base8 = A[:, :, last].sum(1)
    pred8 = oct27.sum(1)
    size = pd.cut(base8, SIZE_BINS, labels=SIZE_LABELS, right=False)
    half = np.array([q[("동", s)][1] for s in size])
    lo95, hi95 = pred8 * (1 - half), pred8 * (1 + half)
    flag = jump_flag(A, last)
    dong = units.copy()
    dong[f"0-8세_{cols[last]}_실제"] = base8.astype(int)
    dong[f"0-8세_{TARGET_YEAR}-10_예측"] = pred8.round().astype(int)
    dong["95%하한"] = lo95.round().astype(int)
    dong["95%상한"] = hi95.round().astype(int)
    dong["증감률(%)"] = ((pred8 / np.maximum(base8, 1) - 1) * 100).round(1)
    for a in range(AGES):
        dong[f"{a}세_예측"] = oct27[:, a].round().astype(int)
    dong["규모구간"] = size.astype(str)
    dong["비고"] = np.where(flag, "최근 3년 안에 아동 수 급변(입주·이주): 구 평균 변화율 적용, 추가 입주 일정 확인 필요", "")
    dong.to_csv(OUT / f"서울행정동_0-8세_{TARGET_YEAR}년10월_예측.csv", index=False, encoding=ENC)

    # 구별 2027 예산
    rows = []
    for g in sorted(set(gu_of)):
        m = gu_of == g
        yearly = {}
        for mo in months:
            for prog, v in monthly_budget(F[mo][m].sum(0), rates).items():
                yearly[prog] = yearly.get(prog, 0) + v
        total = sum(yearly.values())
        flat = sum(sum(monthly_budget(Fflat[mo][m].sum(0), rates).values()) for mo in months)
        qb = q[("구", "월예산")][1]
        rows.append({
            "자치구": g,
            f"0-8세_{cols[last]}_실제": int(A[m, :, last].sum()),
            f"0-8세_{TARGET_YEAR}-10_예측": int(round(oct27[m].sum())),
            **{f"{p}_억원": round(v / 1e8, 1) for p, v in yearly.items()},
            "합계_억원": round(total / 1e8, 1),
            "합계_95%하한_억원": round(total * (1 - qb) / 1e8, 1),
            "합계_95%상한_억원": round(total * (1 + qb) / 1e8, 1),
            "합계_출생정체시나리오_억원": round(flat / 1e8, 1),
        })
    budget = pd.DataFrame(rows).sort_values("합계_억원", ascending=False)
    budget.to_csv(OUT / f"서울구별_{TARGET_YEAR}_아동지원예산_추정.csv", index=False, encoding=ENC)

    flourish(A, cols, units, F, Fflat, H, oct27, dong, budget, q, last)

    with pd.option_context("display.width", 250):
        print(summ.to_string(index=False))
        print("\n2027 서울 합계(억원):", budget[[c for c in budget.columns if c.endswith("억원")]].sum().round(1).to_dict())
        print("서울 0-8세 2026-10 실제 %d -> 2027-10 예측 %d (출생정체 %d)" % (
            base8.sum(), pred8.sum(), Fflat[f"{TARGET_YEAR}-10"].sum()))
        print({k: np.round(v * 100, 1).tolist() for k, v in q.items()})
    summ.to_csv(OUT / "서울_아동수예측모형_백테스트요약.csv", index=False, encoding=ENC)


# ---------------------------------------------------------------- Flourish용 표
def flourish(A, cols, units, F, Fflat, H, oct27, dong, budget, q, last):
    FLO.mkdir(parents=True, exist_ok=True)
    enc = "utf-8"   # Flourish 업로드용: BOM 없는 UTF-8

    # 1 서울 0~8세 월별 추이 + 2027 예측 (라인 차트)
    s8 = A.sum((0, 1))
    qs = q[("구", "0-8세")][1]   # 서울 백테스트는 34건뿐이라 더 넓은 구 단위 오차폭을 보수적으로 사용
    keys = ["예측", "예측_95%하한", "예측_95%상한", "예측_출생정체"]
    rows = [{"날짜": f"{c}-01", "실제": int(v), **{k: "" for k in keys}} for c, v in zip(cols, s8)]
    rows[-1].update({k: int(s8[-1]) for k in keys})
    for m, f in F.items():
        v = f.sum()
        w = qs * H[m] / 12        # 오차 범위는 예측 기간에 비례해 넓어진다 (12개월 뒤 = 백테스트 95%)
        rows.append({"날짜": f"{m}-01", "실제": "", "예측": int(round(v)),
                     "예측_95%하한": int(round(v * (1 - w))), "예측_95%상한": int(round(v * (1 + w))),
                     "예측_출생정체": int(round(Fflat[m].sum()))})
    pd.DataFrame(rows).to_csv(FLO / "1_서울_0-8세_월별추이와_2027예측_라인차트.csv", index=False, encoding=enc)

    # 14 보고서 그림 5: 자치구별 0~8세 월별 실제 + 2027 예측 (구별 작은 그래프, 긴 형식)
    gu_all = units["자치구"].values
    qg = q[("구", "0-8세")][1]
    start = cols.index("2020-01")
    rows14 = []
    for g in sorted(set(gu_all)):
        m = gu_all == g
        act = A[m].sum((0, 1))
        for k in range(start, len(cols)):
            r = {"날짜": f"{cols[k]}-01", "자치구": g, "실제": int(act[k]),
                 "예측": "", "예측_95%하한": "", "예측_95%상한": "", "예측_출생정체": ""}
            if k == len(cols) - 1:           # 실제와 예측을 잇는 연결점
                r.update({"예측": int(act[k]), "예측_95%하한": int(act[k]),
                          "예측_95%상한": int(act[k]), "예측_출생정체": int(act[k])})
            rows14.append(r)
        for mo, f in F.items():
            v = f[m].sum()
            wdt = qg * H[mo] / 12
            rows14.append({"날짜": f"{mo}-01", "자치구": g, "실제": "", "예측": int(round(v)),
                           "예측_95%하한": int(round(v * (1 - wdt))), "예측_95%상한": int(round(v * (1 + wdt))),
                           "예측_출생정체": int(round(Fflat[mo][m].sum()))})
    pd.DataFrame(rows14).to_csv(FLO / "14_구별_0-8세_월별추이와_2027예측_긴형식.csv", index=False, encoding=enc)
    # 14b 산점도(Grid scatter) 템플릿용: 계열 열 하나로 실제/예측/범위/시나리오 구분
    t14 = pd.DataFrame(rows14).melt(id_vars=["날짜", "자치구"], var_name="계열", value_name="아동수_명")
    t14 = t14[t14["아동수_명"] != ""].copy()
    t14["계열"] = t14["계열"].replace({"예측_95%하한": "95% 범위 하한", "예측_95%상한": "95% 범위 상한",
                                     "예측_출생정체": "출생 정체 시나리오"})
    t14["점크기"] = t14["계열"].map({"실제": 3, "예측": 3}).fillna(1).astype(int)
    order = {"실제": 0, "예측": 1, "95% 범위 하한": 2, "95% 범위 상한": 3, "출생 정체 시나리오": 4}
    t14 = t14.sort_values(["자치구", "계열", "날짜"], key=lambda c: c.map(order) if c.name == "계열" else c)
    t14.to_csv(FLO / "14b_구별_0-8세_월별추이와_2027예측_산점도용.csv", index=False, encoding=enc)
    # 14c 같은 표를 구마다 2026-10 = 100인 지수로 (모든 구를 같은 y축에서 비교)
    base = t14[(t14["계열"] == "실제") & (t14["날짜"] == f"{cols[-1]}-01")].set_index("자치구")["아동수_명"]
    t14c = t14.copy()
    t14c["지수(2026년10월=100)"] = (t14c["아동수_명"].astype(float) / t14c["자치구"].map(base) * 100).round(2)
    t14c = t14c[["날짜", "자치구", "계열", "지수(2026년10월=100)", "아동수_명", "점크기"]]
    t14c.to_csv(FLO / "14c_구별_0-8세_월별추이와_2027예측_지수_산점도용.csv", index=False, encoding=enc)

    # 6 보고서 1장: 서울 0세·0~8세 월별 추이 2015-01 ~ 최신 (라인 차트)
    s0 = A[:, 0, :].sum(0)
    lo = int(np.argmin(s0))
    t = pd.DataFrame({
        "날짜": [f"{c}-01" for c in cols],
        "0세_명": s0.astype(int),
        "0-8세_명": s8.astype(int),
        "0세_지수(2015-01=100)": (s0 / s0[0] * 100).round(1),
        "0-8세_지수(2015-01=100)": (s8 / s8[0] * 100).round(1),
        "표시": ["" for _ in cols],
    })
    t.loc[0, "표시"] = f"2015년 1월 0세 {int(s0[0]):,}명"
    t.loc[lo, "표시"] = f"최저 {cols[lo][:4]}년 {int(cols[lo][5:])}월 {int(s0[lo]):,}명"
    t.loc[len(cols) - 1, "표시"] = f"{cols[-1][:4]}년 {int(cols[-1][5:])}월 {int(s0[-1]):,}명"
    t.to_csv(FLO / "6_서울_0세_0-8세_월별추이_2015-2026_라인차트.csv", index=False, encoding=enc)

    # 7~9 같은 추이를 자치구별로 (구 개수만큼 작은 그래프: small multiples)
    gu_of = units["자치구"].values
    gus = sorted(set(gu_of))                        # 가나다순 = 그래프 배치 순서
    dates = [f"{c}-01" for c in cols]
    g0 = {g: A[gu_of == g, 0, :].sum(0) for g in gus}
    g8 = {g: A[gu_of == g].sum((0, 1)) for g in gus}
    pd.DataFrame({"날짜": dates, **{g: g0[g].astype(int) for g in gus}}).to_csv(
        FLO / "7_구별_0세_월별추이_2015-2026_라인차트.csv", index=False, encoding=enc)
    pd.DataFrame({"날짜": dates, **{g: g8[g].astype(int) for g in gus}}).to_csv(
        FLO / "8_구별_0-8세_월별추이_2015-2026_라인차트.csv", index=False, encoding=enc)
    pd.concat([pd.DataFrame({
        "날짜": dates, "자치구": g,
        "0세_명": g0[g].astype(int), "0-8세_명": g8[g].astype(int),
        "0세_지수(2015-01=100)": (g0[g] / g0[g][0] * 100).round(1),
        "0-8세_지수(2015-01=100)": (g8[g] / g8[g][0] * 100).round(1),
    }) for g in gus]).to_csv(FLO / "9_구별_0세_0-8세_월별추이_2015-2026_긴형식.csv", index=False, encoding=enc)

    # 2 구별 2027 예산 (누적 가로 막대)
    b = budget[["자치구", "부모급여_억원", "아동수당_억원", "합계_억원",
                "합계_95%하한_억원", "합계_95%상한_억원", "합계_출생정체시나리오_억원"]]
    b.to_csv(FLO / "2_구별_2027_아동지원예산_막대차트.csv", index=False, encoding=enc)

    # 3 구별 0~8세 2026 -> 2027 변화 (화살표/덤벨 또는 막대)
    c = budget[["자치구", f"0-8세_{cols[last]}_실제", f"0-8세_{TARGET_YEAR}-10_예측"]].copy()
    c.columns = ["자치구", "2026년10월_실제", "2027년10월_예측"]
    c["증감"] = c["2027년10월_예측"] - c["2026년10월_실제"]
    c["증감률(%)"] = (c["증감"] / c["2026년10월_실제"] * 100).round(1)
    c.sort_values("증감률(%)").to_csv(FLO / "3_구별_0-8세_2026대비2027_변화.csv", index=False, encoding=enc)

    # 4 서울 나이별 2026 vs 2027 (묶은 세로 막대)
    pd.DataFrame({
        "나이": [f"{a}세" for a in range(AGES)],
        "2026년10월_실제": A[:, :, last].sum(0).astype(int),
        "2027년10월_예측": oct27.sum(0).round().astype(int),
    }).to_csv(FLO / "4_서울_나이별_아동수_2026_2027_막대차트.csv", index=False, encoding=enc)

    # 5 동별 예측표 (표 차트)
    d = dong[["자치구", "보정단위", f"0-8세_{cols[last]}_실제", f"0-8세_{TARGET_YEAR}-10_예측",
              "95%하한", "95%상한", "증감률(%)", "비고"]].copy()
    d.columns = ["자치구", "행정동", "2026년10월_실제", "2027년10월_예측", "95%하한", "95%상한",
                 "증감률(%)", "비고"]
    d.to_csv(FLO / "5_동별_0-8세_2027예측_표.csv", index=False, encoding=enc)


if __name__ == "__main__":
    main()
