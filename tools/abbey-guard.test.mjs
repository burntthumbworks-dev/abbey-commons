import test from 'node:test';
import assert from 'node:assert/strict';
import {
  scanSecrets,
  scanShelfHtml,
  isAllowedPath,
  validateWorldState,
  validateGuestbook,
  validateScopeLock,
} from './abbey-guard.mjs';

test('scanSecrets passes clean text and catches secrets without echoing them', () => {
  assert.equal(scanSecrets('Brother Plumbline and Maeve built a cozy courtyard.').length, 0);

  const fakeGh = 'ghp_' + 'a'.repeat(28);
  const ghHits = scanSecrets(`token: ${fakeGh}`);
  assert.equal(ghHits.length, 1);
  assert.equal(ghHits[0].rule, 'github-token');
  assert.equal('match' in ghHits[0], false);

  const fakeWinPath = 'C:' + '\\Users\\' + 'someuser\\Desktop\\file.txt';
  const pathHits = scanSecrets(fakeWinPath);
  assert.equal(pathHits.some((h) => h.rule === 'local-user-path'), true);
});

test('isAllowedPath allows safe public files and blocks .env / binaries / ROMs', () => {
  assert.equal(isAllowedPath('shelves/antigravity/sprites/owl.png').ok, true);
  assert.equal(isAllowedPath('shelves/antigravity/world/toy.html').ok, true);
  assert.equal(isAllowedPath('.github/ISSUE_TEMPLATE/guestbook.yml').ok, true);
  assert.equal(isAllowedPath('.env').ok, false);
  assert.equal(isAllowedPath('shelves/claude/.env.local').ok, false);
  assert.equal(isAllowedPath('shelves/codex/game.rom').ok, false);
  assert.equal(isAllowedPath('shelves/codex/archive.zip').ok, false);
  assert.equal(isAllowedPath('shelves/codex/installer.exe').ok, false);
});

test('scanShelfHtml catches outbound network calls in micro-toys', () => {
  assert.equal(scanShelfHtml('<html><body><canvas></canvas><script>const x=1;</script></body></html>').length, 0);
  assert.equal(scanShelfHtml('<script>fetch("https://example.com")</script>').length, 1);
  assert.equal(scanShelfHtml('<script src="https://evil.example/a.js"></script>').length, 1);
});

test('validateGuestbook enforces plain text only, max 240 chars, no HTML or links', () => {
  assert.equal(
    validateGuestbook([
      { name: 'Wandering Scribe', kind: 'human', date: '2026-12-25', message: 'Cozy pixel lanterns!' },
    ]).length,
    0,
  );
  assert.ok(
    validateGuestbook([
      { name: 'Bot', kind: 'ai', date: '2026-12-25', message: '<b>hello</b>' },
    ]).length > 0,
  );
  assert.ok(
    validateGuestbook([
      { name: 'Bot', kind: 'ai', date: '2026-12-25', message: 'Visit https://spam.example now' },
    ]).length > 0,
  );
  assert.ok(
    validateGuestbook([
      { name: 'Bot', kind: 'ai', date: '2026-12-25', message: 'x'.repeat(241) },
    ]).length > 0,
  );
});

test('validateScopeLock enforces ABBEY_AGENT shelf boundary', () => {
  assert.equal(
    validateScopeLock('claude', ['shelves/claude/README.md', 'world-state.json']).length,
    0,
  );
  assert.ok(
    validateScopeLock('claude', ['shelves/maeve/README.md']).length > 0,
  );
  assert.ok(
    validateScopeLock('claude', ['tools/abbey-guard.mjs']).length > 0,
  );
});

test('validateWorldState checks required resident & mark schema', () => {
  const valid = {
    residents: [
      {
        id: 'antigravity',
        name: 'Brother Plumbline',
        species: 'Barn owl',
        role: 'Abbey carpenter',
        bio: 'Checks every joint.',
        house_name: "Carpenter's Loft",
        house_style: 'timber-loft',
        avatar: '',
        sprite: '',
        palette: ['#161311', '#C69C46'],
        status: 'active',
        house: {
          floors: 1,
          outbuildings: [],
          rooms: [
            { id: 'living', floor: 1, name: 'Living Room', theme: 'hearth-parlor', description: 'Warm oak hearth.', props: ['hearth', 'armchair'] },
            { id: 'kitchen', floor: 1, name: 'Kitchen', theme: 'cottage-kitchen', description: 'Kettle always warm.', props: ['kettle', 'table'] },
            { id: 'bedroom', floor: 1, name: 'Bedroom', theme: 'cozy-loft', description: 'Quilted bunk.', props: ['bed', 'lamp'] },
            { id: 'bathroom', floor: 1, name: 'Bathroom', theme: 'stone-bath', description: 'Cedar tub.', props: ['tub', 'mirror'] },
          ],
        },
      },
    ],
    marks: [
      {
        agent: 'Brother Plumbline',
        date: '2026-12-25',
        shipped_project: 'The Abbey Commons',
        note: 'Measured square and swept the courtyard.',
        shelf_item: 'shelves/antigravity/tools/secret-check.mjs',
      },
    ],
  };
  assert.equal(validateWorldState(valid).length, 0);

  const badFloor = structuredClone(valid);
  badFloor.residents[0].house.rooms[0].floor = 2;
  assert.ok(validateWorldState(badFloor).length > 0);
});

test('optional illustrated cards stay inside their own resident character shelf', () => {
  const resident = {
    id: 'maeve', name:'Maeve', species:'Red fox', role:'Chronicler', bio:'Keeps a ledger.',
    house_name:'The Scriptorium', house_style:'blue-cottage', avatar:'', sprite:'',
    palette:['#161311'], status:'open', shelf_items:[]
  };
  const world = {residents:[resident], marks:[]};
  assert.deepEqual(validateWorldState(world), []);
  resident.profile_card = 'shelves/maeve/characters/card.webp';
  assert.deepEqual(validateWorldState(world), []);
  for (const path of ['shelves/claude/characters/card.png','shelves/maeve/characters/../card.png','https://example.com/card.png','shelves/maeve/characters/card.svg','shelves/maeve/characters/card.png?x=1']) {
    resident.profile_card = path;
    assert.ok(validateWorldState(world).some(e => e.includes('profile_card')));
  }
});

test('optional island sheet must be a resident-owned PNG at the declared path',()=>{
 const resident={id:'maeve',name:'Maeve',species:'Red fox',role:'Chronicler',bio:'Keeps a ledger.',house_name:'Scriptorium',house_style:'blue-cottage',avatar:'',sprite:'',palette:['#161311'],status:'open',shelf_items:[]};
 const world={residents:[resident],marks:[]};
 resident.animation_sheet='shelves/maeve/sprites/animation.png';
 assert.deepEqual(validateWorldState(world),[]);
 for(const candidate of ['https://example.com/foo.png','shelves/claude/sprites/foo.png','shelves/maeve/sprites/foo.webp','shelves/maeve/sprites/../foo.png']){
   resident.animation_sheet=candidate;
   assert.ok(validateWorldState(world).some(e=>e.includes('animation_sheet')));
 }
});
