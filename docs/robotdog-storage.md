# Robotdog checkpoint persistence

The shared table permits up to 5 MiB (5,242,880 bytes) of PostgreSQL
`jsonb::text` per checkpoint. This server limit was raised from 2 MiB using
`raise_robotdog_checkpoint_limit_to_5mib`; existing model data was unchanged.
The previous repeated JSON histories reached that bound at about 3,191 trials.
Do not raise the limit or reset trained policies to resolve a save failure.

`robotdog-storage.mjs` losslessly packs history field names and repeated strings.
Weights, optimizers, RNG state, attempts, rewards, and all retained history records
are restored by `unpackModel`; checkpoints still retain up to 10,000 records.
Both legacy ordinary JSON and records appended by older tabs are supported.
Wire checkpoints have `history: []` and `historyPack.rows`: database diagnostics
must count the latter when present, or decode the model first.

Local storage uses one compact model plus small sync metadata, rather than two
complete copies competing for the mobile browser quota. Metadata identifies
pending and sent checkpoints. If an HTTP write committed but its response was
lost during navigation, retries recognize that writer's checkpoint before
rebasing the newer save. Unrelated device conflicts still use CAS protection.

The worker sends the changed learner after PPO updates, plus small RNG/counter
updates after trials. This keeps navigation fallback snapshots current without
copying all five learners after every trial. Re-entry displays saved attempts and
the selected policy's cycle instead of defaulting to zero and cycle one.

Verification:

```
node --test --test-isolation=none tests/robotdog-storage.test.mjs tests/robotdog-shared.test.mjs
node scripts/verify-robotdog-reentry.cjs
```

The browser check uses a mock backend with the real 5 MiB size limit.
The lossless packing regression test also keeps 10,000 records below the former
2 MiB limit to preserve mobile efficiency. Set
`DOG_SAVED_MODEL=/path/to/model.json` to check a copy of a real saved model;
production data is never written by the test.
