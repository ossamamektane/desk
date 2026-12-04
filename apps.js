// Read README.md and AGENTS.md before changing Desk’s behavior or design.
// Desk's apps: one line each, the app's folder. The folder's name is the app: its ID (the address, #routine) and,
// with a capital first letter, its name in the bar (add name: "..." only to show something else).
// v: its version, set by the build when anything in the folder changed (tools/versions.py): Desk then reloads when
// idle with the app's newest page.
// To add an app: put its folder in apps/ (a page that works alone) and add a line here (the build adds v).
// To take an app out: delete its line (and its folder). The others don't change.
var APPS = [
  { path: "apps/routine/", v: 60 },
  { path: "apps/notes/", v: 60 },
  { path: "apps/belongings/", v: 66 },
  { path: "apps/shops/", v: 64 },
  { path: "apps/aims/", v: 61 }
];
