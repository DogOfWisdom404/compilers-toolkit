import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const CT = require('../src/engine.js');
const CG = require('../src/codegen.js');

const EXPR = CT.parseGrammar('E ::= E "+" T | T\nT ::= T "*" F | F\nF ::= "(" E ")" | "id"');
const sorted = s => [...s].sort();

test('FIRST και FOLLOW', () => {
  const { first, follow } = CT.firstFollow(EXPR);
  assert.deepEqual(sorted(first.E), ['(', 'id']);
  assert.deepEqual(sorted(follow.F), ['$', ')', '*', '+']);
});

test('αριστερή αναδρομή: η νέα γραμματική είναι LL(1) και δέχεται τα ίδια', () => {
  assert.ok(CT.llTable(EXPR).conflicts.length > 0);
  const { G } = CT.removeLeftRecursion(EXPR);
  assert.equal(CT.llTable(G).conflicts.length, 0);
  assert.equal(CT.llParse(G, CT.tokenize(G, 'id+id*(id)')).ok, true);
  assert.equal(CT.llParse(G, CT.tokenize(G, 'id+*id')).ok, false);
});

test('έμμεση αριστερή αναδρομή τερματίζει χωρίς αριστερή αναδρομή', () => {
  const { G } = CT.removeLeftRecursion(CT.parseGrammar('S ::= A "a" | "b"\nA ::= S "c" | "d"'));
  const leftRec = (A, seen = new Set()) => G.prods.filter(p => p.lhs === A).some(p => p.rhs[0] && !p.rhs[0].t && (seen.has(p.rhs[0].v) || leftRec(p.rhs[0].v, new Set([...seen, p.rhs[0].v]))));
  assert.ok(G.nts.every(A => !leftRec(A, new Set([A]))));
  for (const w of ['b', 'da', 'bca', 'daca']) assert.equal(CT.parseTrees(G, CT.tokenize(G, w)).length, 1, w);
});

test('αριστερή παραγοντοποίηση', () => {
  const { G } = CT.leftFactor(CT.parseGrammar('S ::= "if" "c" S "else" S | "if" "c" S | "x"'));
  assert.equal(G.nts.length, 2);
});

test('διφορούμενη γραμματική: δύο δένδρα, χωρίς αμφισημία: ένα', () => {
  const amb = CT.parseGrammar('E ::= E "+" E | "id"');
  assert.equal(CT.parseTrees(amb, CT.tokenize(amb, 'id+id+id')).length, 2);
  assert.equal(CT.parseTrees(EXPR, CT.tokenize(EXPR, 'id+id*id')).length, 1);
  assert.equal(CT.parseTrees(EXPR, CT.tokenize(EXPR, 'id+')).length, 0);
});

test('γραμματική τελεστών: ένα δένδρο με σωστή προτεραιότητα', () => {
  const G = CT.parseGrammar(CT.operatorGrammar('right : ->\nleft : ;', 'a'));
  assert.equal(CT.parseTrees(G, CT.tokenize(G, 'a->a;a->a')).length, 1);
});

test('SLR: πίνακας, ανάλυση και επανεισαγωγή του πίνακα', () => {
  const T = CT.slr(EXPR);
  assert.equal(T.conflicts.length, 0);
  assert.equal(T.states.length, 12);
  const toks = CT.tokenize(EXPR, 'id*id+id');
  assert.equal(CT.lrParse(T, toks).ok, true);
  assert.equal(CT.lrParse(CT.parseTable(EXPR, CT.tableText(T)), toks).ok, true);
  assert.equal(CT.lrParse(T, CT.tokenize(EXPR, 'id id')).ok, false);
});

test('SLR με κανόνα ε', () => {
  const G = CT.parseGrammar('L ::= "(" R ")"\nR ::= "a" R | ε');
  assert.equal(CT.lrParse(CT.slr(G), CT.tokenize(G, '(aa)')).ok, true);
});

test('κανονικές εκφράσεις τύπου Flex', () => {
  const re = CT.compileFlex('d = [0-9]\n{d}+"."{d}+');
  assert.ok(re.test('3.14'));
  assert.ok(!re.test('3x14'));
  assert.throws(() => CT.compileFlex('{nope}'));
});

