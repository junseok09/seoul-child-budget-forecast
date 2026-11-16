"""서울 행정동 인구 변화에 '간단한 규칙'이 있는지 검정하고, 있으면 식과 오차로 나타낸다.

입력: data/가공데이터_출처_행정안전부_주민등록인구통계/서울행정동_월별총인구_경계보정_2015-01_2026-10.csv
      data/가공데이터_출처_행정안전부_주민등록인구통계/서울행정동_3개월급변지점_2015-01_2026-10.csv
출력: data/가공데이터_출처_행정안전부_주민등록인구통계/서울행정동_인구변화규칙_검정결과.csv
      docs/figures/seoul_dong_rules.png

검정하는 규칙
  1. 서울 전체 추세        ln P(t) = a + b t + c t^2
  2. 지브라 법칙           성장률이 인구 규모와 무관한가
  3. 변동 크기의 규모 법칙  σ(P) = σ0 (P / 20,000)^(-β)
  4. 순위-규모(지프) 법칙   P(r) = C r^(-q)  (프랙털 도시 가설)
  5. 급변 크기 분포         Pr(|ΔP| ≥ x) ∝ x^(1-α)  (멱법칙 = 척도 불변 / 프랙털 성질)
  6. 카오스(결정론적 비선형) 심플렉스·S-map 예측력 비교 (Sugihara & May 1990; Sugihara 1994)
  7. 인구 이동 파급         급변 동의 증감 1명당 같은 구 나머지 동의 초과 증감
  8. 통합 예측 모형         g(t+1) = μ + φ (g(t) − μ) + σ(P) ε,  2023-01 이후로 검증
"""
from pathlib import Path

import matplotlib
import matplotlib.pyplot as plt
import numpy as np
import pandas as pd
from scipy import optimize, stats

matplotlib.use("Agg")
ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / "data" / "가공데이터_출처_행정안전부_주민등록인구통계"
FIG = ROOT / "docs" / "figures"
FLO = ROOT / "data" / "차트용_Flourish_출처_행정안전부_주민등록인구통계"
SEED = 20261116
P_REF = 20000          # 규모 법칙 기준 인구
TRAIN_END = "2022-12"  # 통합 모형 학습 마지막 달
results: list[dict] = []


def add(rule, param, est, lo=np.nan, hi=np.nan, fit="", verdict=""):
    results.append({"규칙": rule, "모수": param, "추정값": est, "95%하한": lo, "95%상한": hi,
                    "적합도": fit, "판정": verdict})


def boot_ci(x, f, n=1000, rng=None):
    rng = rng or np.random.default_rng(SEED)
    v = [f(x[rng.integers(0, len(x), len(x))]) for _ in range(n)]
    return np.percentile(v, [2.5, 97.5])


def robust_z(row):
    med = np.median(row)
    s = stats.median_abs_deviation(row, scale="normal") + 1e-12
    return np.clip((row - med) / s, -5, 5)


# ---------------------------------------------------------------- 데이터
u = pd.read_csv(DATA / "서울행정동_월별총인구_경계보정_2015-01_2026-10.csv")
w = u.pivot_table(index=["자치구", "보정단위"], columns="연월", values="인구수")
cols = list(w.columns)
L = np.log(w.values)
G = np.diff(L, axis=1)                # 월간 로그 성장률 (422 x 141)
t = np.arange(len(cols)) / 12         # 2015-01부터 연 단위


