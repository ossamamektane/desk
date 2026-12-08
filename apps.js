// Read README.md and AGENTS.md before changing Desk’s behavior or design.
// Desk's apps: one line each, the app's folder. The folder's name is the app: its ID (the address, #routine) and,
// with a capital first letter, its name in the bar (add name: "..." only to show something else).
// v: its version, set by the build when anything in the folder changed (tools/versions.py): Desk then reloads when
// idle with the app's newest page.
// To add an app: put its folder in apps/ (a page that works alone); the build (tools/versions.py) adds its line.
// To take an app out: delete its folder; the build drops its line. The others don't change. Desk's intro
// ("Routine, Notes, ... in one place") and its bar are made from this list.
var APPS = [
  { path: "apps/routine/", v: 167 },
  { path: "apps/notes/", v: 144 },
  { path: "apps/belongings/", v: 151 },
  { path: "apps/shops/", v: 149 },
  { path: "apps/aims/", v: 146 }
];
