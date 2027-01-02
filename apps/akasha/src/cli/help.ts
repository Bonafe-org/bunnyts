/** The help text, which is also the reference for what the command accepts. */

export const HELP = `akasha — find code that could be faster, test alternatives, and propose the change

Usage: akasha <command> [options]

Read code (nothing is run)
  analyze <path>              List functions and what the rules could rewrite
  inspect <file>              The same for one file, with its syntax tree and earlier evidence
  rules                       The rules, with their conditions

Run experiments (this runs the function, with your rights, like a test does)
  experiment <file>           Generate, check and measure alternatives for one function
  benchmark <experiment-id>   Measure the same candidates again
  report <experiment-id>      Show a stored experiment
  optimize <file>             An experiment, then a proposal if something is worth it
  runtimes                    What can run implementations on this machine

Change code
  propose <experiment-id>     Make a proposal from an experiment
  approve <proposal-id>       Record that a person agrees with a proposal
  apply <proposal-id>         Write an approved proposal to the source file
  rollback <proposal-id>      Put the earlier text back

Options
  --root <dir>                Project to work in; nothing outside is touched (default: here)
  --json                      Print one JSON document instead of text
  --function <name>           The function, when a file has more than one
  --seed <n>                  Seed for inputs, search and order (default: 1)
  --budget <n>                Candidates to try at most (default: 32)
  --time-budget <seconds>     Start no new generation after this long (default: 120)
  --strategy <name>           auto, exhaustive, random or evolve (default: auto)
  --cases <n>                 Inputs to compare each candidate on (default: 200)
  --blocks <n>                Blocks to measure in (default: 24)
  --size <n>                  Length of the arrays to measure with (default: 1000)
  --no-bench                  Only generate and check; the output is the same every time
  --candidate <file>          Another way to write the function; can be repeated
  --with <file>               An experiment file with inputs or other languages
  --pick <candidate-id>       propose: a candidate other than the recommended one
  --test <command>            apply: run this after the change, and undo it if it fails
  -h, --help                  This text

Exit codes: 0 done, 1 failed, 2 wrong usage, 130 cancelled
`
