# Flourish 차트용 표 (출처: 행정안전부 주민등록 인구통계)

보고서 그림 1~6을 [Flourish](https://flourish.studio)로 그릴 때 올린 CSV입니다. 파일 이름의 번호가 보고서 그림 번호이고, 완성된 그림은 [`reports/figures/`](../../reports/figures/)에 있습니다.

- 원자료: 행정안전부 주민등록 인구통계 › 연령별 인구현황 (https://jumin.mois.go.kr/ageStatMonth.do), 서울 행정동 1세 단위 0~8세, 2015-01 ~ 2026-10
- 형식: UTF-8(BOM 없음), 첫 줄 머리글, 숫자에 쉼표 없음, 날짜는 `YYYY-MM-DD`
- Flourish에서: 템플릿 선택 → Data 탭 → Upload data로 CSV를 올리고 아래처럼 열을 연결

| 파일 | 템플릿 | 열 연결 | 만든 스크립트 |
| --- | --- | --- | --- |
| `그림1_구별_0세_월별추이_2015-2026.csv` | Line chart | Labels/time `날짜` · Values: 25개 구 열 전체 · Grid of charts 켜기 (구마다 그래프 1개) | `forecast_child_budget.py` |
| `그림2_구별_0-8세_월별추이_2015-2026.csv` | Line chart | 그림 1과 같은 방법, 값은 0~8세 | `forecast_child_budget.py` |
| `그림3_0-8세_변동크기_규모법칙.csv` | Scatter | X `동의_0-8세_아동수_명`, Y `월간변동크기(%)`, Color `계열`, Size `점크기`, Name `이름` · 두 축 로그 눈금, X 150~4,000, Y 0.5~2 · Trend lines None | `model_child_rules.py` |
| `그림4_0-8세_한달아동증감크기_분포.csv` | Scatter | X `증감크기_명`, Y `확률(%)`, Color `계열`, Size `점크기` · 두 축 로그 눈금, X 1~2,000, Y 0.0005~100 · Trend lines None | `model_child_rules.py` |
| `그림5_구별_0-8세_월별추이와_2027예측.csv` | Grid scatter | X `날짜`, Y `아동수_명`, Color `계열`, Size `점크기`, Grid/Facet `자치구` · 월별 점이 촘촘해 선처럼 보임. 2026-10 행은 실제와 예측의 연결점 | `forecast_child_budget.py` |
| `그림6_구별_2027_아동지원예산.csv` | Bar chart (stacked) | Labels `자치구` · Values `부모급여_억원`, `아동수당_억원` · Popups `합계_억원`, `합계_95%하한_억원`, `합계_95%상한_억원`, `합계_출생정체시나리오_억원` | `forecast_child_budget.py` |

단위: 아동 수는 명, 예산은 억 원. 95% 범위는 2023~2025년 기준 과거 자료 검증(백테스트) 오차로 정했습니다.
