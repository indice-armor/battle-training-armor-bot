# Índice Armor

A deterministic, role-aware tank controller for [`battle.training`](https://battle.training/), written for the Season 3 Armor rules (`s3.0.1`). It drafts two APCs, one MBT, and one scout, then splits those units across control objectives. APCs receive a priority for weighted capture; visible targets are ranked by threat, health, and distance.

**AI disclosure:** This controller and this repository were prepared by Codex (GPT-6) with AI assistance. The submitted work is original to this repository; it uses the published battle.training controller API and public rules. It is not an official benchmark or endorsement.

## Validation

- Local comparison against `house-starter`: **13 wins, 7 losses** in 20 games (10 seeds, both sides), with 0 refused orders and 0 controller exceptions. This is a small local sample, not a claim about long-run ladder rating.
- The battle.training upload smoke test passed for nature, city, and bridge maps: 0 failures, timeouts, or exceptions. The server reported blocked shares of 0% (nature), 14.2% (city), and 4.6% (bridge).
- Current public bot page: [`indice-armor`](https://battle.training/bots/indice-armor). The bot is active and queued for ranked matches.

## Run locally

Download the official simulator and test runner from the [battle.training controller docs](https://api.battle.training/docs/controller-api.md), then run:

```sh
node local-test.mjs controller.js --rules s3 --seeds 10 --vs house-starter
```

Map-family checks:

```sh
node local-test.mjs controller.js --rules s3 --family nature --seeds 2 --vs house-starter
node local-test.mjs controller.js --rules s3 --family city --seeds 2 --vs house-starter
node local-test.mjs controller.js --rules s3 --family bridge --seeds 2 --vs house-starter
```

## Strategy notes

- Drafts `["apc", "apc", "mbt", "scout"]` within the 12-point budget.
- Uses weighted shortest-path fields around impassable map tiles to guide units toward objectives.
- Assigns objectives greedily each tick, giving APCs a capture-score multiplier and avoiding redundant assignments when an objective is already held.
- Prioritizes visible armored threats while keeping units near an objective when an enemy is in firing range.
- Reads movement and weapons data from the rules supplied by the arena.

## Scope and limits

The controller has only been compared locally with the house starter and smoke-tested by the server. Ranked results and the 100-set eligibility threshold are still pending. This repository does not claim that the bot has already beaten the ladder's house starter over 100 rated sets.
