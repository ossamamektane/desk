# Bookmarks

Save and organize sites in user-created categories. Choose a category to see its sites. Open Next opens one site at a time; switching back may be needed on a phone. Search the whole list or a category. Add, rename or delete a category; deleting one with bookmarks moves them to another category. Website names are derived from domains and only the site origin is kept. Sites must use HTTP or HTTPS.

Data is saved on the device and syncs through Desk's worker to `apps/bookmarks/data.json` on the repository's `data` branch. Settings > Export downloads the data. Sync merges independent items, preserves deletions, and resolves simultaneous changes to the same item using the latest timestamp. Editing protects against changes made to the same item on another device. Unsupported or damaged remote data is not overwritten. New installations start empty; existing synced data is preserved. The catalog apps share `/catalog.js`; include it when deploying.
