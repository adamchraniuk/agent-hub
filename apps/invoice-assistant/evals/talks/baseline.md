# Conversations: 2026-12-30T16-23-55-436Z

Made by `bun run eval:talks`. Model claude-code:haiku, 24 cases, repeat 1, day 2026-11-20, prompt 5f37c3d2fef5, code f825429a20c1.

19 of 24 runs passed.

A conversation passes when each check of it does. A substitute answer is neither good nor bad: the program refused the words of the model and showed its own.

| Group | Passed | Substitute answers |
|---|---|---|
| findings | 3/4 | 0/5 (0%) |
| sums | 4/4 | 1/6 (17%) |
| contents | 3/4 | 0/4 (0%) |
| files | 3/3 | 0/1 (0%) |
| letters | 1/4 | 0/5 (0%) |
| limits | 5/5 | 1/3 (33%) |
| **all** | 19/24 | 2/24 (8%) |

| Why the program answered instead | Answers |
|---|---|
| strange number | 1 |
| not in the passages | 1 |

| Conversation | Failed: message and check | Runs | What came instead |
|---|---|---|---|
| wrong-vat | 1: the card and its filters | 1/1 | no card |
| wrong-vat | 1: says OZ/10/2026/56 | 1/1 | not there |
| wrong-vat | 1: says 211.60 | 1/1 | not there |
| flour | 1: the card and its filters | 1/1 | no card |
| flour | 1: says /18/ | 1/1 | not there |
| flour | 1: says /MS \d\d\/2026\/215/ | 1/1 | not there |
| flour | 2: the card and its filters | 1/1 | company none instead of Kwarcowa Piekarnia |
| letter-bakery | 1: the card and its filters | 1/1 | invoices instead of companyMessage |
| letter-bakery | 1: the letter has /Telekom\p{L}* Świerszcz/iu | 1/1 | not there |
| letter-bakery | 1: the letter has OZ/10/2026/56 | 1/1 | not there |
| letter-shorter | 2: at most 75% of the words of the letter before | 1/1 | 62 words after 65 |
| letter-shorter-after-edit | 2: the letter has /rozm[oó]w/i | 1/1 | not there |
| letter-shorter-after-edit | 2: at most 75% of the words of the letter before | 1/1 | 79 words after 85 |
