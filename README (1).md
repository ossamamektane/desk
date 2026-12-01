# Belongings

Keep track of things to get and things already owned. Each view groups items into Exact Brand and Any Brand. Add a new item directly to either view. In To Get, check an item to move it to Owned; uncheck it there to move it back. Edit can also change its status without deleting it. An exact-brand item can include its brand in its name; a separate brand name is optional. The initial items and their ownership status come from the supplied list. Notes are optional, and deletion asks for confirmation. Records made before status was added are treated as To Get.

Data is saved on the device and syncs through Desk's existing worker to `apps/belongings/data.json` on the repository's `data` branch. Settings > Export downloads the data. Sync merges independent items, keeps deletions, and resolves simultaneous changes to the same item using the latest timestamp. Changes made in an open editor are protected if that item has already changed on another device. A damaged or unsupported remote file is never overwritten. The two catalog apps share `/catalog.js`; include that file when deploying.

The initial list is also present in `config.js`, part of the deployed app files; deleting an item in the app does not erase that original copy from the repository or its history.
