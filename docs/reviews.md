# Review findings

Each slice gets one review by a fresh `reviewer` session. The verdict is mine: accepted, rejected or deferred.

| Slice | Finding                                                                                                          | Severity | Verdict  | Reason or commit                                                                                                    |
| ----- | ---------------------------------------------------------------------------------------------------------------- | -------- | -------- | ------------------------------------------------------------------------------------------------------------------- |
| 1     | A browser test run killed during the error state test leaves `products` renamed, and integration tests then fail | Low      | Accepted | Fixed in the slice 1 commit: the repair runs before the migrations, for both suites                                 |
| 1     | No check fails if the Compose job stops seeding products                                                         | Low      | Accepted | Fixed in the slice 1 commit: CI checks that there are 8 products                                                    |
| 2     | Reopening a cart that was empty earlier can show the empty state for one frame                                   | Medium   | Accepted | Fixed in the slice 2 commit: the cart is read again before the page is painted. Seen in the browser on a slowed CPU |
| 2     | A 51st different product breaks the cart page, and a reload then empties the cart                                | Low      | Accepted | Fixed in the slice 2 commit: a cart holds at most 50 lines, as an order does                                        |
| 2     | Add fails over plain HTTP on any host except localhost, because `crypto.randomUUID` is missing there             | Low      | Rejected | Compose listens on localhost only. Listed under known limits in the README                                          |
| 2     | Removing a line without a connection replaces the whole cart with the error state                                | Low      | Accepted | Fixed in the slice 2 commit: prices that are already loaded stay on screen                                          |
| 2     | No test fails if old prices show on reopening, or if an outdated response is used                                | Low      | Accepted | Two tests added in the slice 2 commit. Both fail when the protections are removed                                   |
