# E10 — Context selection from the repository index

- **Date**: 2026-12-29
- **Status**: Run once. The hypothesis held for questions that name something in the
  code and **failed for questions in plain words**. No model was called, so this
  measures whether the right file is found, not whether a task is done better.

## Hypothesis

Given a question about this repository, selection from the index (`selectContext`)
puts every file needed to answer it among the files it describes, inside 2000 estimated
tokens, for at least 80% of questions of each kind.

## Baseline

Reading files whole, which is what an agent without an index does. Two figures, both
estimated at four characters per token:

- **Required files whole**: the tokens of reading exactly the labelled files. This is
  the least a file-reading agent could spend, and only if it already knew which files.
- **Selected files whole**: the tokens of reading every file the selection describes.

## Method

Script: `experiments/e10-context-selection.ts <repository root>`, with
`WARREN_TEST_DATABASE_URL` pointing at a scratch database, which it wipes.

It starts Warren in the same process, indexes the repository with the TypeScript
backend, then runs `selectContext` for each of 20 questions at budgets of 500, 1000,
2000 and 4000 tokens, with the default of 12 files. Each question is labelled with the
file or files that hold its answer. Ten questions **name** a function or class
(`How does submitBatch replace the symbols of a file?`); ten are in **plain words**
(`How are events relayed from the outbox to the broker?`).

A question counts as answered when every labelled file is among the described files.

Subject: this repository's work tree at `a6c35af` plus this change, 1275 files, 5222
symbols, 2815 import edges. One Windows 11 laptop, PostgreSQL 17 in a container on the
same machine.

Limits of the method, which matter for reading the result:

- **The questions and labels were written by the author of the selector**, who knows
  how it ranks. They were fixed before the first run and not changed after it, and the
  selector was not changed after seeing the result. An independent question set would
  be a better test.
- **Twenty questions, one repository.** The percentages below move by five points per
  question.
- **Finding the file is not answering the question.** The selection is an outline:
  names and line ranges. The agent still has to read the lines.
- **Token counts are estimates**, not a tokenizer's count.

## Result

At a budget of 2000 tokens:

| Questions  | Answered | Mean tokens selected | Required files whole | Selected files whole |
| ---------- | -------- | -------------------- | -------------------- | -------------------- |
| Named (10) | 10       | 1475                 | 1868                 | 23 247               |
| Plain (10) | 6        | 1381                 | 2567                 | 20 489               |
| All (20)   | 16       | 1428                 | 2217                 | 21 868               |

By budget, all 20 questions:

| Budget | Answered | Named | Plain | Mean tokens selected |
| ------ | -------- | ----- | ----- | -------------------- |
| 500    | 14       | 10    | 4     | 493                  |
| 1000   | 15       | 10    | 5     | 965                  |
| 2000   | 16       | 10    | 6     | 1428                 |
| 4000   | 16       | 10    | 6     | 1435                 |

A selection took about 80 ms on average, all of it requests to Warren on the same
machine.

For named questions the labelled file was ranked first in nine of ten and second in the
other (`clientIp`, behind a lint rule of the same name).

The four plain questions it missed at every budget:

| Question                                                   | Labelled file                              |
| ---------------------------------------------------------- | ------------------------------------------ |
| How are model calls paced against provider rate limits?    | `apps/warren/src/governor/scheduler.ts`    |
| How are credentials masked before they are logged?         | `apps/warren/src/secrets.ts`               |
| How does mounting a sub-app keep its scoped guards?        | `packages/core/src/runtime/sub-app.ts`     |
| How does the indexer turn an import specifier into a file? | `apps/warren-compute/src/index/resolve.ts` |

In each, the words of the question are not in the names the file declares
(`scrub`, `admit`, `Resolver`), though three of the four are in the file's path.
Where plain questions did succeed the labelled file was often far down the list (rank
5, 9, 10 and 11 in four of the six), so a smaller file limit would have lost them.

## Conclusion

- **Named questions: held.** 10 of 10, already at 500 tokens.
- **Plain questions: failed.** 6 of 10 against the 80% asked for.
- **The saving is in not searching, not in not reading.** The outline costs about as
  much as reading the right file whole (1428 against 2217 tokens on average, and more
  than the file in 9 of 20 questions). Against reading every candidate it is about
  fifteen times smaller. An agent that already knows the file gains nothing from it.
- **This is not the measurement the Governor's stage D asks for.** That needs cost and
  result quality on a real workload with a model. Stage D stays planned.

What the result suggests trying next, none of it done:

1. Match the question's words against file paths, which would have found three of the
   four misses. The index has no route for it yet.
2. Search file contents with `code.search` for words that match no name.
3. Run the same questions through a real agent, with and without the tools, and compare
   tokens spent and answers given.

## Reproduce

```sh
docker compose -f apps/warren/compose.yml up -d --wait
cd apps/warren
WARREN_TEST_DATABASE_URL=postgres://... bun experiments/e10-context-selection.ts ../..
```

The script prints the index size, one line per question at the 2000-token budget, and a
summary per budget.
