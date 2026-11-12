"""서울 행정동(경계 보정 단위) 월별 인구 그래프.

1) seoul_dong_population_trend.png  전체 단위를 회색으로, 급변이 가장 큰 단위를 색으로 강조
2) seoul_dong_sudden_changes.png    3개월 급변 상위 지점 막대그래프
"""
from pathlib import Path

import matplotlib
import matplotlib.dates as mdates
import matplotlib.pyplot as plt
import pandas as pd

matplotlib.use("Agg")
ROOT = Path(__file__).resolve().parents[1]
RAW_ROOT = ROOT / "data" / "원본데이터_행정안전부_주민등록인구통계"
OUT_ROOT = ROOT / "data" / "가공데이터_출처_행정안전부_주민등록인구통계"
DATA = OUT_ROOT
FIG = ROOT / "docs" / "figures"

plt.rcParams.update({
    "font.family": "WenQuanYi Zen Hei",
    "axes.unicode_minus": False,
    "font.size": 10,
})
SURFACE, INK, INK2, GRID = "#fcfcfb", "#0b0b0b", "#52514e", "#e4e3df"
SERIES = ["#2a78d6", "#eb6834", "#1baf7a", "#eda100", "#e87ba4", "#6250d6"]
UP, DOWN = "#2a78d6", "#eb6834"


def style(ax):
    ax.set_facecolor(SURFACE)
    for s in ("top", "right"):
        ax.spines[s].set_visible(False)
    for s in ("left", "bottom"):
        ax.spines[s].set_color(GRID)
    ax.tick_params(colors=INK2, length=0)
    ax.grid(color=GRID, linewidth=0.6)
    ax.set_axisbelow(True)


def trend() -> None:
    u = pd.read_csv(DATA / "서울행정동_월별총인구_경계보정_2015-01_2026-10.csv")
    u["date"] = pd.to_datetime(u["연월"])
    u["key"] = u["자치구"] + " " + u["보정단위"]
    ev = pd.read_csv(DATA / "서울행정동_3개월급변지점_2015-01_2026-10.csv")
    ev["key"] = ev["자치구"] + " " + ev["보정단위"]
    top = ev.drop_duplicates("key").head(len(SERIES))  # 급변 크기 순, 단위당 1개

    fig, ax = plt.subplots(figsize=(11, 6.2), dpi=200, facecolor=SURFACE)
    style(ax)
    for _, g in u.groupby("key"):
        ax.plot(g["date"], g["인구수"], color="#c9c8c2", linewidth=0.5, alpha=0.6, zorder=1)
    ends = []
    for color, (_, e) in zip(SERIES, top.iterrows()):
        g = u[u["key"] == e["key"]]
        ax.plot(g["date"], g["인구수"], color=color, linewidth=2, zorder=3,
                label=f"{e['key']}  (+{e['3개월증감']:,}명, {e['정점_종료월']})"
                if e["3개월증감"] > 0 else f"{e['key']}  ({e['3개월증감']:,}명)")
        pk = g[g["연월"] == e["정점_종료월"]]
        ax.scatter(pk["date"], pk["인구수"], s=46, color=color, edgecolor=SURFACE,
                   linewidth=2, zorder=4)
        ends.append([g["인구수"].iloc[-1], e["보정단위"], g["date"].iloc[-1]])
    # 끝 라벨이 겹치지 않도록 최소 간격을 두고 위로 밀어 올린다
    ends.sort()
    gap = 2300
    ends[0].append(ends[0][0])
    for i in range(1, len(ends)):
        ends[i].append(max(ends[i][0], ends[i - 1][-1] + gap))
    for y, name, date, ly in ends:
        ax.annotate(name, (date, y), xytext=(date + pd.Timedelta(days=45), ly),
                    textcoords="data", va="center", fontsize=9, color=INK,
                    arrowprops=dict(arrowstyle="-", color=INK2, lw=0.6) if ly != y else None)
    ax.yaxis.set_major_formatter(matplotlib.ticker.FuncFormatter(lambda v, _: f"{v/1e4:.0f}만" if v else "0"))
    ax.xaxis.set_major_locator(mdates.YearLocator())
    ax.xaxis.set_major_formatter(mdates.DateFormatter("%Y"))
    ax.set_xlim(pd.Timestamp("2015-01-01"), pd.Timestamp("2027-06-01"))
    ax.set_ylim(bottom=0)
    ax.set_ylabel("주민등록 인구(명)", color=INK2)
    fig.suptitle("서울 행정동 대부분은 서서히 줄었고, 일부 동은 몇 달 만에 1만~2만여 명이 늘었다",
                 x=0.06, ha="left", fontsize=14, fontweight="bold", color=INK)
    ax.set_title("서울 행정동 월별 인구, 2015년 1월~2026년 10월 (회색 422개 단위, 색: 3개월 급변이 가장 큰 6곳, 점 = 급변 정점)",
                 loc="left", fontsize=9.5, color=INK2, pad=10)
    leg = ax.legend(loc="upper left", frameon=False, fontsize=8.5, labelcolor=INK)
    fig.text(0.06, 0.01, "자료: 행정안전부 주민등록 인구통계. 분동·통합·명칭 변경은 같은 단위로 합쳐 보정.",
             fontsize=8, color=INK2)
    fig.tight_layout(rect=(0, 0.03, 1, 1))
    fig.savefig(FIG / "seoul_dong_population_trend.png", facecolor=SURFACE)
    plt.close(fig)


def events(n: int = 20) -> None:
    ev = pd.read_csv(DATA / "서울행정동_3개월급변지점_2015-01_2026-10.csv").head(n).iloc[::-1]
    labels = ev["자치구"] + " " + ev["보정단위"] + "  (" + ev["정점_종료월"] + ")"
    fig, ax = plt.subplots(figsize=(9, 7.5), dpi=200, facecolor=SURFACE)
    style(ax)
    ax.grid(axis="y", visible=False)
    colors = [UP if v > 0 else DOWN for v in ev["3개월증감"]]
    ax.barh(labels, ev["3개월증감"], color=colors, height=0.68)
    ax.axvline(0, color=INK2, linewidth=0.8)
    for y, v in enumerate(ev["3개월증감"]):
        ax.annotate(f"{v:+,}", (v, y), xytext=(4 if v > 0 else -4, 0), textcoords="offset points",
                    ha="left" if v > 0 else "right", va="center", fontsize=8.5, color=INK)
    ax.xaxis.set_major_formatter(matplotlib.ticker.FuncFormatter(lambda v, _: f"{v:+,.0f}"))
    lo = ev["3개월증감"].min()
    ax.set_xlim(min(lo * 1.35, -2000), ev["3개월증감"].max() * 1.15)
    ax.set_xlabel("3개월 사이 인구 증감(명)", color=INK2)
    up = int((ev["3개월증감"] > 0).sum())
    fig.suptitle(f"가장 큰 급변 {n}건 중 {up}건은 증가였다: 석 달 사이 수천~2만여 명이 늘었다",
                 x=0.03, ha="left", fontsize=13, fontweight="bold", color=INK)
    ax.set_title("서울 행정동(보정 단위) 3개월 인구 증감 상위 20건, 2015~2026  ·  파랑 증가, 주황 감소  ·  괄호 = 정점 월",
                 loc="left", fontsize=9, color=INK2, pad=8)
    fig.tight_layout()
    fig.savefig(FIG / "seoul_dong_sudden_changes.png", facecolor=SURFACE)
    plt.close(fig)


if __name__ == "__main__":
    FIG.mkdir(parents=True, exist_ok=True)
    trend()
    events()