test('τετράδες: μετατροπή τύπου και σφάλματα τύπων', () => {
  const r = CG.compile('int a; float x; x = a + 2.5;', { start: 10 });
  assert.deepEqual(r.quads, [['inttofloat', 'a', '-', 't1'], ['+', 't1', '2.5', 't2'], [':=', 't2', '-', 'x']]);
  assert.throws(() => CG.compile('int a; a = 1.5;'));
  assert.throws(() => CG.compile('a = 1;'));
});

test('τετράδες: όλα τα άλματα συμπληρώνονται', () => {
  const src = 'int a,b; while (a < 10 && !(b == 0)) { if (a > b || b > 5) a = a + 1; else b = b - 1; }';
  const r = CG.compile(src);
  assert.ok(r.quads.every(q => q[3] !== '*'));
});

/* μικρός διερμηνέας τετράδων, για έλεγχο της σημασίας */
function run(r, env) {
  const v = x => (x in env ? env[x] : Number(x));
  for (let pc = r.start, n = 0; pc < r.end; n++) {
    assert.ok(n < 1000, 'άπειρος βρόχος');
    const [op, a, b, res] = r.quads[pc - r.start];
    pc++;
    if (op === 'jump') pc = res;
    else if (op === '==') { if (v(a) === v(b)) pc = res; }
    else if (op === '!=') { if (v(a) !== v(b)) pc = res; }
    else if (op === '<=') { if (v(a) <= v(b)) pc = res; }
    else if (op === ':=' || op === 'inttofloat') env[res] = v(a);
    else if (op === '+') env[res] = v(a) + v(b);
  }
  return env;
}
test('εκτέλεση τετράδων: while και select στις δύο παραλλαγές', () => {
  assert.equal(run(CG.compile('int i,s; i=1; s=0; while (i <= 10) { s=s+i; i=i+1; }'), {}).s, 55);
  for (const fewer of [false, true]) {
    const r = CG.compile('int k; float x; x = select(k, (1, 5), (2, 7), 9);', { fewer });
    assert.deepEqual([1, 2, 3].map(k => run(r, { k }).x), [5, 7, 9]);
  }
  const n = f => CG.compile('int k,x; x = select(k, (1,5), (2,7), 9);', { fewer: f }).quads.length;
  assert.ok(n(true) < n(false));
});

test('JVM: ανακατασκευή κώδικα και τύπων', () => {
  const r = CG.runJvm('aload_0\niload_1\niaload\ni2f\nfload_2\nfmul\nfstore_2', '0 v, 1 i, 2 s');
  assert.deepEqual(r.stmts, ['s = (float)v[i] * s;']);
  assert.deepEqual(r.locals.map(l => l.type), ['int[]', 'int', 'float']);
  assert.throws(() => CG.runJvm('iadd'));
});

test('animations: καρέ για κάθε βήμα του οδηγού, με έγκυρους κόμβους και ακμές', async () => {
  const { createRequire } = await import('node:module');
  const { readFileSync } = await import('node:fs');
  const require = createRequire(import.meta.url);
  const SCENES = require('../src/scenes.js');
  const src = readFileSync(new URL('../src/tutorial.js', import.meta.url), 'utf8');
  const tutorials = new Function(src + '\nreturn TUTORIALS;')();
  assert.equal(SCENES.length, tutorials.length);
  SCENES.forEach((topic, i) => {
    assert.equal(topic.length, tutorials[i].steps.length, `θέμα ${i + 1}`);
    topic.flat().forEach(f => {
      const ids = f.nodes.map(n => n.id);
      assert.equal(new Set(ids).size, ids.length, `διπλό id: ${f.cap}`);
      f.nodes.forEach(n => assert.ok([n.x, n.y, n.z].every(Number.isFinite), f.cap));
      f.edges.forEach(([a, b]) => assert.ok(ids.includes(a) && ids.includes(b), `${f.cap}: ${a}>${b}`));
    });
  });
});
