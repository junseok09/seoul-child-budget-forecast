"""행정안전부 주민등록 인구통계(연령별 인구현황, 월간) 원본 CSV를 읽는 함수.

jumin.mois.go.kr에서 'csv 파일 다운로드'로 받은 파일은 CP949로 저장되어 있고, 숫자에 천 단위 쉼표가 있으며,
열 이름이 '2026년10월_계_0세'처럼 되어 있다. load()는 이를 '연월 × 행정구역 × 성별 × 연령구간'마다 한 줄인
긴 형식 표로 바꾼다. forecast_child_budget.py, process_seoul_dong_total.py에서 불러 쓴다.
"""
import re
from pathlib import Path

import pandas as pd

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
