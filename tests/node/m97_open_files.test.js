'use strict';

// PolyKit files opened from Explorer, Finder or a file manager: which files count, how a command line is
// read, and that the page can only ever take a waiting file by its id and kind, once.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { TYPES, typeOf, filesFromArgv, createOpenFiles } = require('../../src/main/openFiles');
const pkg = require('../../package.json');

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'pk-open-'));
const make = (name, text = '{}') => {
  const file = path.join(tmp, name);
  fs.writeFileSync(file, text);
  return file;
};

test('every PolyKit file type is known, including decks saved before 3.0.0', () => {
  assert.equal(typeOf('a/Lab.pkaddon').kind, 'addon');
  assert.equal(typeOf('Week 3.POLYDECK').kind, 'deck');
  assert.equal(typeOf('old deck.polydeck.json').kind, 'deck');
  assert.equal(typeOf('notes.polynote').kind, 'notebook');
  assert.equal(typeOf('timer.pkwidget').kind, 'widget');
  assert.equal(typeOf('plain.json'), null);
  assert.equal(typeOf('photo.png'), null);
});

test('a command line gives only PolyKit files, resolved from the working folder', () => {
  const files = filesFromArgv(['PolyKit.exe', '--allow-file-access', 'deck.polydeck', 'readme.txt', '-psn_0_123', 'C:/x/add.pkaddon'], '/home/me');
  assert.equal(files.length, 2);
  assert.equal(files[0], path.resolve('/home/me', 'deck.polydeck'));
  assert.ok(files[1].endsWith('add.pkaddon'));
});

test('a waiting file is shown to the page once it listens, and taken once by id and kind', () => {
  const sent = [];
  const q = createOpenFiles();
  const deck = make('Cells.polydeck');
  const entry = q.add(deck);
  assert.equal(entry.kind, 'deck');
  assert.equal(entry.typeName, 'PolyKit Deck');
  assert.equal(q.add(deck).id, entry.id, 'opening the same file twice queues it once');
  assert.equal(q.add(path.join(tmp, 'missing.polydeck')), null);
  assert.equal(q.add(make('x.txt')), null);
  q.connect({ send: (e) => sent.push(e) });
  assert.equal(sent.length, 0, 'nothing is pushed before the page asks');
  assert.deepEqual(q.pending().map((f) => f.id), [entry.id]);
  const later = q.add(make('Later.pkwidget'));
  assert.deepEqual(sent.map((e) => e.id), [later.id], 'after that, new files are pushed');
  assert.throws(() => q.take(entry.id, 'addon'), /no longer waiting/, 'the kind must match');
  assert.equal(q.take(entry.id, 'deck'), deck);
  assert.throws(() => q.take(entry.id, 'deck'), /no longer waiting/, 'a file is taken once');
  assert.throws(() => q.take('not-an-id', 'widget'), /no longer waiting/);
  assert.equal(q.peek(later.id, 'widget'), path.join(tmp, 'Later.pkwidget'));
  assert.equal(q.dismiss(later.id), true);
  assert.equal(q.size(), 0);
});

test('the installers register each type with its own name and icon', () => {
  const assoc = pkg.build.fileAssociations;
  assert.ok(Array.isArray(assoc));
  for (const type of TYPES) {
    const a = assoc.find((x) => x.ext === type.ext.slice(1));
    assert.ok(a, `${type.ext} is registered`);
    assert.equal(a.description, type.name, 'the name Explorer shows as the file type');
    assert.match(a.name, /^PolyKit\.[A-Z][a-z]+$/, 'a Windows file class like PolyKit.Deck');
    assert.equal(a.mimeType, type.mime);
    assert.equal(a.role, 'Editor');
    for (const ext of ['ico', 'icns', 'png']) {
      assert.ok(fs.existsSync(path.join(__dirname, '../..', `${a.icon}.${ext}`)), `${a.icon}.${ext} exists`);
    }
  }
});

