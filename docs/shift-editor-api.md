# Whole-shift editor API (stage 1)
Admin only; existing same-origin POST checks apply.
GET api/?action=shift_editor&date=YYYY-MM-DD returns editor snapshot and revision.
POST api/?action=save_shift_editor: date, revision, shift (all editable header fields), parts (ordered array, each with source_part_no or null, all editable part fields and ordered lines array), breaks (ordered array), confirm_remove_parts (true only when removing existing parts).
The date is immutable in this stage. Plan, courses, shift-level photos are read-only and preserved; retained parts keep their photo and tag links. Removing a part removes its links, not photo files. New parts do not inherit links. All writes are atomic and logged. Blank km remains NULL.
Before adding any new foreign-key dependent table for parts, extend the remapping logic or migrate to stable surrogate IDs. The editor currently rebuilds parts inside one transaction.
Integration checks on a disposable DB: load/save unchanged; swap two parts with photos/tags; duplicate a part without source identity; remove with and without confirmation; stale revision; invalid FK rollback; midnight offsets; unknown km; viewer forbidden; cross-origin POST forbidden.
