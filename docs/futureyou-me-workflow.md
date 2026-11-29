# FutureYou/Me + adversarial regression workflow

## Goal
Preserve approved playable-world artwork and mechanics while delivering original graphics and responsive arcade encounters. Use GitHub source and exact-head Actions receipts as the source of truth.

## Parallel lanes
- Main recovery: isolate failing behavior; no feature expansion into a hotfix.
- Graphics: verify geometry, materials, collision, camera, timing and both renderer paths.
- Combat: verify cue, evade, shield change, interrupted attack, recovery, reset and mission completion; test slow frames, pause, offscreen and fallback behavior.
- Build awareness: read-only monitoring of main, graphics and combat branches. Never treat a successful watcher as a successful game build.

## Adversarial check (own code only)
Challenge assumptions with deterministic input, boundary values, interrupted sequences and negative cases. Reproduce reported regressions before correcting them. Preserve existing assertions; do not bypass required checks or force a merge. Independently inspect the exact changed files and runtime artifacts before declaring release-ready.

## Handoff
For every implementation cycle record goal, current main, working head, merge base, files changed, actual test results and run links, unknowns, rollback and next gate. Re-read live refs before acting on a receipt. No secrets or private data. Keep reports compact; do not store device fingerprints or tracking identifiers.

## Release
Commit reversible changes atomically, respect concurrent branch updates, run exact-head proof, then use protected review/merge gates. New deployment and physical GPU evidence remain separate. No unlicensed game assets, fabricated test passes or unsolicited access to other repositories.
