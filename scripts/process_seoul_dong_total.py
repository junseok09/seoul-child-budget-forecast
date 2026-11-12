"""서울 행정동 월별 총인구(2015-01 ~ 2026-10) 정리, 경계 변경 보정, 급변 지점 추출.

입력: data/원본데이터_행정안전부_주민등록인구통계/서울_자치구별_행정동_월별총인구_2015-01_2026-10/*.csv
      (jumin.mois.go.kr 연령별 인구현황 '현재화면' csv, 자치구 선택, 계만, CP949)
출력:
  data/가공데이터_출처_행정안전부_주민등록인구통계/서울행정동_월별총인구_2015-01_2026-10.csv          원자료 행정동 x 월 (없는 달은 빈 값)
  data/가공데이터_출처_행정안전부_주민등록인구통계/서울행정동_월별총인구_경계보정_2015-01_2026-10.csv          경계 변경 보정 단위 x 월
  data/가공데이터_출처_행정안전부_주민등록인구통계/서울행정동_인구변화요약_경계보정_2015-01_2026-10.csv         단위별 장기 변화와 최대 급변
  data/가공데이터_출처_행정안전부_주민등록인구통계/서울행정동_3개월급변지점_2015-01_2026-10.csv         3개월 급변 지점 목록
"""
from pathlib import Path

import pandas as pd

from process_jumin_age_month import load

ROOT = Path(__file__).resolve().parents[1]
RAW_ROOT = ROOT / "data" / "원본데이터_행정안전부_주민등록인구통계"
OUT_ROOT = ROOT / "data" / "가공데이터_출처_행정안전부_주민등록인구통계"
RAW = RAW_ROOT / "서울_자치구별_행정동_월별총인구_2015-01_2026-10"
OUT = OUT_ROOT

# 행정동 경계 변경 보정: (자치구, 보정 단위명) -> 합칠 행정동들.
# 이름만 바뀐 경우(번제1동 -> 번1동 등)도 같은 단위로 묶는다.
MERGES = {
    ("송파구", "장지동+위례동"): ["장지동", "위례동"],              # 2015-07 위례동 분리
    ("강북구", "번1동"): ["번제1동", "번1동"],                      # 2019-01 명칭 변경
    ("강북구", "번2동"): ["번제2동", "번2동"],
    ("강북구", "번3동"): ["번제3동", "번3동"],
    ("강북구", "수유1동"): ["수유제1동", "수유1동"],
    ("강북구", "수유2동"): ["수유제2동", "수유2동"],
    ("강북구", "수유3동"): ["수유제3동", "수유3동"],
    ("구로구", "오류2동+항동"): ["오류제2동", "항동"],              # 2020-01 항동 분리
    ("강동구", "상일동+강일동"): ["상일동", "상일제1동", "상일제2동", "강일동"],  # 2021-07 분동
    ("강남구", "개포3동"): ["일원2동", "개포3동"],                  # 2022-12 명칭 변경
    ("동대문구", "용신동+신설동+용두동"): ["용신동", "신설동", "용두동"],  # 2025-07 분동
}

MIN_BASE = 1000      # 변화율 계산 시 분모 하한 (인구가 아주 적은 동의 과장 방지)
EVENT_ABS = 1000     # 급변 기준: 3개월 사이 증감 인원
EVENT_PCT = 5.0      # 급변 기준: 3개월 변화율(%)


def load_dongs() -> pd.DataFrame:
    df = pd.concat([load(p) for p in sorted(RAW.glob("*.csv"))], ignore_index=True)
    df = df[(df["연령구간"] == "총인구수") & (df["행정기관코드"].str[5:] != "00000")]
    names = df["행정구역명"].str.split()
    df = df.assign(자치구=names.str[1], 행정동=names.str[2])
    # 존재하지 않던 달은 0으로 나온다 -> 빈 값
    df["인구수"] = df["인구수"].where(df["인구수"] > 0)
    return df[["연월", "행정기관코드", "자치구", "행정동", "인구수"]]


