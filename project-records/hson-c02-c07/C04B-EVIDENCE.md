# C04b · Closed editable custody

The closed recipient now includes local browser children in the footprint of a previously installed editable leaf. The retiring branch still needs a previously identified root. Any independent native mapping in that branch refuses retirement. A retained successor peer also blocks removal. The separate withdrawal traversal uses the same installed-editor check and can still retire other safe peers if an overlap prevents completion. Compensation retains its exact placement checks.

[Durable browser regression](../../tests/browser/closed-editable-custody.mjs) · [Browser observations](C04B-BROWSER.json)

## Observed behavior before teardown

| Journey | Before C04b | With C04b |
| --- | --- | --- |
| Ordinary direct and closed input control | Visible, target disconnected, original sibling and Session retained. | Same results. |
| Dirty closed plaintext leaf deletion | Accepted 4 and realized 3. The draft stayed connected under concealment. No Session retained. | Accepted and realized 4. Draft disconnected and owner section, styled sibling and Event retained. One Session. |
| Dirty closed rich editor ancestor deletion | Accepted 4 and realized 3. The draft and section stayed connected under concealment. No Session retained. | Accepted and realized 4. Draft and section disconnected. The original sibling and Event retained. One Session. |
| Closed removal hook throws after the native write | Editable custody refused before the hook ran. | Compensation reinserted the original node with its original first text child. Recovery realized revision 4, kept one Session and showed the successor. |
| Closed grant contraction while a dirty leaf is present | Accepted state stayed at 3. CSS, Event and Session resources released. The draft and its section stayed connected and concealed. | Actual grant update withdrew the presentation while the authority still had the editor at revision 3. Draft and section disconnected, no CSS, one listener removal, zero peers, Events and Sessions. Concealment was lifted. The grant-change notification remained. |
| Independent mapped native branch under a closed editor | Historical ownership controls in C01 and the P14 records. | Exact foreign native mapping and predecessor placement survived refusal. Withdrawal removed independent safe peers and retained the obstructing foreign branch under concealment. |

The hosted journeys used real headless Chrome 159.0.8154.58, trusted input, the compiled public application host and the built-in closed asset. The independent mapping test used the compiled native owner and link registry in one browser bundle. It supplied no hosted grant claim. The replacement in failed-write recovery retains the successor content and may replace native peers. No draft transfer guarantee is asserted.

## Commands and artifact identity

The pre-fix and corrected runs used one assembled compiled worktree copy in a private temporary directory. The pre-fix closed byte producer was the existing opt-in script. The candidate changed only the emitted browser-native module in that copy, using the tracked source and TypeScript transpilation, then called the standard closed asset builder with the same empty deployment pin list. Its manifest bound the exact served asset. Shared build outputs were left available to the other programme work. This scoped comparison carries no certificate or full final-build claim.

| Artifact | SHA-256 |
| --- | --- |
| Ordinary in both runs | `f785b665c3c115198ed5a8c7752a1ab0364ccbf8bbc694a209adecb37a5ed706` |
| Closed before correction | `be95fe7519fe3d0a32653122a6271c462c014981b88f6c893afdbc9f7384b5e0` |
| Closed after correction | `58c0b18f4dc639cced9aa26152d829f7e206ca8bcc3ea8d921e4c8887ff71cf1` |
| Corrected native source | `a8193e6d92578b8d94c2386c20c62a65b39690af6b2466944f6da0ed18613084` |

The first attempted run rejected the fixture's missing separator before opening a browser. The corrected pre-fix comparison passed both controls and reproduced four closed failures. The candidate first passed all six hosted journeys. After adding the mapped negative control the suite reported eight passing TAP results, including the enclosing hosted test. No skips or timeouts.

To rerun from an isolated checkout with both locked toolchains prepared, build with the existing closed switch and all optional Schema image and pin inputs absent. The witness selects the ordinary or closed deployment for each case and restores the process environment during cleanup.

```sh
env -u HSON_P14_SCHEMA_IMAGES -u HSON_P14_SCHEMA_PINS -u HSON_P14_SCHEMA_DEFINITIONS HSON_P14_M7_CANDIDATE=1 npm run build
node --test tests/browser/closed-editable-custody.mjs
```
