# E10 — Context selection from the repository index

- **Date**: 2026-12-29
- **Status**: Run three times. The hypothesis held for questions that name something in the
  code and **failed for questions in plain words**, 6 of 10. After the selector was
  changed to match words against file paths it found 7 of 10
  ([Second run](#second-run-with-path-matching)), and with a search of file contents
  8 of 10 ([Third run](#third-run-with-a-search-of-contents)). That reaches the 80%
  asked for at 2000 tokens, but neither later run is a clean test of it. No
  model was called, so this measures whether the right file is found, not whether a
  task is done better.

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

What the result suggests trying next:

1. Match the question's words against file paths. Done afterwards: see the second run.
   The estimate made here, that it would find three of the four misses, was wrong; it
   found two.
2. Search file contents with `code.search` for words that match no name. Done
   afterwards: see the third run.
3. Run the same questions through a real agent, with and without the tools, and compare
   tokens spent and answers given.

## Second run, with path matching

2026-12-30. `selectContext` now also asks the index for files whose path contains a
word of the question (the word as written, and without a plural or verb ending), and
scores a file's own name above a directory name above a part of a name. A word found in
more than 40 paths is not used. The questions and labels are the ones of the first run.

**This run is not a clean test.** The selector was changed after its misses on these
same questions had been read, which the first run's method ruled out. The scoring was
written once and not adjusted after this run, but an improvement on the questions that
motivated the change proves little about other questions.

Subject: the work tree at `3ae1c68` plus this change, 1289 files, 5301 symbols, 2854
import edges. Same machine.

| Budget | Answered | Named | Plain | Mean tokens selected | First run, answered |
| ------ | -------- | ----- | ----- | -------------------- | ------------------- |
| 500    | 16       | 10    | 6     | 485                  | 14                  |
| 1000   | 16       | 10    | 6     | 949                  | 15                  |
| 2000   | 17       | 10    | 7     | 1410                 | 16                  |
| 4000   | 17       | 10    | 7     | 1435                 | 16                  |

At 2000 tokens, the plain questions that changed:

| Question                                                   | First run | Second run                   |
| ---------------------------------------------------------- | --------- | ---------------------------- |
| How does mounting a sub-app keep its scoped guards?        | Missed    | Found, ranked first          |
| How does the indexer turn an import specifier into a file? | Missed    | Found, ranked eighth         |
| How do worker heartbeats and lease expiry work?            | Found     | **Missed**: one of two files |
| How are model calls paced against provider rate limits?    | Missed    | Missed                       |
| How are credentials masked before they are logged?         | Missed    | Missed                       |

- **Two found, one lost.** The lost question needs two files. Files with `worker` or
  `lease` in their path now take places among the twelve, and `tasks/store.ts`, which
  holds lease expiry and has neither word in its path, no longer fits.
- **Ranks improved where the file was already found**: the labelled file is first in
  five of the seven answered plain questions, against one of six before.
- **The two still missed share no word with their file's path or names**
  (`scheduler.ts` for pacing, `secrets.ts` for masking). Only a search of contents or
  of meaning would find them.
- A selection took about 108 ms, against about 80 ms: up to 20 more requests.
- The mean cost of reading the required files whole is 2275 tokens here against 2217 in
  the first run, because the files themselves changed between the runs.

The conclusion above stands: named questions hold, plain questions do not reach 80%,
and stage D stays planned.

## Third run, with a search of contents

2026-12-30. `selectContext` takes an optional search of file contents. It is asked
about the words of the question, at most five, of which no form found a declared name
or a path, and a file that mentions one gains a little. The search here is
`contentSearch` of the compute app: `code.search` for the word at the start of a word,
ignoring case, giving up on a word found in more than 40 files. Warren's index still
holds no contents: the files are read where the selection runs.

Like the second run, **this is not a clean test**: the questions are the ones whose
misses suggested the change. The rule (which words, how many files) was written before
this run and not adjusted after it.

Subject: the work tree at `b28a0e2` plus this change, 1291 files, 5311 symbols, 2860
import edges. Same machine. Both columns are from this tree, run one after the other.

| Budget | Without contents: answered (plain) | With contents: answered (plain) |
| ------ | ---------------------------------- | ------------------------------- |
| 500    | 16 (6)                             | 16 (6)                          |
| 1000   | 16 (6)                             | 16 (6)                          |
| 2000   | 17 (7)                             | 18 (8)                          |
| 4000   | 17 (7)                             | 18 (8)                          |

- **One more question answered**: `How do worker heartbeats and lease expiry work?`,
  the one the second run lost. `expiry` is in no name and in few files, and
  `tasks/store.ts` is one of them. Its two files are ranked ninth and tenth of twelve.
- **Nothing else moved**, named questions included.
- **The two misses it was meant for are still missed**, for reasons the search cannot
  help:
  - Pacing: `scheduler.ts` never says `paced`. The other words of the question
    (`provider`, `rate`, `limits`, `model`, `calls`) are all in names or paths, so
    they are not searched for, and each is in 87 to 379 files anyway.
  - Masking: `secrets.ts` does say `mask`, but so do 40 other files, one more than
    the limit, so the word is dropped as too common.
- **Cost**: a selection took about 250 ms against about 110 ms, and about 330 ms for
  plain questions. Each word searched reads every file until it has seen too many.
- At 500 and 1000 tokens nothing changes: the files found this way rank low and do not
  fit.

Plain questions now reach 8 of 10 at 2000 tokens, which is the 80% the hypothesis asked
for. That is one question's difference on a set the selector was changed against twice,
so it does not establish the hypothesis. What it does show is that the two remaining
misses need either different words in the question or a search by meaning. Stage D
stays planned.

## Reproduce

```sh
docker compose -f apps/warren/compose.yml up -d --wait
cd apps/warren
WARREN_TEST_DATABASE_URL=postgres://... bun experiments/e10-context-selection.ts ../..
```

Add `--content` after the root for the third run. The script prints the index size, one line per question at the 2000-token budget, and a
summary per budget.
