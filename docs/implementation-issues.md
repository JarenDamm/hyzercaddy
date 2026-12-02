# First-release implementation issues

Future league work is published separately as [issues #17–#25](league-issues.md); it is not part of this first-release issue sequence.

Published 2026-09-16 in [JarenDamm/hyzercaddy](https://github.com/JarenDamm/hyzercaddy/issues). Product definitions and agreed scope remain in [CONTEXT.md](../CONTEXT.md).

Issue #1's decisions and verification approach are recorded in the [technical plan](technical-plan.md). #2 is the first runnable coding slice. AFK means implementation can proceed after blockers and their approved decisions are complete; it does not authorize merging. HITL requires human decisions or release review. Issue bodies contain acceptance criteria and dependency links; use the live tracker for current status.

| Issue | Outcome | Type | Blocked by |
| --- | --- | --- | --- |
| [#1](https://github.com/JarenDamm/hyzercaddy/issues/1) | Resolve implementation choices for the first playable release | HITL | None |
| [#2](https://github.com/JarenDamm/hyzercaddy/issues/2) | Play and resume a sample group round offline on mobile | AFK | #1 |
| [#3](https://github.com/JarenDamm/hyzercaddy/issues/3) | Sign in and publish a shared course with tees and basket positions | AFK | #2 |
| [#4](https://github.com/JarenDamm/hyzercaddy/issues/4) | Find shared courses and save them for full offline play | AFK | #3 |
| [#5](https://github.com/JarenDamm/hyzercaddy/issues/5) | Create personal layouts and start rounds from them | AFK | #4 |
| [#6](https://github.com/JarenDamm/hyzercaddy/issues/6) | Randomize each hole independently with equal odds | AFK | #4 |
| [#7](https://github.com/JarenDamm/hyzercaddy/issues/7) | Choose occupied basket positions and substitute targets during a round | AFK | #5, #6 |
| [#8](https://github.com/JarenDamm/hyzercaddy/issues/8) | Apply hole par defaults, combination overrides, and round adjustments | AFK | #7 |
| [#9](https://github.com/JarenDamm/hyzercaddy/issues/9) | Edit creator-owned courses and safely refresh downloaded copies | AFK | #8 |
| [#10](https://github.com/JarenDamm/hyzercaddy/issues/10) | Report shared course errors to the course creator | AFK | #9 |
| [#11](https://github.com/JarenDamm/hyzercaddy/issues/11) | Finish rounds and review saved scorecards on the device | AFK | #8 |
| [#12](https://github.com/JarenDamm/hyzercaddy/issues/12) | Validate the complete offline flow and prepare iPhone and Android releases | HITL | #9, #10, #11 |

Deferred: general manual tee/basket-position overrides, collaborative scorecards, shared layouts, account backup/cross-device synchronization, GPS mapping/calculated distances, and a separate website. UDisc import requires supported access that has not been established; manual entry is the first-release route.
