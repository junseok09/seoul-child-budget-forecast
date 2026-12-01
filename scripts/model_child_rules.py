"""보고서 2.1절의 두 규칙을 0~8세 아동 수로 다시 검정하고, Flourish 차트용 표를 만든다.

  ① 변동 크기의 규모 법칙  σ(N) = σ0 (N / 1,000)^(-β)   (N = 동의 0~8세 아동 수)
  ② 급변 크기의 멱법칙     Pr(|ΔN| ≥ x) ∝ x^(1-α)

입력: data/가공데이터_.../서울행정동_월별_1세단위_0-8세인구_경계보정_2015-01_2026-10.csv
출력: data/가공데이터_.../서울행정동_0-8세_변화규칙_검정결과.csv
      data/차트용_Flourish_.../그림3_0-8세_변동크기_규모법칙.csv
      data/차트용_Flourish_.../그림4_0-8세_한달아동증감크기_분포.csv
"""
from pathlib import Path

import numpy as np
import pandas as pd
from scipy import optimize, stats

ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / "data" / "가공데이터_출처_행정안전부_주민등록인구통계"
FLO = ROOT / "data" / "차트용_Flourish_출처_행정안전부_주민등록인구통계"
N_REF = 1000          # 규모 법칙 기준 아동 수
SEED = 20261116       # 부트스트랩 난수 시드 (같은 결과가 나오게 고정)


# 95% 구간: 자료를 다시 뽑아 계산을 1,000번 반복 (부트스트랩)
def boot_ci(x, f, n=1000, rng=None):
    rng = rng or np.random.default_rng(SEED)
    v = [f(x[rng.integers(0, len(x), len(x))]) for _ in range(n)]
    return np.percentile(v, [2.5, 97.5])


# 멱법칙 적합 (Clauset 외, 2009)과 로그정규·지수분포와의 비교 (Vuong, 1989)
def powerlaw_fit(x):
    x = np.sort(x.astype(float))
    best = None
    for xm in np.unique(np.quantile(x, np.linspace(0.5, 0.995, 80))):
        tail = x[x >= xm]
        n = len(tail)
        if n < 50:
            continue
        a = 1 + n / np.sum(np.log(tail / xm))
        ks = np.max(np.abs(np.arange(1, n + 1) / n - (1 - (tail / xm) ** (1 - a))))
        if best is None or ks < best[0]:
            best = (ks, xm, a)
    ks, xm, a = best
    tail = x[x >= xm]
    n = len(tail)
    lo, hi = boot_ci(tail, lambda s: 1 + len(s) / np.sum(np.log(s / xm)))
    pl = np.log(a - 1) - np.log(xm) - a * np.log(tail / xm)
    lt = np.log(tail)

    def nll(p):
        m, s = p[0], abs(p[1]) + 1e-9
        return -(stats.norm.logpdf(lt, m, s) - lt - stats.norm.logsf(np.log(xm), m, s)).sum()

    m, s = optimize.minimize(nll, [lt.mean(), lt.std()], method="Nelder-Mead").x
    ln = stats.norm.logpdf(lt, m, abs(s)) - lt - stats.norm.logsf(np.log(xm), m, abs(s))
    lam = 1 / np.mean(tail - xm)
    ex = np.log(lam) - lam * (tail - xm)

    def vuong(d):
        z = d.sum() / (np.sqrt(n) * d.std())
        return z, 2 * stats.norm.sf(abs(z))

    return dict(xmin=xm, alpha=a, lo=lo, hi=hi, ks=ks, n=n,
                vs_ln=vuong(pl - ln), vs_exp=vuong(pl - ex))


def load():
    l = pd.read_csv(DATA / "서울행정동_월별_1세단위_0-8세인구_경계보정_2015-01_2026-10.csv")
    return l.groupby(["자치구", "보정단위", "연월"])["인구수"].sum().unstack("연월")


def scaling(w):
    W = w.values.astype(float)
    W[W <= 0] = np.nan                       # 아동이 0명인 달은 로그를 구할 수 없어 뺀다
    L = np.log(W)
    G = np.diff(L, axis=1)
    ok = np.isfinite(G) & np.isfinite(L[:, :-1])
    df = pd.DataFrame({"s": L[:, :-1][ok], "g": G[ok]})
    df["bin"] = pd.qcut(df["s"], 10)
    agg = df.groupby("bin", observed=True).agg(
        s=("s", "mean"), mad=("g", lambda v: stats.median_abs_deviation(v, scale="normal")))
    r = stats.linregress(agg["s"], np.log(agg["mad"]))
    return agg, r


