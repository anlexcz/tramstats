# F2 photo schema draft

This is a destructive schema experiment for **tramstats_f2_restore only**, not a production migration. Keep the existing application pointed at the original database. The legacy application cannot read the draft schema.

Run from repository root: `powershell -ExecutionPolicy Bypass -File .\scripts\test-photo-schema.ps1`.

The test checks all non-photo table checksums before/after, empty replacement tables and the stable part key. The draft does not mark migration 004 as installed. The SQL guard blocks other databases; the client must use --abort-source-on-error. DDL is not transactional as a whole; recover from the verified dump on failure.

Design decisions: paths are relative to the private photo root; original dimensions refer to encoded source, variant dimensions to oriented output. Manual detach disables auto matching for the photo until explicitly re-enabled, preventing accidental reattachment without adding a suppression table. A part association does not require a duplicate shift association; galleries will union them. Ready status must be set by application only after all files and variants are committed. Vehicle links marked derived are recalculated from effective part assignments; manual links persist. Before releasing 004, implement compatible API/UI/read paths, preserve link source across part rebuild, remove obsolete snapshot fallbacks, test actual FK/validation behavior and backup effective Apache storage. No file removal by this draft.
