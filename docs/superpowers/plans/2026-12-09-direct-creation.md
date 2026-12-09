# Direct contextual creation
Approved design: Projects has + Project; selected project has + Task and History; History has + Entry. Reuse shared project/task forms and existing history editor, bounded native node search, EditorSession and application commands. Suggested owner from active Structure context (root fallback); assignee defaults to project owner. Optional explicit participant IDs. All actual data lives in shared workspace; demo read-only. Cancel and navigation respect dirty/pending saves. New records selected after successful revision; broaden scope only when needed. No new domain model.

- [ ] RED browser: direct project creation, participant selection, task assignment, contextual history capture, cancel.
- [ ] GREEN: shared form extraction, bounded owner/assignee and participant picker, creation state in AtlasController.
- [ ] Integrate contextual actions and history cancel, test existing Structure flow and native browser regression.
- [ ] Verify CI, document remaining screenshot/device review.
