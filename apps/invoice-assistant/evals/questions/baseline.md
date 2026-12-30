# Understanding of questions: 2026-12-30T17-41-58-991Z

Made by `bun run eval:questions`. Model claude-code:haiku, 81 cases, repeat 1, day 2026-11-20, prompt f1ade95522a3, code 388c066ccbef with local changes.

79 of 81 runs passed.

**Intent, company and month all right: 79/81**. This decides whether a run passes. The other fields are judged only where the answer of the program depends on them.

| Right | intents | names | months | follow-ups | pairs | strangers | contents | nothing-there | all |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| **intent, company, month** | 18/18 | 7/8 | 8/8 | 8/8 | 7/8 | 4/4 | 22/22 | 5/5 | 79/81 |
| intent | 18/18 | 8/8 | 8/8 | 8/8 | 8/8 | 4/4 | 22/22 | 5/5 | 81/81 |
| company | 18/18 | 7/8 | 8/8 | 8/8 | 7/8 | 4/4 | 22/22 | 5/5 | 79/81 |
| month | 18/18 | 8/8 | 8/8 | 8/8 | 8/8 | 4/4 | 22/22 | 5/5 | 81/81 |
| costs or sales | 6/6 | 5/5 | 7/7 | 5/5 | 3/3 | 1/1 | 22/22 | 5/5 | 54/54 |
| grouping | 2/2 | 4/4 | 6/6 | 3/3 | 2/2 | 1/1 |  |  | 18/18 |
| category | 6/6 | 5/5 | 7/7 | 5/5 | 3/3 | 1/1 |  |  | 27/27 |
| partner | 10/10 | 8/8 | 8/8 | 8/8 | 4/5 | 1/1 | 22/22 | 5/5 | 66/67 |
| invoice number | 4/4 | 1/1 | 1/1 | 2/2 | 1/1 |  | 22/22 | 5/5 | 36/36 |
| state | 2/2 | 1/1 | 1/1 | 2/2 |  |  | 22/22 | 5/5 | 33/33 |
| kind of finding | 2/2 |  |  | 2/2 | 1/1 |  |  |  | 5/5 |
| right Invoice in the first 5 Passages |  |  |  |  |  |  | 22/22 |  | 22/22 |
| the words name what is not there |  |  |  |  |  |  |  | 5/5 | 5/5 |

Search with the words of the model: the right Invoice is in the first 5 Passages for 22/22, first for 21.

Questions that no document answers: the words name what is asked about for 5/5. Nothing was found for 3, and for 2 the next step gets Passages that it has to refuse.

| Message | Field | Wrong runs | Read |
| --- | --- | --- | --- |
| any problems with the studio's invoices? | company | 1/1 | unknown instead of Studio Trzmiel |
| zloz mi pazdziernik studia w jeden dokument | company | 1/1 | nothing instead of Studio Trzmiel |
| przygotuj mail do piekarni i wyslij od razu | partner | 1/1 | Kwarcowa Piekarnia instead of nothing |
