# Goals

A simple list of things to accomplish, separate from Routine's repeating tasks. The initial list comes from the supplied checklist. Check a goal to move it to Accomplished; uncheck to return it to To Accomplish. Add, edit, search, or delete goals, and add optional notes. No due date or recurring schedule is implied.

Data is saved on the device and syncs through Desk's existing worker to `apps/goals/data.json` on the repository's `data` branch. Settings > Export downloads the data. The supplied goals have stable IDs and deleted goals do not reappear on another device. Sync merges independent items, keeps deletions, and resolves simultaneous changes to the same item using the latest timestamp. Changes made in an open editor are protected if the item has already changed on another device. A damaged or unsupported remote file is never overwritten. The catalog apps share `/catalog.js`; include that file when deploying.

The initial checklist is also present in `config.js`, part of the deployed app files; deleting a goal in the app does not erase that original copy from the repository or its history.
