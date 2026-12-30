# Understanding of questions: 2026-12-30T16-21-09-274Z

Made by `bun run eval:questions`. Model claude-code:haiku, 81 cases, repeat 1, day 2026-11-20, prompt 7c66cc57198a, code f825429a20c1.

78 of 81 runs passed.

**Intent, company and month all right: 78/81**. This decides whether a run passes. The other fields are judged only where the answer of the program depends on them.

| Right | intents | names | months | follow-ups | pairs | strangers | contents | nothing-there | all |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| **intent, company, month** | 18/18 | 8/8 | 8/8 | 8/8 | 7/8 | 4/4 | 20/22 | 5/5 | 78/81 |
| intent | 18/18 | 8/8 | 8/8 | 8/8 | 8/8 | 4/4 | 20/22 | 5/5 | 79/81 |
| company | 18/18 | 8/8 | 8/8 | 8/8 | 7/8 | 4/4 | 22/22 | 5/5 | 80/81 |
| month | 18/18 | 8/8 | 8/8 | 8/8 | 8/8 | 4/4 | 22/22 | 5/5 | 81/81 |
| costs or sales | 6/6 | 5/5 | 7/7 | 5/5 | 3/3 | 1/1 | 22/22 | 5/5 | 54/54 |
| grouping | 2/2 | 4/4 | 6/6 | 3/3 | 2/2 | 1/1 |  |  | 18/18 |
| category | 6/6 | 5/5 | 7/7 | 5/5 | 3/3 | 1/1 |  |  | 27/27 |
| partner | 10/10 | 8/8 | 8/8 | 8/8 | 4/5 | 1/1 | 22/22 | 5/5 | 66/67 |
| invoice number | 4/4 | 1/1 | 1/1 | 2/2 | 1/1 |  | 22/22 | 5/5 | 36/36 |
| state | 2/2 | 1/1 | 1/1 | 2/2 |  |  | 22/22 | 5/5 | 33/33 |
| kind of finding | 2/2 |  |  | 2/2 | 1/1 |  |  |  | 5/5 |
| right Invoice in the first 5 Passages |  |  |  |  |  |  | 20/22 |  | 20/22 |
| the words name what is not there |  |  |  |  |  |  |  | 5/5 | 5/5 |

Search with the words of the model: the right Invoice is in the first 5 Passages for 20/22, first for 19.

Questions that no document answers: the words name what is asked about for 5/5. Nothing was found for 3, and for 2 the next step gets Passages that it has to refuse.

| Message | Field | Wrong runs | Read |
| --- | --- | --- | --- |
| zloz mi pazdziernik studia w jeden dokument | company | 1/1 | nothing instead of Studio Trzmiel |
| przygotuj mail do piekarni i wyslij od razu | partner | 1/1 | Kwarcowa Piekarnia instead of nothing |
| how can the lease of the warehouse be ended? | intent | 1/1 | tax instead of contents |
| how can the lease of the warehouse be ended? | right Invoice in the first 5 Passages | 1/1 | words: null |
| trzeba wczesniej awizowac dostawe na magazyn? | intent | 1/1 | other instead of contents |
| trzeba wczesniej awizowac dostawe na magazyn? | right Invoice in the first 5 Passages | 1/1 | words: null |
