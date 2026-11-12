"""행정안전부 주민등록 인구통계(연령별 인구현황, 월간) 원본 CSV를 정리한다.

입력: data/원본데이터_행정안전부_주민등록인구통계/전국_시도_월별_연령별인구_10세_2008-01_2026-10/*.csv  (jumin.mois.go.kr 'csv 파일 다운로드',
      전국 + 시도, 10세 단위, 계/남/여, CP949)
출력:
  data/가공데이터_출처_행정안전부_주민등록인구통계/전국시도_월별_연령별인구_10세_2008-01_2026-10.csv  연월 x 행정구역 x 성별 x 연령구간 (긴 형식)
  data/가공데이터_출처_행정안전부_주민등록인구통계/전국_월별총인구_남녀_2008-01_2026-10.csv  전국 월별 총인구/남/여
"""
import re
from pathlib import Path

import pandas as pd

ROOT = Path(__file__).resolve().parents[1]
RAW_ROOT = ROOT / "data" / "원본데이터_행정안전부_주민등록인구통계"
OUT_ROOT = ROOT / "data" / "가공데이터_출처_행정안전부_주민등록인구통계"
RAW = RAW_ROOT / "전국_시도_월별_연령별인구_10세_2008-01_2026-10"
OUT = OUT_ROOT

COL = re.compile(r"^(\d{4})년(\d{2})월_(계|남|여)_(.+)$")
AREA = re.compile(r"^\s*(.+?)\s*\((\d{10})\)\s*$")


def load(path: Path) -> pd.DataFrame:
    df = pd.read_csv(path, encoding="cp949", dtype=str)
    df = df.melt(id_vars="행정구역", var_name="col", value_name="인구수")
    parts = df["col"].str.extract(COL)
    parts.columns = ["연", "월", "성별", "연령구간"]
    area = df["행정구역"].str.extract(AREA)
    area.columns = ["행정구역명", "행정기관코드"]
    out = pd.concat([parts, area, df["인구수"]], axis=1)
    out["연월"] = out["연"] + "-" + out["월"]
    out["인구수"] = pd.to_numeric(out["인구수"].str.replace(",", ""), errors="coerce")
    return out[["연월", "행정기관코드", "행정구역명", "성별", "연령구간", "인구수"]]


def main() -> None:
    long = pd.concat([load(p) for p in sorted(RAW.glob("*.csv"))], ignore_index=True)
    # '연령구간인구수'는 선택한 연령 범위(0~100세 이상)의 합으로 총인구수와 같으므로 뺀다.
    long = long[long["연령구간"] != "연령구간인구수"].dropna(subset=["인구수"])
    long["인구수"] = long["인구수"].astype("int64")
    age_key = long["연령구간"].str.extract(r"^(\d+)")[0].astype(float).fillna(-1)
    long = (long.assign(_k=age_key)
                .sort_values(["연월", "행정기관코드", "성별", "_k"], kind="stable")
                .drop(columns="_k"))
    OUT.mkdir(parents=True, exist_ok=True)
    long.to_csv(OUT / "전국시도_월별_연령별인구_10세_2008-01_2026-10.csv", index=False, encoding="utf-8-sig")

    nat = long[(long["행정기관코드"] == "0000000000") & (long["연령구간"] == "총인구수")]
    nat = nat.pivot(index="연월", columns="성별", values="인구수").reset_index()
    nat = nat.rename(columns={"계": "총인구", "남": "남자", "여": "여자"})
    nat["전월대비증감"] = nat["총인구"].diff().astype("Int64")
    nat.columns.name = None
    nat.to_csv(OUT / "전국_월별총인구_남녀_2008-01_2026-10.csv", index=False, encoding="utf-8-sig")
    print(f"long rows: {len(long):,}, months: {nat.shape[0]}")


if __name__ == "__main__":
    main()
