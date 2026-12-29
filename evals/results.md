# Agent eval

2026-12-29, 1 runs per case, cost limit $5. "Layouts" counts layouts that meet every checked rule.

| Model | Layouts | Without corrections | Mean corrections | Refusals | Zoning values | Cost | Not run |
|---|---|---|---|---|---|---|---|
| claude-code:opus | 8/8 | 5/8 | 0.4 | 4/4 | 2/3 | $0.00 | 0 |

## claude-code:opus

- 1.3MN,U,ZP, zoning: parkingPer1000: 15 instead of null