def harmonize(df: pd.DataFrame) -> pd.DataFrame:
    unit = df["행정동"].copy()
    for (gu, name), members in MERGES.items():
        unit[(df["자치구"] == gu) & df["행정동"].isin(members)] = name
    df = df.assign(보정단위=unit)
    out = (df.groupby(["자치구", "보정단위", "연월"])["인구수"].sum(min_count=1)
             .reset_index())
    members = (df.groupby(["자치구", "보정단위"])["행정동"]
                 .agg(lambda s: "·".join(sorted(s.unique()))).rename("구성행정동"))
    return out.merge(members.reset_index(), on=["자치구", "보정단위"])


def changes(units: pd.DataFrame) -> tuple[pd.DataFrame, pd.DataFrame]:
    wide = units.pivot_table(index=["자치구", "보정단위"], columns="연월", values="인구수")
    first, last = wide.columns[0], wide.columns[-1]
    d3 = wide.diff(3, axis=1)
    base3 = wide.shift(3, axis=1).clip(lower=MIN_BASE)
    pct3 = d3 / base3 * 100

    peak_month = d3.abs().idxmax(axis=1)
    summary = pd.DataFrame({
        f"인구_{first}": wide[first],
        f"인구_{last}": wide[last],
    })
    summary["증감"] = summary.iloc[:, 1] - summary.iloc[:, 0]
    summary["변화율(%)"] = (summary["증감"] / summary.iloc[:, 0].clip(lower=MIN_BASE) * 100).round(1)
    summary["최대3개월증감"] = [d3.at[i, m] for i, m in peak_month.items()]
    summary["최대3개월변화율(%)"] = [round(pct3.at[i, m], 1) for i, m in peak_month.items()]
    summary["최대급변_종료월"] = peak_month
    # 급변을 뺀 나머지 변화(서서히 일어난 변화)
    summary["급변제외증감"] = summary["증감"] - summary["최대3개월증감"]
    summary = summary.reset_index().sort_values("증감")

    # 급변 지점: 기준을 넘는 달들 중 단위별로 이어진 구간마다 정점 하나만 남긴다
    flag = (d3.abs() >= EVENT_ABS) & (pct3.abs() >= EVENT_PCT)
    rows = []
    for idx in wide.index:
        f = flag.loc[idx]
        run = []
        for m in list(f.index) + [None]:
            if m is not None and f[m]:
                run.append(m)
                continue
            if run:
                pk = max(run, key=lambda x: abs(d3.at[idx, x]))
                rows.append({
                    "자치구": idx[0], "보정단위": idx[1],
                    "구간시작": run[0], "구간끝": run[-1], "정점_종료월": pk,
                    "3개월증감": int(d3.at[idx, pk]),
                    "3개월변화율(%)": round(pct3.at[idx, pk], 1),
                    "방향": "증가" if d3.at[idx, pk] > 0 else "감소",
                })
                run = []
    events = pd.DataFrame(rows).sort_values("3개월증감", key=abs, ascending=False)
    return summary, events


def main() -> None:
    dongs = load_dongs()
    units = harmonize(dongs)
    summary, events = changes(units)
    OUT.mkdir(parents=True, exist_ok=True)
    enc = "utf-8-sig"
    dongs.sort_values(["행정기관코드", "연월"]).to_csv(
        OUT / "서울행정동_월별총인구_2015-01_2026-10.csv", index=False, encoding=enc)
    units.sort_values(["자치구", "보정단위", "연월"]).to_csv(
        OUT / "서울행정동_월별총인구_경계보정_2015-01_2026-10.csv", index=False, encoding=enc)
    summary.to_csv(OUT / "서울행정동_인구변화요약_경계보정_2015-01_2026-10.csv", index=False, encoding=enc)
    events.to_csv(OUT / "서울행정동_3개월급변지점_2015-01_2026-10.csv", index=False, encoding=enc)
    print(f"dongs {dongs['행정기관코드'].nunique()}, units {summary.shape[0]}, "
          f"sudden-change events {len(events)}")


if __name__ == "__main__":
    main()
