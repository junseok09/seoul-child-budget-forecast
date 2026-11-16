"""2.2절 예측 식의 설정값(기간, K, 급변 기준, 0세 방식)을 바꿔 가며 과거 자료로 정확도를 비교한다.

각 설정으로 2023-01 ~ 2025-10의 각 달에서 12개월 뒤를 예측하고 실제(2024-01 ~ 2026-10)와 비교한다.
한 번에 하나의 설정만 바꾸고 나머지는 최종 설정(24개월, K = 1,000, 30%, 구 0세 증감률)으로 둔다.

출력: data/가공데이터_.../서울_아동수예측모형_설정값비교.csv
"""
import numpy as np
import pandas as pd

import forecast_child_budget as fc

FINAL = {"WIN": 24, "K": 1000, "JUMP": 0.30, "AGE0": "trend"}


def run(A, cols, units, WIN, K, JUMP, AGE0):
    fc.WIN, fc.K = WIN, K
    fc.JUMP = JUMP if JUMP is not None else 99.0      # 99 = 급변 처리 안 함
    gu_of = units["자치구"].values
    gus = sorted(set(gu_of))
    ed, eg, e0 = [], [], []
    for o in range(cols.index(fc.BT_FROM), cols.index(fc.BT_TO) + 1):
        f, obs = fc.forecast(A, gu_of, o, age0=AGE0), A[:, :, o + 12]
        f8, o8 = f.sum(1), obs.sum(1)
        m = o8 >= 100
        ed.append((f8 - o8)[m] / o8[m])
        for g in gus:
            k = gu_of == g
            eg.append((f8[k].sum() - o8[k].sum()) / o8[k].sum())
            e0.append((f[k, 0].sum() - obs[k, 0].sum()) / obs[k, 0].sum())
    ed, eg, e0 = np.concatenate(ed), np.array(eg), np.array(e0)
    return {"행정동_오차중앙값(%)": np.nanmedian(np.abs(ed)) * 100,
            "자치구_오차중앙값(%)": np.median(np.abs(eg)) * 100,
            "자치구_치우침(%)": np.median(eg) * 100,
            "자치구_0세_오차중앙값(%)": np.median(np.abs(e0)) * 100}


def main():
    long = fc.load_children()
    A, cols, units = fc.to_array(long)
    rows = []
    grid = ([("변화율 기간", f"{w}개월", dict(FINAL, WIN=w)) for w in (12, 24, 36)]
            + [("구 평균 쪽으로 당기는 강도 K", lab, dict(FINAL, K=k))
               for lab, k in [("0 (동 자기 비율만)", 1e-9), ("200", 200), ("1,000", 1000),
                              ("5,000", 5000), ("무한대 (구 평균만)", 1e12)]]
            + [("급변 동 기준", lab, dict(FINAL, JUMP=j))
               for lab, j in [("처리 안 함", None), ("10%", 0.10), ("15%", 0.15), ("20%", 0.20), ("30%", 0.30)]]
            + [("0세 예측 방식", lab, dict(FINAL, AGE0=a))
               for lab, a in [("지금 수준 유지", "flat"), ("구 0세 최근 1년 증감률", "trend")]])
    for item, label, cfg in grid:
        r = run(A, cols, units, cfg["WIN"], cfg["K"], cfg["JUMP"], cfg["AGE0"])
        rows.append({"설정": item, "값": label, **{k: round(v, 2) for k, v in r.items()}})
        print(item, label, {k: round(v, 2) for k, v in r.items()})
    pd.DataFrame(rows).to_csv(fc.OUT / "서울_아동수예측모형_설정값비교.csv", index=False, encoding="utf-8-sig")
    fc.WIN, fc.K, fc.JUMP = FINAL["WIN"], FINAL["K"], FINAL["JUMP"]


if __name__ == "__main__":
    main()
