"""서울 행정동별 연령별 인구(월간)를 정리한다.

입력 (jumin.mois.go.kr '전체읍면동현황' csv: 전국 시도·시군구·읍면동, 계/남/여, CP949)
  data/원본데이터_행정안전부_주민등록인구통계/전국_읍면동_월별_연령별인구_10세_2026-05_2026-10/*.csv     10세 단위
  data/원본데이터_행정안전부_주민등록인구통계/전국_읍면동_월별_연령별인구_5세_2026-05_2026-10/*.csv  5세 단위
출력
  data/가공데이터_출처_행정안전부_주민등록인구통계/서울행정동_월별_연령별인구_10세_2026-05_2026-10.csv        10세 단위 긴 형식
  data/가공데이터_출처_행정안전부_주민등록인구통계/서울행정동_월별요약_10세_2026-05_2026-10.csv    10세 단위 행정동 x 월 요약
  data/가공데이터_출처_행정안전부_주민등록인구통계/서울행정동_월별_연령별인구_5세_2026-05_2026-10.csv       5세 단위 긴 형식
  data/가공데이터_출처_행정안전부_주민등록인구통계/서울행정동_월별_인구지표_5세기준_2026-05_2026-10.csv    5세 단위 행정동 x 월 인구 지표
"""
from pathlib import Path

import pandas as pd

from process_jumin_age_month import load

ROOT = Path(__file__).resolve().parents[1]
RAW_ROOT = ROOT / "data" / "원본데이터_행정안전부_주민등록인구통계"
OUT_ROOT = ROOT / "data" / "가공데이터_출처_행정안전부_주민등록인구통계"
RAW = RAW_ROOT
OUT = OUT_ROOT
KEYS = ["연월", "행정기관코드", "자치구", "행정동"]


def age_start(s: pd.Series) -> pd.Series:
    """'25~29세' -> 25, '100세 이상' -> 100, '총인구수' -> -1"""
    return s.str.extract(r"^(\d+)")[0].astype(float).fillna(-1)


def load_seoul(raw_dir: Path) -> pd.DataFrame:
    df = pd.concat([load(p) for p in sorted(raw_dir.glob("*.csv"))], ignore_index=True)
    df = df[df["연령구간"] != "연령구간인구수"].dropna(subset=["인구수"])
    code = df["행정기관코드"]
    # 서울(11) 중 읍면동 단위(코드 뒤 5자리가 00000이 아닌 것)만 남긴다.
    df = df[code.str.startswith("11") & (code.str[5:] != "00000")].copy()
    df["인구수"] = df["인구수"].astype("int64")
    names = df["행정구역명"].str.split()
    df["자치구"] = names.str[1]
    df["행정동"] = names.str[2]
    df["_k"] = age_start(df["연령구간"])
    df = df.sort_values(["연월", "행정기관코드", "성별", "_k"], kind="stable")
    return df


def save(df: pd.DataFrame, name: str) -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    df.to_csv(OUT / name, index=False, encoding="utf-8-sig")


def sum_ages(df: pd.DataFrame, sex: str, lo: int, hi: int) -> pd.Series:
    """성별 sex, 시작 연령이 lo 이상 hi 이하인 구간의 인구 합 (행정동 x 월)"""
    m = (df["성별"] == sex) & (df["_k"] >= lo) & (df["_k"] <= hi)
    return df[m].groupby(KEYS)["인구수"].sum()


def totals(df: pd.DataFrame) -> pd.DataFrame:
    t = df[df["연령구간"] == "총인구수"].pivot_table(
        index=KEYS, columns="성별", values="인구수", aggfunc="sum")
    return pd.DataFrame({"총인구": t["계"], "남자": t["남"], "여자": t["여"]})


def build_10y() -> None:
    df = load_seoul(RAW / "전국_읍면동_월별_연령별인구_10세_2026-05_2026-10")
    cols = KEYS + ["성별", "연령구간", "인구수"]
    save(df[cols], "서울행정동_월별_연령별인구_10세_2026-05_2026-10.csv")

    s = totals(df)
    s["0~9세"] = sum_ages(df, "계", 0, 9)
    s["20~39세"] = sum_ages(df, "계", 20, 39)
    s["70세이상"] = sum_ages(df, "계", 70, 200)
    s["20~39세_비율(%)"] = (s["20~39세"] / s["총인구"] * 100).round(2)
    s["70세이상_비율(%)"] = (s["70세이상"] / s["총인구"] * 100).round(2)
    save(s.reset_index().sort_values(["행정기관코드", "연월"]), "서울행정동_월별요약_10세_2026-05_2026-10.csv")
    print(f"10y: dongs {s.index.get_level_values('행정기관코드').nunique()}, rows {len(df):,}")


def build_5y() -> None:
    df = load_seoul(RAW / "전국_읍면동_월별_연령별인구_5세_2026-05_2026-10")
    cols = KEYS + ["성별", "연령구간", "인구수"]
    save(df[cols], "서울행정동_월별_연령별인구_5세_2026-05_2026-10.csv")

    s = totals(df)
    s["0~14세"] = sum_ages(df, "계", 0, 14)
    s["15~64세"] = sum_ages(df, "계", 15, 64)
    s["65세이상"] = sum_ages(df, "계", 65, 200)
    s["85세이상"] = sum_ages(df, "계", 85, 200)
    s["20~34세"] = sum_ages(df, "계", 20, 34)
    s["20~39세_여자"] = sum_ages(df, "여", 20, 39)
    s["고령화율(%)"] = (s["65세이상"] / s["총인구"] * 100).round(2)
    s["유소년비율(%)"] = (s["0~14세"] / s["총인구"] * 100).round(2)
    s["청년비율_20~34세(%)"] = (s["20~34세"] / s["총인구"] * 100).round(2)
    s["노령화지수"] = (s["65세이상"] / s["0~14세"] * 100).round(1)
    s["총부양비"] = ((s["0~14세"] + s["65세이상"]) / s["15~64세"] * 100).round(1)
    s["소멸위험지수"] = (s["20~39세_여자"] / s["65세이상"]).round(3)
    save(s.reset_index().sort_values(["행정기관코드", "연월"]), "서울행정동_월별_인구지표_5세기준_2026-05_2026-10.csv")
    print(f"5y: dongs {s.index.get_level_values('행정기관코드').nunique()}, rows {len(df):,}")


if __name__ == "__main__":
    build_10y()
    build_5y()
