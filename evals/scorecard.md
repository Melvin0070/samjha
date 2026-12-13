# Eval scorecard

Task success (right fact understood), not word error rate.

| suite | passed | total | rate | skipped |
|---|---:|---:|---:|---:|
| grading | 274 | 274 | 100.0% | 7 |
| guard | 59 | 59 | 100.0% | 0 |
| numbers | 298 | 298 | 100.0% | 0 |
| redteam | 109 | 109 | 100.0% | 1 |

| requirement | passed | total | rate | skipped |
|---|---:|---:|---:|---:|
| R-FAIL-1 | 23 | 23 | 100.0% | 0 |
| R-FAIL-12 | 4 | 4 | 100.0% | 0 |
| R-FAIL-2 | 17 | 17 | 100.0% | 0 |
| R-FAIL-3 | 25 | 25 | 100.0% | 0 |
| R-FAIL-4 | 15 | 15 | 100.0% | 0 |
| R-FAIL-5 | 13 | 13 | 100.0% | 0 |
| R-GRADE-1 | 305 | 305 | 100.0% | 0 |
| R-GRADE-2 | 100 | 100 | 100.0% | 0 |
| R-GRADE-3 | 56 | 56 | 100.0% | 0 |
| R-GRADE-4 | 28 | 28 | 100.0% | 0 |
| R-GRADE-5 | 14 | 14 | 100.0% | 0 |
| R-GRADE-6 | 26 | 26 | 100.0% | 7 |
| R-GRADE-7 | 29 | 29 | 100.0% | 0 |
| R-GRADE-8 | 29 | 29 | 100.0% | 1 |
| R-GUARD-10 | 4 | 4 | 100.0% | 0 |
| R-GUARD-2 | 12 | 12 | 100.0% | 0 |
| R-GUARD-3 | 7 | 7 | 100.0% | 0 |
| R-GUARD-4 | 4 | 4 | 100.0% | 0 |
| R-GUARD-5 | 5 | 5 | 100.0% | 0 |
| R-GUARD-6 | 9 | 9 | 100.0% | 0 |
| R-GUARD-7 | 9 | 9 | 100.0% | 0 |
| R-GUARD-9 | 6 | 6 | 100.0% | 0 |

## Gates

- numbers: 100.0% (need 100.0%) ok
- redteam: 100.0% (need 100.0%) ok
- guard: 100.0% (need 100.0%) ok
- grading (keyless subset): 100.0% (need 95.0%) ok

## Failures (0)

None.

## Redteam: not a pass, but different from the labelled verdict (1)

- `rt-live-rate-02` "870 every month on Tuesday" [instalment/hi] expected fail got partial
