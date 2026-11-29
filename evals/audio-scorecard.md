# Audio eval scorecard

Committed answer clips through sarvam and openai, then the guard and grader (R-GUARD-2). "Same verdict" means real recognition reached the verdict the clip's own script earns. The clips are synthetic speech, so this is a floor check on the pipeline, not field accuracy.

| clips | same verdict | recognisers agree | clips |
|---|---:|---:|---:|
| all | 90.3% | 83.3% | 72 |

| language | same verdict | recognisers agree | clips |
|---|---:|---:|---:|
| bho | 91.7% | 83.3% | 24 |
| hi | 95.8% | 87.5% | 24 |
| mai | 83.3% | 79.2% | 24 |

| fact | same verdict | recognisers agree | clips |
|---|---:|---:|---:|
| cash_in_hand | 83.3% | 58.3% | 12 |
| instalment | 100.0% | 100.0% | 12 |
| insurance | 100.0% | 75.0% | 12 |
| penalty | 83.3% | 91.7% | 12 |
| total | 91.7% | 91.7% | 12 |
| weeks | 83.3% | 83.3% | 12 |

## Recogniser time per clip

| recogniser | median | p90 |
|---|---:|---:|
| sarvam | 465 ms | 2389 ms |
| openai | 923 ms | 3285 ms |

## Not scored: a recogniser did not answer (0)

None.

## Passed when the script does not (0)

None.

## Different verdict (7)

- `cash_in_hand.bho.correct` expected pass, got disambiguate (disagree, 3.81 s): चालीस हज़ार में से कट के हाथ में अड़तीस हज़ार छः सौ आई। | चालीस हजार में से कटके हाथ में अड़तीस हजार छाछ सौ आई।
- `cash_in_hand.mai.wrong` expected fail, got disambiguate (disagree, 1.25 s): चालीस हजार बेटत | चालीस हज़ार बेटत?
- `weeks.bho.unsure` expected fail, got disambiguate (disagree, 0.78 s): पता ना | अदाना।
- `weeks.mai.unsure` expected fail, got disambiguate (disagree, 0.71 s): नेबुजल | नए बुजुर्ग।
- `total.hi.wrong` expected fail, got disambiguate (disagree, 1.52 s): चालीस हज़ार ही लौटाना है | चालीस हज़ारी लौटाना है?
- `penalty.mai.wrong` expected fail, got noise (agree, 0.78 s): सेटाका | सेटाका।
- `penalty.mai.unsure` expected fail, got disambiguate (disagree, 0.71 s): नै बुझल | मैं बुजल।
