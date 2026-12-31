# ADR 0024 — Context selection ranks by names and imports, and returns outlines

- **Status**: Accepted
- **Date**: 2026-12-29

## Problem

An agent asked about a codebase spends most of its tokens finding where to look. The
repository index (ADR 0022) can answer single questions through tools (ADR 0023), but
each question is a model turn. A model given a budget of context needs one step that
says "these are the files that matter, and this is what is in them".

## Alternatives

1. Embeddings and a vector index. Finds meaning that names do not carry. Needs an
   embedding model, which is a provider call for every file and every question, a new
   store, and a measurement nobody has made here.
2. Ask a model to choose the files. Costs the tokens this is meant to save.
3. Rank with what the index already holds: declared names, the import graph, and which
   files changed. No model, no new storage.

## Decision

Option 3, in the LangGraph adapter (`apps/warren-langgraph/src/context.ts`), because it
is about prompts and Warren's core is not.

`selectContext(reader, { query, seeds, changed, budget })`:

- takes up to ten words from the question, names from code first;
- scores files by the declarations matching each word: exact name over prefix over
  substring, exported over private, and less for a word that matches many names;
- scores files whose path contains a word of the question, the file's own name over a
  directory over a part of a name, skipping words found in more than 40 paths (added
  after E10's first run);
- when the caller gives it a search of file contents, asks it about up to five words
  that found no name and no path, and gives the files that mention one a small score
  (added after E10's second run). Warren still stores no contents: the caller reads
  the files, for example with `contentSearch` of the compute app;
- adds files named in the question or given as seeds;
- gives the import neighbours of the eight best files part of their score;
- lifts files that changed recently, without adding any for that reason alone;
- describes the best twelve as outlines with line ranges, dropping to exported
  declarations and then to nothing as the budget runs out.

It never returns more estimated tokens than `maxInputTokens - reservedTokens`. It
reports `tokensSelected` and `tokensAvoided` (against reading the chosen files whole),
also as the counters `warren.context.tokens_selected` and
`warren.context.tokens_avoided`. Both are estimates at four characters per token.

It is also a tool, `find_relevant_files`.

## Trade-offs

- **It finds names and paths, not meaning.** A question whose words are neither in a
  declared name nor in a file's path finds little. Measured in E10: 10 of 10 questions
  that name something; in plain words 6 of 10 by names alone and 7 of 10 once paths
  were matched too, which found two files and lost one, and 8 of 10 with a search of
  contents.
- **Searching contents needs the files.** It works where the worker has a checkout of
  what was indexed, costs a read of every file per word (about 140 ms more per
  selection in E10), and a failing search fails the selection instead of being
  skipped.
- **Outlines, not contents.** Warren holds no file contents, so the result says where
  to read, not what is there.
- **Model routing by task complexity is not built.** Warren's provider registry has no
  model capabilities to route on, and no workload to measure a router against.
- **`tokensAvoided` flatters.** It compares with reading every chosen file whole. E10
  shows that against reading only the right file the outline saves little.

## Security

The reader uses the caller's credential and the same route checks as any read. Names
and paths from the repository reach the model as written (ADR 0023).

## Migration

None.
