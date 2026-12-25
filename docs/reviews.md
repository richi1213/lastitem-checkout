# Review findings

Each slice gets one review by a fresh `reviewer` session. The verdict is mine: accepted, rejected or deferred.

| Slice | Finding                                                                                                          | Severity | Verdict  | Reason or commit                                                                    |
| ----- | ---------------------------------------------------------------------------------------------------------------- | -------- | -------- | ----------------------------------------------------------------------------------- |
| 1     | A browser test run killed during the error state test leaves `products` renamed, and integration tests then fail | Low      | Accepted | Fixed in the slice 1 commit: the repair runs before the migrations, for both suites |
| 1     | No check fails if the Compose job stops seeding products                                                         | Low      | Accepted | Fixed in the slice 1 commit: CI checks that there are 8 products                    |
