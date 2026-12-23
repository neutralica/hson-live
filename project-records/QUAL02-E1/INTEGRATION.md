# QUAL02-E1 guarded integration

## Production integration

| Check | Result |
| --- | --- |
| Expected old local main | `963edef0a6ed0a5c7bff793a6cbd630b63feb314` / `1e655d82bb08450bf1cad6d556b1b6df405fbb3c` |
| Certified production candidate | `8b248356f4de92b5d13aae7df0589bdf60275a09` / `f4d53c1b2019de8a470ed1ad970f6a315a44f42e` |
| Main checkout | `/Users/philliphanson/.codex/worktrees/hson-eco03-integration/hson-live` |
| Candidate ref | `refs/heads/candidate/QUAL02-E0` verified at exact commit/tree |
| Receipt | `hson-integration-v1`, `attempt-zWITw1`, SHA-256 `bbe2ec3f72de0eeb7f72ca90d19aefbd0a9d72deefe11db0e4db09522bc02a80` |
| Promotion | Passed before integration; passed against `refs/heads/main` after integration |
| Transaction | Receipt lock held; clean checkout/index; `read-tree --dry-run`; candidate-ref verify and expected-old-value CAS all passed |
| Post-integration | `main` and checkout HEAD both equal `8b248356f4de92b5d13aae7df0589bdf60275a09`; tree `f4d53c1b2019de8a470ed1ad970f6a315a44f42e`; checkout clean |

The initial integration checkout was clean on `candidate/QUAL02-A`; that ref was left unchanged. Before the transaction it was moved to the expected clean `main` checkout. No other worktree had `main` checked out. The independent origin ref remained `9ade4b1daa67192caa357f35dfbb228dfce31c4b` before and after. The owner foreground checkout remained on `owner/foreground-checkpoint-2026-12-22` at `6826409d63378f19f94140dfb94a8927da34f86a`, clean throughout.

## Records-only successor

The E0 records ref is `307d876948e6b16f607c24247670edb9a9e7c380`, tree `f894abcdd0db60d7b9665eaa5de8b0b661c85e29`, directly based on the certified production candidate. E1 records are a separate records-only child. They must not be described as the original certified production commit. Verify that production paths and tree content are identical to the certified production commit before integrating the records-only child. E1 records are not covered by the ordinary production receipt.
