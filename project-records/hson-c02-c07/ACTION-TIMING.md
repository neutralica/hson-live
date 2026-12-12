# Action completion and receipt timing

The pin can commit the actual Action result and then lose its delivery during the custom clock calls that schedule receipt retention. The original and joined calls are affected together. The defect does not require a duplicate execution.

| Controlled fault | Observed on the pinned completion path |
| --- | --- |
| First clock read after execution | A single committed execution delivered and cached an infrastructure normalization failure instead of its succeeded result. |
| Second clock read after execution | Both waiters remained pending after the terminal record was installed. A one-record limit temporarily retained two receipts. Status and cached retry could still read the successful terminal result when time recovered. |
| Scheduler registration throws | Both waiters received the successful execution result. The store expired the terminal using the existing tombstone rules. |
| Default or unfailed clock | Existing positive outcome, retention, expiry and bounded-storage tests pass. |

The cut between completion and retention needs to guarantee both waiters the actual normalized outcome and release its hold. The public options describe an upper age limit. When the configured source of time throws, the owner has two concrete receipt choices. Failing closed to the existing expiry path bounds age and denies cached retries. Keeping a terminal result under the count and byte limits preserves more cache hits while time is unavailable and needs an explicit aging rule. The actual retry or status decision remains reserved.

[R02 executable inputs and independent challenge](../../../../hson-r02/hson-live/project-records/hson-r02/authority-review/CHALLENGE.md) · [Decision and scope](DECISIONS.md)

Run the asserted delivery comparison from the repository root with:
```sh
node --import=tsx --test project-records/hson-c02-c07/receipts/action-clock-failure.test.mts
```
The two configured-clock rows are expected adverse outcomes on the unmodified completion path. The scheduler-failure row passes.
