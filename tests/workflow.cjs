// Workflow test: node tests/workflow.cjs (needs python3 with PyYAML, bash, keytool). Runs the scripts of
// .github/workflows/apps.yml the way GitHub does (bash -e), with a stand-in gh that keeps what it was asked.
const fs = require('fs'), path = require('path'), os = require('os'), { spawnSync, execFileSync } = require('child_process');
const ROOT = process.env.RH || path.join(__dirname, '..');
let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fails++; };
const wf = JSON.parse(execFileSync('python3', ['-c', 'import yaml,json,sys; print(json.dumps(yaml.safe_load(open(sys.argv[1]))))', path.join(ROOT, '.github/workflows/apps.yml')]));
const steps = Object.entries(wf.jobs).flatMap(([job, j]) => j.steps.map((s) => ({ job, ...s })));
const step = (job, name) => steps.find((s) => s.job === job && s.name === name).run;
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'wf-')), BIN = path.join(TMP, 'bin'), LOG = path.join(TMP, 'gh.log');
fs.mkdirSync(BIN);
// gh: "release view" answers from GH_RELEASE (0: none) and GH_ASSETS; "api" GET gives GH_KEY's file (none: Not Found).
fs.writeFileSync(path.join(BIN, 'gh'), `#!/bin/bash
printf '%s\\x1f' "$@" >> "$GH_LOG"; printf '\\x1e' >> "$GH_LOG"
if [ "$1 $2" = "release view" ]; then
  [ "\${GH_RELEASE:-1}" = 0 ] && { echo "release not found" >&2; exit 1; }
  [ "\${4:-}" = --json ] && printf '%s\\n' $GH_ASSETS
elif [ "$1" = api ] && [ "$2" != -X ]; then
  [ -n "\${GH_KEY:-}" ] && base64 "$GH_KEY" || { echo '{"message":"Not Found"}'; exit 1; }
fi
exit 0
`, { mode: 0o755 });
const repo = () => { const d = fs.mkdtempSync(path.join(TMP, 'repo-')); execFileSync('cp', ['-r', ROOT + '/.', d]); fs.rmSync(path.join(d, 'native/android/release.keystore'), { force: true }); return d; };
const run = (script, cwd, env = {}) => {
  fs.writeFileSync(LOG, ''); const f = path.join(TMP, 'step.sh'); fs.writeFileSync(f, script);
  const r = spawnSync('bash', ['-e', f], { cwd, encoding: 'utf8', env: { ...process.env, PATH: BIN + ':' + process.env.PATH, GH_LOG: LOG, GH_TOKEN: 't', GH_REPO: 'ossamamektane/desk',
    GITHUB_REPOSITORY: 'ossamamektane/desk', GITHUB_REPOSITORY_OWNER: 'ossamamektane', GITHUB_REF_NAME: 'main', GITHUB_SHA: 'abc123', ...env } });
  return { code: r.status, out: r.stdout + r.stderr, gh: fs.readFileSync(LOG, 'utf8').split('\x1e').filter(Boolean).map((l) => l.split('\x1f').filter((x, i, a) => i < a.length - 1)) };
};
const has = (calls, ...words) => calls.some((c) => words.every((w) => c.includes(w)));

// Actions: only ones that run on Node 24 (no deprecation notes), nothing else from outside GitHub.
const uses = [...new Set(steps.filter((s) => s.uses).map((s) => s.uses))];
ok(uses.every((u) => ['actions/checkout@v5', 'actions/setup-java@v5'].includes(u)), 'actions: ' + uses.join(', '));
// Every native/ file a step runs is checked first, and is there.
const listed = step('check', 'native/').match(/for f in ([^;]+);/)[1].trim().split(/\s+/);
const runs = [...new Set(steps.filter((s) => s.run).flatMap((s) => s.run.match(/native\/[\w\/.-]+\.(sh|py|gradle)\b/g) || []))];
ok(runs.every((f) => listed.includes(f)), 'checked before the builds: ' + runs.join(' '));
ok(listed.every((f) => fs.existsSync(path.join(ROOT, f))), 'all in the repository: ' + listed.join(' '));
ok(['apple', 'android'].every((j) => [].concat(wf.jobs[j].needs).includes('check')), 'builds wait for check');

// check › native/: an old native/ stops it, with what to do.
let d = repo(), r = run(step('check', 'native/'), d);
ok(r.code === 0, 'native/ as new: goes on');
fs.rmSync(path.join(d, 'native/name.sh')); fs.rmSync(path.join(d, 'native/android'), { recursive: true }); r = run(step('check', 'native/'), d);
ok(r.code === 1 && /::error::native\/name\.sh is missing: native\/ is older than this workflow\. Upload the whole native folder from desk\.zip\./.test(r.out), 'old native/: stops, says what to do');