test('the Windows installer generates the same file types from package.json, with icons it can find on disk', () => {
  // PolyKit's Windows setup generates FileTypes.g.cs directly from package.json build.fileAssociations.
  const { fileTypesToCSharp } = require('../../build/win-installer/lib/stub');
  const src = (name) => fs.readFileSync(path.join(__dirname, '../../build/win-installer/src', name), 'utf8');
  const fileTypes = src('FileTypes.cs');
  const generated = fileTypesToCSharp(pkg.build.fileAssociations);
  assert.equal(fileTypes.includes('new PolyKitFileType('), false, 'FileTypes.cs must not hardcode FILE_TYPES');
  for (const a of pkg.build.fileAssociations) {
    const line = `new PolyKitFileType(".${a.ext}", "${a.name}", "${a.description}", "${a.mimeType}", "${path.basename(a.icon)}.ico")`;
    assert.ok(generated.includes(line), `FileTypes.g.cs lists .${a.ext} as ${a.name}`);
  }
  const utis = pkg.build.mac?.extendInfo?.UTExportedTypeDeclarations || [];
  assert.equal(utis.length, pkg.build.fileAssociations.length, 'macOS UTExportedTypeDeclarations matches fileAssociations count');
  for (const a of pkg.build.fileAssociations) {
    const uti = utis.find((u) => u.UTTypeTagSpecification?.['public.filename-extension']?.includes(a.ext));
    assert.ok(uti, `UTExportedTypeDeclarations has .${a.ext}`);
    assert.equal(uti.UTTypeDescription, a.description);
    assert.deepEqual(uti.UTTypeTagSpecification?.['public.mime-type'], [a.mimeType]);
    assert.equal(uti.UTTypeIconFile, `${path.basename(a.icon)}.icns`);
  }
  const extra = pkg.build.win.extraResources || [];
  assert.ok(
    extra.some((r) => r.from === 'assets/filetypes' && r.to === 'filetypes' && (r.filter || []).includes('*.ico')),
    'the .ico files are copied to resources\\filetypes, where Explorer can read them',
  );
  assert.match(fileTypes, /"resources", "filetypes"/);
  const engine = src('InstallEngine.cs');
  assert.match(engine, /RegisterFileTypes\(installDir, systemWide\)/, 'install registers them');
  assert.match(engine, /UnregisterFileTypes\(systemWide\)/, 'uninstall takes them out');
});

test('on Linux, the file types, icons and a hidden launcher go into the user data folder once per version', async () => {
  const { registerLinuxFileTypes } = require('../../src/main/linuxFileTypes');
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'pk-xdg-'));
  const stampFile = path.join(home, 'stamp.json');
  const exec = '/home/me/Apps/PolyKit "new".AppImage';
  const written = await registerLinuxFileTypes({ exec, version: '3.0.0', stampFile, dataHome: home, skipCommands: true });
  assert.equal(written.length, 7);
  const xml = fs.readFileSync(path.join(home, 'mime/packages/polykit.xml'), 'utf8');
  for (const t of TYPES) {
    assert.ok(xml.includes(`<mime-type type="${t.mime}">`));
    assert.ok(xml.includes(`<glob pattern="*${t.ext}"/>`));
    assert.ok(fs.existsSync(path.join(home, `icons/hicolor/512x512/mimetypes/${t.mime.replace('/', '-')}.png`)));
  }
  const desktop = fs.readFileSync(path.join(home, 'applications/polykit-files.desktop'), 'utf8');
  assert.match(desktop, /^Exec="\/home\/me\/Apps\/PolyKit \\"new\\"\.AppImage" %F$/m);
  assert.match(desktop, /^NoDisplay=true$/m);
  assert.match(desktop, /^MimeType=application\/x-polykit-addon;.*application\/x-polykit-widget;$/m);
  assert.deepEqual(await registerLinuxFileTypes({ exec, version: '3.0.0', stampFile, dataHome: home, skipCommands: true }), []);
  assert.equal((await registerLinuxFileTypes({ exec, version: '3.0.1', stampFile, dataHome: home, skipCommands: true })).length, 7);
});
