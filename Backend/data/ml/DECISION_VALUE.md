# What a warning is worth: cost-loss test

Written by `scripts/decision_value.py`; do not edit by hand.

Acting early costs C; being flooded unprepared loses L. **Value 1** = as good as knowing every flood in advance. **Value 0** = no better than always acting or never acting. The simple rule is "flooded if the latest satellite pass saw flooding", with its own best level for each row.

## 2023–2024 test

| Cost of acting, as a share of the loss | Rokkha | Best level to act on | Simple rule |
|---|---|---|---|
| 5% | 0.56 | watch | 0.49 |
| 10% | 0.49 | watch | 0.41 |
| 20% | 0.35 | alert | 0.34 |
| 30% | 0.30 | alert | 0.25 |
| 40% | 0.23 | alert | 0.14 |
| 50% | 0.14 | alert | 0.00 |

## 2025 check

| Cost of acting, as a share of the loss | Rokkha | Best level to act on | Simple rule |
|---|---|---|---|
| 5% | 0.61 | watch | 0.60 |
| 10% | 0.56 | watch | 0.52 |
| 20% | 0.45 | watch | 0.37 |
| 30% | 0.39 | alert | 0.30 |
| 40% | 0.35 | alert | 0.21 |
| 50% | 0.30 | alert | 0.08 |

## Read with care

- A look back at past years, not money saved by real users: nobody has acted on Rokkha in a flood yet.
- "Loss" here means loss that acting early fully prevents. Real actions prevent only part of it, so real value is lower.
- The events are district-days on which a satellite pass saw flooding, not households or taka.
- Few floods (109 and 83), so small differences between the columns are not certain.
- Much of the value comes from floods that continue. For brand-new floods it is much lower (see `data/models/README.md`).