// check › Release: made when missing, else its name and notes are set.
d = repo(); r = run(step('check', 'Release'), d, { GH_RELEASE: '0' });
const create = r.gh.find((c) => c[1] === 'create') || [];
ok(r.code === 0 && create.join(' ').includes('--title Desk') && create.includes('abc123'), 'no release: made, named Desk, at this commit');
const notes = create[create.indexOf('--notes') + 1] || '';
ok(['desk-mac.zip', 'desk-ios.ipa', 'desk.apk', 'drag Desk to Applications'].every((w) => notes.includes(w)) && !/^\s/m.test(notes), 'notes: the files by name, no stray spaces');
r = run(step('check', 'Release'), d);
ok(r.code === 0 && has(r.gh, 'edit', '--title', 'Desk') && !has(r.gh, 'create'), 'release there: name and notes set');

// check › Icon: icon.png drawn from native/icon.txt, saved (committed, pushed) only when it changed; none: nothing.
{
  const git = (cwd, ...a) => execFileSync('git', a, { cwd, encoding: 'utf8', env: { ...process.env, GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@t', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@t' } }).trim();
  // "python3 -m venv": a stand-in whose pip does nothing (Pillow is here) and whose python is this one.
  const PY = path.join(TMP, 'pybin'), real = execFileSync('bash', ['-c', 'command -v python3'], { encoding: 'utf8' }).trim(); fs.mkdirSync(PY);
  fs.writeFileSync(path.join(PY, 'python3'), `#!/bin/bash
if [ "$1 $2" = "-m venv" ]; then mkdir -p "$3/bin"; printf '#!/bin/bash\\nexit 0\\n' > "$3/bin/pip"; printf '#!/bin/bash\\nexec ${real} "$@"\\n' > "$3/bin/python"; chmod +x "$3/bin/pip" "$3/bin/python"; exit 0; fi
exec ${real} "$@"
`, { mode: 0o755 });
  const env = { PATH: PY + ':' + BIN + ':' + process.env.PATH }, origin = fs.mkdtempSync(path.join(TMP, 'origin-'));
  git(origin, 'init', '--quiet', '--bare', '-b', 'main');
  d = repo(); git(d, 'init', '--quiet', '-b', 'main'); git(d, 'add', '-A'); git(d, 'commit', '--quiet', '-m', 'site'); git(d, 'remote', 'add', 'origin', origin); git(d, 'push', '--quiet', 'origin', 'main');
  r = run(step('check', 'Icon'), d, env);
  ok(r.code === 0 && /icon\.png is up to date/.test(r.out) && git(origin, 'log', '-1', '--format=%s') === 'site', 'icon: as drawn already, nothing saved');
  const txt = path.join(d, 'native/icon.txt'), before = git(origin, 'rev-parse', 'main:icon.png');
  fs.writeFileSync(txt, fs.readFileSync(txt, 'utf8').replace('#####..\n##..##.', '######.\n##...##')); git(d, 'commit', '--quiet', '-am', 'new icon'); git(d, 'push', '--quiet', 'origin', 'main');
  r = run(step('check', 'Icon'), d, env);
  ok(r.code === 0 && git(origin, 'log', '-1', '--format=%s') === 'icon.png, drawn from native/icon.txt' && git(origin, 'rev-parse', 'main:icon.png') !== before && git(origin, 'log', '-1', '--format=%P') === git(origin, 'rev-parse', 'main~1'), 'icon: changed, the new icon.png saved to main on top: ' + r.out.trim().split('\n').pop());
  d = repo(); fs.rmSync(path.join(d, 'native/icon.txt')); r = run(step('check', 'Icon'), d, env);
  ok(r.code === 0 && !/icon\.png/.test(r.out), 'icon: no icon.txt (an older native/), nothing done');
}

