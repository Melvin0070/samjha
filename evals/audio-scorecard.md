# Audio eval scorecard

Committed answer clips through sarvam and openai, then the guard and grader (R-GUARD-2). "Same verdict" means real recognition reached the verdict the clip's own script earns. The clips are synthetic speech, so this is a floor check on the pipeline, not field accuracy.

| clips | same verdict | recognisers agree | clips |
|---|---:|---:|---:|
| all | 88.9% | 80.6% | 72 |

| language | same verdict | recognisers agree | clips |
|---|---:|---:|---:|
| bho | 91.7% | 83.3% | 24 |
| hi | 91.7% | 83.3% | 24 |
| mai | 83.3% | 75.0% | 24 |

| fact | same verdict | recognisers agree | clips |
|---|---:|---:|---:|
| cash_in_hand | 83.3% | 58.3% | 12 |
| instalment | 100.0% | 100.0% | 12 |
| insurance | 100.0% | 66.7% | 12 |
| penalty | 75.0% | 83.3% | 12 |
| total | 91.7% | 91.7% | 12 |
| weeks | 83.3% | 83.3% | 12 |

## Recogniser time per clip

| recogniser | median | p90 |
|---|---:|---:|
| sarvam | 380 ms | 1870 ms |
| openai | 818 ms | 2104 ms |

## Passed when the script does not (0)

None.

## Different verdict (8)

- `cash_in_hand.bho.correct` expected pass, got disambiguate (disagree, 3.81 s): चालीस हज़ार में से कट के हाथ में अड़तीस हज़ार छः सौ आई। | चालीस हजार में से कटके हाथ में अड़तीस हजार छाछ सौ आई।
- `cash_in_hand.mai.wrong` expected fail, got disambiguate (disagree, 1.25 s): चालीस हजार बेटत | चालीस हज़ार बेटत?
- `weeks.bho.unsure` expected fail, got disambiguate (disagree, 0.78 s): पता ना | अदाना।
- `weeks.mai.unsure` expected fail, got disambiguate (disagree, 0.71 s): नेबुजल | नए बुजुर्ग।
- `total.hi.wrong` expected fail, got disambiguate (disagree, 1.52 s): चालीस हज़ार ही लौटाना है | चालीस हज़ारी लौटाना है।
- `penalty.hi.correct` expected pass, got disambiguate (disagree, 1.91 s): हर छूटे हफ़्ते पर पच्चीस रुपये। | हर छुट्टे हफ्ते पर पच्चीस सौ रुपये।
- `penalty.mai.wrong` expected fail, got noise (agree, 0.78 s): सेटाका | सेटाका।
- `penalty.mai.unsure` expected fail, got disambiguate (disagree, 0.71 s): नै बुझल | मैं बुजल।
