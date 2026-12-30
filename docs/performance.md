# Performance ledger

Where the time in BunnyTS was measured, what was tried, and which implementation each
place keeps. The language of a piece of code is decided here by a comparison, not by
preference: TypeScript on Bun, Rust or Blood, whichever a record shows is fastest with the
same answers. The method is [ADR 0003](adr/0003-experiment-method.md); the procedure is
in `.agents/skills/bunny-perf-survey` and `.agents/skills/bunny-perf-language-choice`, and
the `performance-engineer` agent (`.claude/agents/performance-engineer.md`) follows both.

Numbers in one row come from one machine and are comparable only with each other. A row
says what would re-open it; without that, a settled row is not measured again.

| Fact           | Value                                                       |
| -------------- | ----------------------------------------------------------- |
| Last full pass | Not yet run: the rows below come from single investigations |
| Records        | `docs/performance/records/`                                 |
| Kernels        | `docs/performance/kernels/`                                 |

## Decisions

| Place                                                     | Date       | Compared (median)                                                                                                                                                                                                    | Kept                         | Record                                          | Re-open when                                                                                         |
| --------------------------------------------------------- | ---------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------- | ----------------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| `apps/warren-compute`: `content.hash`, 1000 files, 5.3 MB | 2026-12-30 | TypeScript 16 files at once, in process: 25.2 ms. TypeScript one at a time: 171.1 ms. Rust kernel, process per call, 8 threads: 28.9 ms; 1 thread: 76.1 ms. Blood 0.0.26 backend program, process per call: 138.6 ms | TypeScript, 16 files at once | [PERF-0001](performance/records/PERF-0001.json) | Requests of 50 000 files or more become usual, or a native backend can stay running between requests |

## Notes on the rows

### PERF-0001

- Windows 11, warm file cache, this repository as input. 30 randomized blocks.
- SHA-256 of the 5.3 MB already in memory is 2.8 ms. The work is opening files, so the
  language of the hashing loop is not what is being compared; how many files are open at
  once is.
- Rust with 8 threads is level with TypeScript (3.3 ms slower, interval −0.2 to 4.3, not
  distinguishable from zero) while paying a process start each call. It is a kernel
  without the protocol, the limits or the deadline, so the real backend would be no
  faster than this.
- The Blood program reads one file after another. Whether Blood can read several at once
  was not tried.
- The TypeScript variant measured is the one in
  [#89](https://github.com/Bonafe-org/bunnyts/pull/89). The Blood program is the one on
  `feat/warren-context-content` and is not on `main`.
- `variants.ts` and the record's parameters name folders of the machine the run was made
  on; to run it again, point them at a checkout.