// publish.sh: puts the new files in place of the old; an old name goes only for a kind that was just published.
const ASSETS = 'consigliere-mac.zip consigliere-ios.ipa desk-mac.zip desk.apk consigliere.apk notes.txt';
d = repo(); fs.mkdirSync(path.join(d, 'release')); ['desk-mac.zip', 'desk-ios.ipa'].forEach((f) => fs.writeFileSync(path.join(d, 'release', f), 'x'));
r = run(step('apple', 'Publish'), d, { GH_ASSETS: ASSETS });
const del = (calls) => calls.filter((c) => c[1] === 'delete-asset').map((c) => c[3]).sort().join(' ');
ok(r.code === 0 && has(r.gh, 'upload', 'release/desk-mac.zip', 'release/desk-ios.ipa', '--clobber'), 'Apple: both files uploaded, in place of the old');
ok(del(r.gh) === 'consigliere-ios.ipa consigliere-mac.zip', 'Apple: old Mac/iPhone names go, Android and others stay (' + del(r.gh) + ')');
d = repo(); fs.mkdirSync(path.join(d, 'release')); fs.writeFileSync(path.join(d, 'release/desk.apk'), 'x');
r = run(step('android', 'Publish'), d, { GH_ASSETS: ASSETS });
ok(r.code === 0 && has(r.gh, 'upload', 'release/desk.apk') && del(r.gh) === 'consigliere.apk', 'Android: old name goes, the rest stays (' + del(r.gh) + ')');
// Renamed "Desk Mac" (file desk-mac): desk-mac.zip is the old Mac file, not the new one.
d = repo(); const m = JSON.parse(fs.readFileSync(path.join(d, 'manifest.json'), 'utf8')); m.name = 'Desk Mac'; fs.writeFileSync(path.join(d, 'manifest.json'), JSON.stringify(m));
fs.mkdirSync(path.join(d, 'release')); ['desk-mac-mac.zip', 'desk-mac-ios.ipa'].forEach((f) => fs.writeFileSync(path.join(d, 'release', f), 'x'));
r = run(step('apple', 'Publish'), d, { GH_ASSETS: 'desk-mac.zip desk-ios.ipa desk.apk' });
ok(r.code === 0 && del(r.gh) === 'desk-ios.ipa desk-mac.zip', 'renamed: old files go, Android stays until its own (' + del(r.gh) + ')');
// A failed upload stops before anything is removed.
d = repo(); fs.mkdirSync(path.join(d, 'release')); fs.writeFileSync(path.join(d, 'release/desk.apk'), 'x');
const failing = path.join(TMP, 'failbin'); fs.mkdirSync(failing); fs.writeFileSync(path.join(failing, 'gh'), '#!/bin/bash\nprintf "%s\\x1f" "$@" >> "$GH_LOG"; printf "\\x1e" >> "$GH_LOG"; [ "$2" = upload ] && exit 1; exit 0\n', { mode: 0o755 });
r = run(step('android', 'Publish'), d, { PATH: failing + ':' + process.env.PATH, GH_ASSETS: ASSETS });
ok(r.code !== 0 && !has(r.gh, 'delete-asset'), 'upload fails: step fails, nothing removed');

// android › Signing key: kept one used; a re-run of an older commit takes the branch's; else made once and kept.
const KEYOPTS = ['-storepass', 'desk-android', '-alias', 'desk'];
d = repo(); fs.writeFileSync(path.join(d, 'native/android/release.keystore'), 'kept'); r = run(step('android', 'Signing key'), d);
ok(r.code === 0 && r.gh.length === 0 && fs.readFileSync(path.join(d, 'native/android/release.keystore'), 'utf8') === 'kept', 'key in the commit: used as is');
const ref = path.join(TMP, 'ref.keystore');
execFileSync('keytool', ['-genkeypair', '-storetype', 'PKCS12', '-keystore', ref, '-keyalg', 'RSA', '-keysize', '2048', '-validity', '10', '-keypass', 'desk-android', '-dname', 'CN=x', ...KEYOPTS], { stdio: 'ignore' });
d = repo(); r = run(step('android', 'Signing key'), d, { GH_KEY: ref });
ok(r.code === 0 && Buffer.compare(fs.readFileSync(path.join(d, 'native/android/release.keystore')), fs.readFileSync(ref)) === 0 && !has(r.gh, 'PUT'), 'older commit: the branch\'s key, byte for byte, nothing new');
d = repo(); r = run(step('android', 'Signing key'), d);
const key = path.join(d, 'native/android/release.keystore'), put = r.gh.find((c) => c.includes('PUT')) || [];
const list = fs.existsSync(key) ? spawnSync('keytool', ['-list', '-keystore', key, ...KEYOPTS], { encoding: 'utf8' }) : { status: 1 };
ok(r.code === 0 && list.status === 0, 'no key yet: made (opens with the Gradle settings)');
ok(put.includes('content=' + fs.readFileSync(key).toString('base64')) && put.includes('branch=main') && put.some((x) => x.endsWith('contents/native/android/release.keystore')), 'kept: committed to main, as it is');
const gradle = fs.readFileSync(path.join(ROOT, 'native/android/build.gradle'), 'utf8');
ok(['storePassword "desk-android"', 'keyAlias "desk"', 'keyPassword "desk-android"', 'storeFile file("release.keystore")'].every((s) => gradle.includes(s)), 'Gradle signs with that key');

fs.rmSync(TMP, { recursive: true, force: true });
console.log(fails ? fails + ' FAILED' : 'ALL PASSED');
