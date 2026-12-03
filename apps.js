// Read README.md and AGENTS.md before changing Desk’s behavior or design.
// Desk's apps: one line each. The shell (shell.js) only reads this list.
// id: used in the address (#routine) · name: shown in the bar · path: the app's folder · v: its version, set by the
// build when anything in the folder changed (tools/versions.py): Desk then reloads when idle with the app's newest page.
// To add an app: put its folder in apps/ (a page that works alone) and add a line here (the build adds v).
// To take an app out: delete its line (and its folder). The others don't change.
var CONSIGLIERE_APPS = [
  { id: "routine", name: "Routine", path: "apps/routine/", v: 53 },
  { id: "notes", name: "Notes", path: "apps/notes/", v: 52 },
  { id: "belongings", name: "Belongings", path: "apps/belongings/", v: 57 },
  { id: "shops", name: "Shops", path: "apps/shops/", v: 55 },
  { id: "aims", name: "Aims", path: "apps/aims/", v: 52 }
];