def main():
    w = load()
    agg, r = scaling(w)
    beta, half = -r.slope, 1.96 * r.stderr
    sig0 = np.exp(r.intercept + r.slope * np.log(N_REF))
    rows = [
        {"규칙": "① 변동 크기 규모 법칙 (0~8세)", "모수": "β (σ ∝ N^-β)", "추정값": beta,
         "95%하한": beta - half, "95%상한": beta + half, "적합도": f"R² {r.rvalue ** 2:.3f} (10개 규모 구간)"},
        {"규칙": "① 변동 크기 규모 법칙 (0~8세)", "모수": f"σ0: 아동 {N_REF:,}명일 때 월 변동 크기 (%)",
         "추정값": sig0 * 100, "95%하한": np.nan, "95%상한": np.nan, "적합도": ""},
    ]

    d = np.diff(w.values, axis=1)
    tails = {}
    for name, x in [("증가", d[d > 0]), ("감소", -d[d < 0])]:
        f = powerlaw_fit(x)
        tails[name] = (x, f)
        zl, pl = f["vs_ln"]
        ze, pe = f["vs_exp"]
        rows.append({"규칙": "② 급변 크기 멱법칙 (0~8세)",
                     "모수": f"α, 월간 {name} ≥ {f['xmin']:.0f}명 (꼬리 {f['n']:,}건, 전체 {len(x):,}건, 최대 {x.max():,.0f}명)",
                     "추정값": f["alpha"], "95%하한": f["lo"], "95%상한": f["hi"],
                     "적합도": f"KS {f['ks']:.3f}; 멱법칙 vs 로그정규 z={zl:.2f} p={pl:.2f}; vs 지수 z={ze:.1f} p={pe:.3f}"})
    out = pd.DataFrame(rows)
    for c in ["추정값", "95%하한", "95%상한"]:
        out[c] = out[c].astype(float).round(4)
    out.to_csv(DATA / "서울행정동_0-8세_변화규칙_검정결과.csv", index=False, encoding="utf-8-sig")

    # Flourish 그림 3 (Scatter용 긴 형식): 실제 10개 구간 + 적합선 작은 점 80개
    pop = np.exp(agg["s"].values)
    xs = np.logspace(np.log10(150), np.log10(4000), 80)
    fig3 = pd.concat([
        pd.DataFrame({"계열": "실제 (아동 수 10분위 구간)",
                      "이름": [f"{i + 1}분위" for i in range(len(pop))],
                      "동의_0-8세_아동수_명": pop.round().astype(int),
                      "월간변동크기(%)": (agg["mad"].values * 100).round(4), "점크기": 10}),
        pd.DataFrame({"계열": f"규모 법칙 σ ∝ N^-{beta:.2f}", "이름": "적합선",
                      "동의_0-8세_아동수_명": xs.round().astype(int),
                      "월간변동크기(%)": (np.exp(r.intercept + r.slope * np.log(xs)) * 100).round(4),
                      "점크기": 1}),
    ])
    fig3.to_csv(FLO / "그림3_0-8세_변동크기_규모법칙.csv", index=False, encoding="utf-8")

    # Flourish 그림 4 (산점도용 긴 형식): 실제 분포는 촘촘한 점, 멱법칙 적합은 점 40개
    parts = []
    for name, (x, f) in tails.items():
        s = np.sort(x)
        g = np.unique(np.round(np.logspace(0, np.log10(s.max()), 200)))
        ccdf = 1 - np.searchsorted(s, g, side="left") / len(s)
        parts.append(pd.DataFrame({"계열": f"월간 {name} (실제)", "증감크기_명": g.astype(int),
                                   "확률(%)": (ccdf * 100).round(5), "점크기": 2}))
        share = np.mean(x >= f["xmin"])
        gf = np.logspace(np.log10(f["xmin"]), np.log10(s.max()), 40)
        parts.append(pd.DataFrame({"계열": f"월간 {name} 멱법칙 적합 (α = {f['alpha']:.2f})",
                                   "증감크기_명": gf.round().astype(int),
                                   "확률(%)": (share * (gf / f["xmin"]) ** (1 - f["alpha"]) * 100).round(5),
                                   "점크기": 1}))
    fig4 = pd.concat(parts)
    fig4 = fig4[fig4["확률(%)"] > 0]
    fig4.to_csv(FLO / "그림4_0-8세_한달아동증감크기_분포.csv", index=False, encoding="utf-8")

    with pd.option_context("display.width", 250, "display.max_colwidth", 120):
        print(out.to_string(index=False))
    print(fig3.groupby("계열")["월간변동크기(%)"].agg(["min", "max", "size"]))
    print(fig4.groupby("계열").agg(n=("확률(%)", "size"), xmin=("증감크기_명", "min"),
                                  xmax=("증감크기_명", "max"), pmin=("확률(%)", "min")))


if __name__ == "__main__":
    main()