# ---------------------------------------------------------------- 1. 서울 전체 추세
def rule1():
    y = np.log(w.sum().values)
    tr = cols.index(TRAIN_END) + 1
    c = np.polyfit(t, y, 2)
    res = y - np.polyval(c, t)
    # 잔차가 강하게 자기상관 -> 블록 부트스트랩(12개월)으로 신뢰구간
    rng = np.random.default_rng(SEED)
    fit = np.polyval(c, t)
    bs = []
    for _ in range(1000):
        starts = rng.integers(0, len(res) - 12, len(res) // 12 + 1)
        r = np.concatenate([res[s:s + 12] for s in starts])[:len(res)]
        bs.append(np.polyfit(t, fit + r, 2))
    bs = np.array(bs)
    slope_now = lambda cc: (cc[1] + 2 * cc[0] * t[-1]) * 100   # 2026-10 시점 연간 변화율(%)
    slope_0 = lambda cc: cc[1] * 100
    sl = [slope_now(b) for b in bs]
    s0 = [slope_0(b) for b in bs]
    # 표본 밖 검증: 2022-12까지로 맞춘 식으로 2026-10 예측
    co = np.polyfit(t[:tr], y[:tr], 2)
    oos = (y[-1] - np.polyval(co, t[-1])) * 100
    add("1 서울 전체 추세", "연간 변화율 2015-01 (%)", slope_0(c), *np.percentile(s0, [2.5, 97.5]),
        f"RMSE {res.std() * 100:.2f}%", "감소가 점점 느려짐")
    add("1 서울 전체 추세", "연간 변화율 2026-10 (%)", slope_now(c), *np.percentile(sl, [2.5, 97.5]),
        f"표본밖(2022-12까지 학습) 2026-10 오차 {oos:+.2f}%", "")


# ---------------------------------------------------------------- 2. 지브라 법칙
def rule2():
    g12 = (L[:, 12:] - L[:, :-12])[:, ::12].ravel()
    sz = L[:, :-12][:, ::12].ravel()
    r = stats.linregress(sz, g12)
    rho = stats.spearmanr(sz, g12).statistic
    add("2 지브라 법칙", "12개월 성장률 ~ ln(인구) 기울기", r.slope,
        r.slope - 1.96 * r.stderr, r.slope + 1.96 * r.stderr,
        f"R² {r.rvalue ** 2:.3f}, 스피어만 {rho:.2f}", "대체로 성립: 규모가 성장률을 1%도 설명 못 함")


# ---------------------------------------------------------------- 3. 변동 크기의 규모 법칙
def rule3():
    df = pd.DataFrame({"s": L[:, :-1].ravel(), "g": G.ravel()})
    df["bin"] = pd.qcut(df["s"], 10)
    agg = df.groupby("bin", observed=True).agg(
        s=("s", "mean"), mad=("g", lambda v: stats.median_abs_deviation(v, scale="normal")))
    r = stats.linregress(agg["s"], np.log(agg["mad"]))
    sig0 = np.exp(r.intercept + r.slope * np.log(P_REF))
    add("3 변동 크기 규모 법칙", "β (σ ∝ P^-β)", -r.slope,
        -r.slope - 1.96 * r.stderr, -r.slope + 1.96 * r.stderr,
        f"R² {r.rvalue ** 2:.3f} (10개 규모 구간)", "성립")
    add("3 변동 크기 규모 법칙", "σ0: 인구 2만 명일 때 월 변동 크기 (%)", sig0 * 100, fit="", verdict="")
    return agg, r


# ---------------------------------------------------------------- 4. 순위-규모(지프)
def rule4():
    for col in [cols[0], cols[-1]]:
        p = np.sort(w[col].values)[::-1]
        rk = np.arange(1, len(p) + 1)
        r = stats.linregress(np.log(rk), np.log(p))
        add("4 순위-규모(지프) 법칙", f"q ({col})", -r.slope,
            -r.slope - 1.96 * r.stderr, -r.slope + 1.96 * r.stderr,
            f"R² {r.rvalue ** 2:.2f}, 변동계수 {p.std() / p.mean():.2f}",
            "성립 안 함 (지프라면 q≈1, R²≈1)")


# ---------------------------------------------------------------- 5. 급변 크기 분포 (멱법칙)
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


def rule5():
    d = np.diff(w.values, axis=1)
    out = {}
    for name, x in [("증가", d[d > 0]), ("감소", -d[d < 0])]:
        f = powerlaw_fit(x)
        out[name] = (x, f)
        zl, pl_ = f["vs_ln"]
        ze, pe = f["vs_exp"]
        add("5 급변 크기 멱법칙", f"α, 월간 {name} ≥ {f['xmin']:.0f}명 (꼬리 {f['n']:,}건)",
            f["alpha"], f["lo"], f["hi"],
            f"KS {f['ks']:.3f}; 멱법칙 vs 로그정규 z={zl:.2f} p={pl_:.2f}; vs 지수 z={ze:.1f}",
            "두꺼운 꼬리 성립, 멱법칙과 로그정규는 구별 안 됨")
    return out


# ---------------------------------------------------------------- 6. 카오스 검정
def emb(x, i, E):
    return x[i - E + 1:i + 1][::-1]


def simplex(x, E):
    half = len(x) // 2
    lib = range(E - 1, half - 1)
    Lb = np.array([emb(x, i, E) for i in lib])
    Lt = np.array([x[i + 1] for i in lib])
    pr, ob = [], []
    for i in range(half + E - 1, len(x) - 1):
        dist = np.sqrt(((Lb - emb(x, i, E)) ** 2).sum(1))
        k = np.argsort(dist)[:E + 1]
        wt = np.exp(-dist[k] / max(dist[k[0]], 1e-12))
        pr.append((wt * Lt[k]).sum() / wt.sum())
        ob.append(x[i + 1])
    return np.corrcoef(pr, ob)[0, 1]


def smap(x, E, theta):
    half = len(x) // 2
    lib = range(E - 1, half - 1)
    Lb = np.array([emb(x, i, E) for i in lib])
    Lt = np.array([x[i + 1] for i in lib])
    X = np.c_[np.ones(len(Lb)), Lb]
    pr, ob = [], []
    for i in range(half + E - 1, len(x) - 1):
        v = emb(x, i, E)
        dist = np.sqrt(((Lb - v) ** 2).sum(1))
        wt = np.exp(-theta * dist / dist.mean())
        c = np.linalg.lstsq(X * wt[:, None], Lt * wt, rcond=None)[0]
        pr.append(c @ np.r_[1, v])
        ob.append(x[i + 1])
    return np.corrcoef(pr, ob)[0, 1]


def rule6():
    rng = np.random.default_rng(SEED)
    Z = [robust_z(row) for row in G]
    best_e, best = None, -1
    for E in range(1, 7):
        m = np.nanmedian([simplex(z, E) for z in Z])
        add("6 카오스 검정", f"심플렉스 예측 상관 ρ, 차원 E={E}", m, fit="단위 422개 중앙값",
            verdict="")
        if m > best:
            best_e, best = E, m
    sur = np.nanmedian([simplex(rng.permutation(z), best_e) for z in Z])
    add("6 카오스 검정", f"순서를 섞은 대조군 ρ (E={best_e})", sur, verdict="")
    th = {}
    for theta in [0, 2, 4]:
        th[theta] = np.array([smap(z, 2, theta) for z in Z])
        add("6 카오스 검정", f"S-map 예측 상관 ρ, 비선형도 θ={theta}", np.nanmedian(th[theta]),
            fit="θ=0은 선형 모형", verdict="")
    better = np.mean(th[4] - th[0] > 0.05)
    add("6 카오스 검정", "비선형(θ=4)이 선형보다 0.05 이상 나은 단위 비율", better,
        fit=f"선형이 더 나은 단위 {np.mean(th[4] - th[0] < -0.05):.2f}",
        verdict="저차원 카오스 증거 없음: 선형 + 잡음 + 급변으로 설명됨")


# ---------------------------------------------------------------- 7. 인구 이동 파급
def rule7():
    ev = pd.read_csv(DATA / "서울행정동_3개월급변지점_2015-01_2026-10.csv")
    gu = w.groupby(level=0).sum()
    rows = []
    for _, e in ev.iterrows():
        i0 = cols.index(e["구간시작"]) - 3
        i1 = cols.index(e["구간끝"])
        if i0 < 24:
            continue
        unit = w.loc[(e["자치구"], e["보정단위"])]
        rest = gu.loc[e["자치구"]] - unit

        def excess(s):  # 직전 24개월 추세를 뺀 초과 증감
            return (s.iloc[i1] - s.iloc[i0]) - (s.iloc[i0] - s.iloc[i0 - 24]) / 24 * (i1 - i0)

        rows.append({"방향": e["방향"], "du": unit.iloc[i1] - unit.iloc[i0], "dg": excess(rest)})
    d = pd.DataFrame(rows)
    rng = np.random.default_rng(SEED)
    for k, g in d.groupby("방향"):
        r = stats.linregress(g["du"], g["dg"])
        bs = []
        for _ in range(1000):
            s = g.iloc[rng.integers(0, len(g), len(g))]
            bs.append(np.polyfit(s["du"], s["dg"], 1)[0])
        lo, hi = np.percentile(bs, [2.5, 97.5])
        verdict = ("같은 구 안 이동이 주된 경로" if k == "감소"
                   else "같은 구에서 온다는 증거 없음 (서울 밖 또는 넓게 분산)")
        add("7 인구 이동 파급", f"k: 급{k} 1명당 같은 구 나머지 동 초과 증감 ({len(g)}건)",
            r.slope, lo, hi, f"R² {r.rvalue ** 2:.2f}", verdict)


# ---------------------------------------------------------------- 8. 통합 예측 모형
def rule8(beta):
    tr = cols.index(TRAIN_END)
    Gt = G[:, :tr]
    mu = np.median(Gt[:, -36:], axis=1)
    D = Gt - mu[:, None]
    s = stats.median_abs_deviation(D, axis=1, scale="normal")[:, None] + 1e-9
    Z = np.clip(D / s, -5, 5)
    phi = np.sum(Z[:, 1:] * Z[:, :-1]) / np.sum(Z[:, :-1] ** 2)
    rng = np.random.default_rng(SEED)
    bs = []
    for _ in range(500):
        idx = rng.integers(0, len(Z), len(Z))
        zz = Z[idx]
        bs.append(np.sum(zz[:, 1:] * zz[:, :-1]) / np.sum(zz[:, :-1] ** 2))
    add("8 통합 예측 모형", "φ (성장률 지속성, 월)", phi, *np.percentile(bs, [2.5, 97.5]),
        "2015-01~2022-12 학습", "")
    add("8 통합 예측 모형", "μ 중앙값 (월 성장률 %)", np.median(mu) * 100,
        *np.percentile(mu * 100, [2.5, 97.5]), "단위마다 다름 (범위는 단위 간 분포)", "")
    last = np.clip(D[:, -1], -5 * s[:, 0], 5 * s[:, 0])
    for h in [12, 24, 46]:
        f = L[:, tr] + mu * h + sum(phi ** k for k in range(1, h + 1)) * last
        err = L[:, tr + h] - f
        naive = L[:, tr + h] - L[:, tr]
        cal = []
        for o in range(36, tr - h):
            m = np.median(G[:, o - 36:o], axis=1)
            cal.append((L[:, o + h] - (L[:, o] + m * h)) / (np.exp(L[:, o]) / P_REF) ** -beta)
        cal = np.concatenate(cal)
        q = np.quantile(cal, [0.025, 0.1, 0.9, 0.975])
        sc = (np.exp(L[:, tr]) / P_REF) ** -beta
        c80 = np.mean((err >= q[1] * sc) & (err <= q[2] * sc))
        c95 = np.mean((err >= q[0] * sc) & (err <= q[3] * sc))
        add("8 통합 예측 모형", f"{h}개월 뒤 절대오차 중앙값 (%)", np.median(np.abs(err)) * 100,
            fit=(f"상위10% 오차 {np.percentile(np.abs(err), 90) * 100:.1f}%, "
                 f"'변화없음' 예측 {np.median(np.abs(naive)) * 100:.2f}%, "
                 f"80%구간 적중 {c80:.2f}, 95%구간 적중 {c95:.2f}, "
                 f"인구 2만 동 95%구간 ±{(q[3] - q[0]) / 2 * 100:.1f}%"),
            verdict="")


def figure(agg, r3, tails):
    plt.rcParams.update({"font.family": "WenQuanYi Zen Hei", "axes.unicode_minus": False,
                         "font.size": 10})
    surface, ink, ink2, grid = "#fcfcfb", "#0b0b0b", "#52514e", "#e4e3df"
    up, down = "#2a78d6", "#eb6834"
    fig, axes = plt.subplots(1, 2, figsize=(12, 5.2), dpi=200, facecolor=surface)
    for ax in axes:
        ax.set_facecolor(surface)
        for s in ("top", "right"):
            ax.spines[s].set_visible(False)
        for s in ("left", "bottom"):
            ax.spines[s].set_color(grid)
        ax.tick_params(colors=ink2, length=0)
        ax.grid(color=grid, linewidth=0.6, which="major")
        ax.set_axisbelow(True)

    ax = axes[0]
    pop = np.exp(agg["s"].values)
    ax.scatter(pop, agg["mad"] * 100, s=46, color=up, edgecolor=surface, linewidth=2, zorder=3)
    xs = np.linspace(pop.min() * 0.9, pop.max() * 1.1, 100)
    ax.plot(xs, np.exp(r3.intercept + r3.slope * np.log(xs)) * 100, color=ink2, linewidth=1.2)
    ax.set_xscale("log")
    ax.set_yscale("log")
    fmt = matplotlib.ticker.FuncFormatter
    ax.xaxis.set_major_formatter(fmt(lambda v, _: f"{v / 1e4:g}만" if v >= 1e4 else f"{v / 1e3:g}천"))
    ax.xaxis.set_minor_formatter(matplotlib.ticker.NullFormatter())
    ax.set_xticks([6000, 10000, 20000, 30000, 40000])
    ax.yaxis.set_major_formatter(fmt(lambda v, _: f"{v:.2f}%"))
    ax.yaxis.set_minor_formatter(fmt(lambda v, _: f"{v:.2f}%"))
    ax.set_xlabel("행정동 인구 (명, 로그 눈금)", color=ink2)
    ax.set_ylabel("월간 변동 크기 (%, 로그 눈금)", color=ink2)
    ax.set_title(f"작은 동일수록 크게 흔들린다: σ ∝ P^-{-r3.slope:.2f}", loc="left",
                 fontsize=11.5, fontweight="bold", color=ink)
    ax.annotate(f"R² {r3.rvalue ** 2:.2f}\n점 = 인구 규모 10분위 구간", (0.98, 0.95),
                xycoords="axes fraction", ha="right", va="top", fontsize=9, color=ink2)

    ax = axes[1]
    fmt = matplotlib.ticker.FuncFormatter
    for (name, (x, f)), c in zip(tails.items(), [up, down]):
        xs = np.sort(x)
        ccdf = 1 - np.arange(len(xs)) / len(xs)
        ax.plot(xs, ccdf, color=c, linewidth=2, label=f"월간 {name}")
        tx = np.logspace(np.log10(f["xmin"]), np.log10(xs.max()), 50)
        share = np.mean(x >= f["xmin"])
        ax.plot(tx, share * (tx / f["xmin"]) ** (1 - f["alpha"]), color=c, linewidth=1,
                linestyle="--")
        ax.annotate(f"{name}: α = {f['alpha']:.2f}", (tx[-15], share * (tx[-15] / f["xmin"]) ** (1 - f["alpha"])),
                    xytext=(8, 8) if name == "증가" else (-110, -6), textcoords="offset points",
                    fontsize=9, color=ink)
    ax.set_xscale("log")
    ax.set_yscale("log")
    ax.xaxis.set_major_formatter(fmt(lambda v, _: f"{v:,.0f}"))
    ax.yaxis.set_major_formatter(fmt(lambda v, _: f"{v * 100:g}%"))
    ax.set_xlabel("한 달 인구 증감 크기 (명, 로그 눈금)", color=ink2)
    ax.set_ylabel("이 크기 이상일 확률 (로그 눈금)", color=ink2)
    ax.set_title("급변 크기에는 '보통 크기'가 없다 (두꺼운 꼬리)", loc="left",
                 fontsize=11.5, fontweight="bold", color=ink)
    ax.legend(frameon=False, fontsize=9, labelcolor=ink, loc="lower left")
    ax.annotate("점선 = 멱법칙 적합", (0.98, 0.95), xycoords="axes fraction", ha="right",
                va="top", fontsize=9, color=ink2)
    fig.text(0.01, 0.01, "자료: 행정안전부 주민등록 인구통계, 서울 행정동 422개 보정 단위 × 141개월 (2015-02~2026-10)",
             fontsize=8, color=ink2)
    fig.tight_layout(rect=(0, 0.03, 1, 1))
    fig.savefig(FIG / "seoul_dong_rules.png", facecolor=surface)
    plt.close(fig)


def flourish_tables(agg, r3, tails):
    """그림 3을 Flourish로 다시 그리기 위한 표 (BOM 없는 UTF-8)"""
    FLO.mkdir(parents=True, exist_ok=True)
    # 왼쪽: 인구 규모 10분위 구간별 월간 변동 크기 + 규모 법칙 적합선
    pop = np.exp(agg["s"].values)
    left = pd.DataFrame({
        "규모구간": [f"{i + 1}분위" for i in range(len(pop))],
        "평균인구_명": pop.round().astype(int),
        "월간변동크기_실제(%)": (agg["mad"].values * 100).round(4),
        "규모법칙_적합선(%)": (np.exp(r3.intercept + r3.slope * np.log(pop)) * 100).round(4),
    })
    left.to_csv(FLO / "10_그림3왼쪽_변동크기_규모법칙.csv", index=False, encoding="utf-8")
    # 산점도 템플릿용 긴 형식: Y 열 하나 + 계열 열. 적합선은 작은 점 80개를 촘촘히 찍어 선처럼 보이게 한다.
    xs = np.logspace(np.log10(5000), np.log10(50000), 80)
    long = pd.concat([
        pd.DataFrame({"계열": "실제 (인구 규모 10분위 구간)", "이름": left["규모구간"],
                      "평균인구_명": left["평균인구_명"], "월간변동크기(%)": left["월간변동크기_실제(%)"],
                      "점크기": 10}),
        pd.DataFrame({"계열": "규모 법칙 σ ∝ P^-0.38", "이름": "적합선",
                      "평균인구_명": xs.round().astype(int),
                      "월간변동크기(%)": (np.exp(r3.intercept + r3.slope * np.log(xs)) * 100).round(4),
                      "점크기": 1}),
    ])
    long.to_csv(FLO / "10b_그림3왼쪽_변동크기_규모법칙_산점도용.csv", index=False, encoding="utf-8")
    # 오른쪽: 한 달 증감 크기 x 이상일 확률 (로그 간격 80개 점으로 줄임) + 멱법칙 적합선
    xmax = max(x.max() for x, _ in tails.values())
    grid = np.unique(np.round(np.logspace(0, np.log10(xmax), 80)))
    right = pd.DataFrame({"증감크기_명": grid.astype(int)})
    for name, (x, f) in tails.items():
        xs = np.sort(x)
        ccdf = 1 - np.searchsorted(xs, grid, side="left") / len(xs)
        right[f"{name}_실제(%)"] = np.where(grid <= xs.max(), (ccdf * 100).round(5), np.nan)
        share = np.mean(x >= f["xmin"])
        fit = share * (grid / f["xmin"]) ** (1 - f["alpha"]) * 100
        right[f"{name}_멱법칙적합(%)"] = np.where((grid >= f["xmin"]) & (grid <= xs.max()), fit.round(5), np.nan)
    right.to_csv(FLO / "11_그림3오른쪽_한달인구증감크기_분포.csv", index=False, encoding="utf-8")
    # 산점도 템플릿용 긴 형식 (보고서 그림 4): 실제 분포는 촘촘한 점 200개(실선처럼), 적합선은 점 40개(점선처럼)
    parts = []
    for name, (x, f) in tails.items():
        xs = np.sort(x)
        g = np.unique(np.round(np.logspace(0, np.log10(xs.max()), 200)))
        ccdf = 1 - np.searchsorted(xs, g, side="left") / len(xs)
        parts.append(pd.DataFrame({"계열": f"월간 {name} (실제)", "증감크기_명": g.astype(int),
                                   "확률(%)": (ccdf * 100).round(5), "점크기": 2}))
        share = np.mean(x >= f["xmin"])
        gf = np.logspace(np.log10(f["xmin"]), np.log10(xs.max()), 40)
        parts.append(pd.DataFrame({"계열": f"월간 {name} 멱법칙 적합 (α = {f['alpha']:.2f})",
                                   "증감크기_명": gf.round().astype(int),
                                   "확률(%)": (share * (gf / f["xmin"]) ** (1 - f["alpha"]) * 100).round(5),
                                   "점크기": 1}))
    long = pd.concat(parts)
    long = long[long["확률(%)"] > 0]
    long.to_csv(FLO / "11b_그림4_한달인구증감크기_분포_산점도용.csv", index=False, encoding="utf-8")


def main():
    rule1()
    rule2()
    agg, r3 = rule3()
    rule4()
    tails = rule5()
    rule6()
    rule7()
    rule8(-r3.slope)
    out = pd.DataFrame(results)
    for c in ["추정값", "95%하한", "95%상한"]:
        out[c] = out[c].astype(float).round(4)
    out.to_csv(DATA / "서울행정동_인구변화규칙_검정결과.csv", index=False, encoding="utf-8-sig")
    FIG.mkdir(parents=True, exist_ok=True)
    figure(agg, r3, tails)
    flourish_tables(agg, r3, tails)
    with pd.option_context("display.width", 250, "display.max_colwidth", 90):
        print(out.to_string(index=False))


if __name__ == "__main__":
    main()
