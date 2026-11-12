"""서울 행정동별 연령별 인구(월간)를 정리한다.

입력: data/raw/jumin_age_month_emd/*.csv  (jumin.mois.go.kr '전체읍면동현황' csv,
      전국 시도·시군구·읍면동, 10세 단위, 계/남/여, CP949)
출력:
  data/processed/seoul_dong_age_month_long.csv  연월 x 행정동 x 성별 x 연령구간 (긴 형식)
  data/processed/seoul_dong_population_monthly.csv  행정동별 월별 총인구/남/여 + 주요 연령 지표
"""
from pathlib import Path

import pandas as pd

from process_jumin_age_month import load

ROOT = Path(__file__).resolve().parents[1]
RAW = ROOT / "data" / "raw" / "jumin_age_month_emd"
OUT = ROOT / "data" / "processed"


def main() -> None:
    df = pd.concat([load(p) for p in sorted(RAW.glob("*.csv"))], ignore_index=True)
    df = df[df["연령구간"] != "연령구간인구수"].dropna(subset=["인구수"])
    code = df["행정기관코드"]
    # 서울(11) 중 읍면동 단위(코드 뒤 5자리가 00000이 아닌 것)만 남긴다.
    df = df[code.str.startswith("11") & (code.str[5:] != "00000")].copy()
    df["인구수"] = df["인구수"].astype("int64")
    names = df["행정구역명"].str.split()
    df["자치구"] = names.str[1]
    df["행정동"] = names.str[2]
    age_key = df["연령구간"].str.extract(r"^(\d+)")[0].astype(float).fillna(-1)
    df = (df.assign(_k=age_key)
            .sort_values(["연월", "행정기관코드", "성별", "_k"], kind="stable")
            .drop(columns="_k"))
    cols = ["연월", "행정기관코드", "자치구", "행정동", "성별", "연령구간", "인구수"]
    OUT.mkdir(parents=True, exist_ok=True)
    df[cols].to_csv(OUT / "seoul_dong_age_month_long.csv", index=False, encoding="utf-8-sig")

    # 행정동 x 월 요약 (성별 '계' 기준 연령 지표)
    keys = ["연월", "행정기관코드", "자치구", "행정동"]
    sex = df[df["연령구간"] == "총인구수"].pivot_table(
        index=keys, columns="성별", values="인구수", aggfunc="sum")
    tot = df[(df["성별"] == "계") & (df["연령구간"] != "총인구수")].pivot_table(
        index=keys, columns="연령구간", values="인구수", aggfunc="sum")
    young = tot["0~9세"]
    elderly = tot[["70~79세", "80~89세", "90~99세", "100세 이상"]].sum(axis=1)
    summary = pd.DataFrame({
        "총인구": sex["계"], "남자": sex["남"], "여자": sex["여"],
        "0~9세": young,
        "20~39세": tot["20~29세"] + tot["30~39세"],
        "70세이상": elderly,
    })
    summary["20~39세_비율(%)"] = (summary["20~39세"] / summary["총인구"] * 100).round(2)
    summary["70세이상_비율(%)"] = (summary["70세이상"] / summary["총인구"] * 100).round(2)
    summary = summary.reset_index().sort_values(["행정기관코드", "연월"])
    summary.to_csv(OUT / "seoul_dong_population_monthly.csv", index=False, encoding="utf-8-sig")
    print(f"dongs: {summary['행정기관코드'].nunique()}, months: {summary['연월'].nunique()}, "
          f"long rows: {len(df):,}")


if __name__ == "__main__":
    main()
