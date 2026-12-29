// Καρέ των animations του «Οδηγού λύσης»: SCENES[θέμα][βήμα] = λίστα από καρέ.
// Καρέ: { cap, nodes: [{ id, x, y, z, text, c }], edges: [[από, προς, χρώμα]] }. Το ίδιο id σε
// διαδοχικά καρέ σημαίνει «το ίδιο αντικείμενο», οπότε η σκηνή το μετακινεί ομαλά.
(function (root) {
  const CT = root.CT || require('./engine.js');
  const CG = root.CG || require('./codegen.js');

  const N = (id, x, y, text, c = 'n', z = 0) => ({ id, x, y, z, text: String(text), c });
  const F = (cap, nodes, edges = []) => ({ cap, nodes, edges });
  const row = (prefix, items, y, gap = 2, c = 'n', x0) => {
    const start = x0 === undefined ? -(items.length - 1) * gap / 2 : x0;
    return items.map((t, i) => N(prefix + i, start + i * gap, y, t, c));
  };
  const column = (prefix, items, x, top, c = 'n', gap = 0.95) => items.map((t, i) => N(prefix + i, x, top - i * gap, t, c));
  const paint = (nodes, ids, c, z = 0.8) => nodes.map(n => ids.includes(n.id) ? { ...n, c, z } : n);
  // Ένα καρέ για κάθε στοιχείο που προστίθεται: το νέο προβάλλει μπροστά.
  const reveal = (items, caps, base = [], edges = []) => items.map((_, i) => {
    const shown = items.slice(0, i + 1).map((n, j) => j === i ? { ...n, c: 'hi', z: 0.8 } : n);
    const nodes = base.concat(shown), ids = new Set(nodes.map(n => n.id));
    return F(caps[i] || '', nodes, edges.filter(e => ids.has(e[0]) && ids.has(e[1])));
  });

  // Δένδρο από [ετικέτα, ...παιδιά]: τα φύλλα ισαπέχουν, ο γονιός στη μέση των παιδιών.
  function tree(spec, { prefix = 't', x = 0, y = 2.4, gap = 1.15, level = 1.25 } = {}) {
    const nodes = [], edges = [];
    let leaf = 0, id = 0;
    const walk = (t, depth) => {
      const [label, ...kids] = Array.isArray(t) ? t : [t];
      const me = { id: prefix + id++, y: y - depth * level, z: 0, text: label, c: kids.length ? 'acc' : 'ok', depth };
      nodes.push(me);
      const cs = kids.map(k => { const c = walk(k, depth + 1); edges.push([me.id, c.id]); return c; });
      me.x = cs.length ? (cs[0].x + cs[cs.length - 1].x) / 2 : leaf++ * gap;
      return me;
    };
    walk(spec, 0);
    const mid = (leaf - 1) * gap / 2;
    nodes.forEach(n => { n.x += x - mid; });
    nodes.sort((a, b) => a.depth - b.depth || a.x - b.x);
    return { nodes, edges };
  }
  const grow = (t, caps, base = []) => {
    const depths = [...new Set(t.nodes.map(n => n.depth))];
    return depths.map((d, i) => {
      const nodes = t.nodes.filter(n => n.depth <= d).map(n => n.depth === d ? { ...n, z: 0.6 } : n);
      const ids = new Set(nodes.map(n => n.id));
      return F(caps[i] || caps[caps.length - 1], base.concat(nodes), t.edges.filter(e => ids.has(e[0]) && ids.has(e[1])));
    });
  };

  // ---------- Θέμα 1: κανονικές εκφράσεις ----------
  const PIECES = ['[bB]', '("yte")?', '"_"', '(8|16|32)'];
  const pieces = (labels = PIECES) => row('p', labels, 1.6, 2.7, 'acc');
  // parts: τι ταιριάζει κάθε κομμάτι (null = αποτυχία εκεί).
  function matchWord(word, parts) {
    const chars = [...word];
    const waiting = chars.map((ch, i) => N(word + i, (i - (chars.length - 1) / 2) * 0.8, -1.4, ch));
    const frames = [F(`Έλεγχος της «${word}»`, pieces().concat(waiting))];
    let at = 0, now = waiting;
    for (let p = 0; p < PIECES.length; p++) {
      const part = parts[p], px = pieces()[p].x;
      if (part === null) {
        frames.push(F(`Η «${chars[at] || ''}» δεν ταιριάζει στο ${PIECES[p]}: η «${word}» απορρίπτεται ✗`,
          paint(paint(pieces(), ['p' + p], 'bad'), [], 'bad').concat(paint(now, [word + at], 'bad', 1.2))));
        return frames;
      }
      if (part === '') {
        frames.push(F(`Το ${PIECES[p]} είναι προαιρετικό: παραλείπεται`, paint(pieces(), ['p' + p], 'dim', 0).concat(now)));
        continue;
      }
      now = now.map((n, i) => i >= at && i < at + part.length
        ? { ...n, x: px + (i - at - (part.length - 1) / 2) * 0.62, y: 0.4, c: 'ok' } : n);
      at += part.length;
      frames.push(F(`Το ${PIECES[p]} ταιριάζει το «${part}»`, paint(pieces(), ['p' + p], 'hi').concat(now)));
    }
    frames.push(F(`Τελείωσαν και η λέξη και η έκφραση: η «${word}» γίνεται δεκτή ✓`, paint(pieces(), ['p0', 'p1', 'p2', 'p3'], 'ok', 0).concat(now)));
    return frames;
  }
  const re = [
    [F('Πράσινες πρέπει να γίνονται δεκτές, κόκκινες να απορρίπτονται',
      row('v', ['b_8', 'Byte_32'], 0.8, 2.6, 'ok').concat(row('x', ['BYTE_8', 'b_64', 'b8'], -0.8, 2.4, 'bad')))],
    reveal(row('p', ['b | B', 'yte', '_', '8 | 16 | 32'], 0.6, 2.7),
      ['Αρχικό: υποχρεωτικό', 'Υπόλοιπο όνομα: προαιρετικό', 'Διαχωριστικό: σταθερό', 'Μέγεθος: επιλογή']),
    reveal(pieces(), ['Ένας από λίγους χαρακτήρες', 'Προαιρετικό με ?', 'Σταθερό κείμενο σε εισαγωγικά', 'Επιλογή με |']),
    reveal([
      N('d0', -2.2, 2, 'letter = [A-Za-z]', 'acc'), N('d1', 2.2, 2, 'digit = [0-9]', 'acc'),
      N('d2', 0, 0.5, 'name = {letter}({letter}|{digit})*', 'acc'), N('d3', 0, -1.1, '({name}"/")*{name}', 'ok')
    ], ['Πρώτα τα μικρά κομμάτια', 'Ένα ακόμη μικρό κομμάτι', 'Από αυτά χτίζεται το name', 'Και από το name η διαδρομή'], [],
      [['d0', 'd2'], ['d1', 'd2'], ['d2', 'd3']]),
    matchWord('byte_32', ['b', 'yte', '_', '32']).concat(matchWord('b_8', ['b', '', '_', '8']), matchWord('BYTE_8', ['B', '', null]), matchWord('b_64', ['b', '', '_', null]))
  ];

  // ---------- Θέμα 2: δένδρα ----------
  const a = ['R', 'a'];
  const andRoot = ['R', ['R', 'a'], '&', ['R', a, '->', a]];
  const arrowRoot = ['R', ['R', a, '&', a], '->', ['R', 'a']];
  const levels = [N('lv0', 0, 1.8, 'R : ->   (χαμηλότερη προτεραιότητα)', 'acc'), N('lv1', 0, 0.2, 'B : &', 'acc'), N('lv2', 0, -1.4, 'F : a  ( R )   (υψηλότερη)', 'ok')];
  const F_ = ['F', 'a'];
  const fixed = ['R', ['B', ['B', F_], '&', F_], '->', ['R', ['B', F_]]];
  const trees = [
    [F('Η γραμματική που δίνεται', column('g', ['R → R -> R', 'R → R & R', 'R → ( R )', 'R → a'], 0, 2, 'acc'))],
    grow(tree(arrowRoot), ['Ξεκινάμε από το αρχικό σύμβολο R', 'Εφαρμόζουμε R → R -> R', 'Το αριστερό R γίνεται R & R', 'Τα φύλλα διαβάζονται: a & a -> a']),
    [
      F('Δένδρο 1: ρίζα το ->', tree(arrowRoot, { x: -3.6, gap: 0.9 }).nodes, tree(arrowRoot, { x: -3.6, gap: 0.9 }).edges),
      F('Δένδρο 2: ρίζα το &, ίδια συμβολοσειρά, άρα διφορούμενη',
        tree(arrowRoot, { x: -3.6, gap: 0.9 }).nodes.concat(tree(andRoot, { prefix: 'u', x: 3.6, gap: 0.9 }).nodes),
        tree(arrowRoot, { x: -3.6, gap: 0.9 }).edges.concat(tree(andRoot, { prefix: 'u', x: 3.6, gap: 0.9 }).edges))
    ],
    reveal(levels, ['Πάνω στο δένδρο: ο πιο «χαλαρός» τελεστής', 'Ένα επίπεδο πιο κάτω', 'Στο τέλος άτομα και παρενθέσεις'], [], [['lv0', 'lv1'], ['lv1', 'lv2']]),
    [
      (t => F('B → B & F : αναδρομή αριστερά, το δένδρο γέρνει αριστερά', t.nodes, t.edges))(tree(['B', ['B', ['B', 'a'], '&', 'a'], '&', 'a'])),
      (t => F('R → B -> R : αναδρομή δεξιά, το δένδρο γέρνει δεξιά', t.nodes, t.edges))(tree(['R', 'a', '->', ['R', 'a', '->', ['R', 'a']]]))
    ],
    grow(tree(fixed, { level: 1.1, y: 2.8 }), ['Νέα γραμματική: ξεκινάμε από R', 'Μόνο ένας κανόνας ταιριάζει στη ρίζα: B -> R', 'Το & μένει κάτω από το ->', 'Κατεβαίνουμε στα F', 'Ένα μόνο δένδρο ✓'])
  ];

  // ---------- Θέμα 3: LL(1) ----------
  const NT = ['S', 'L', 'R', 'I'];
  const RULES = ['S → print L ;', 'L → I R', 'R → , I R | ε', 'I → id | num'];
  const heads = column('n', NT, -3.4, 1.8, 'acc', 1.2);
  const setFrames = (order, sets, caps) => order.map((nt, k) => {
    const done = order.slice(0, k + 1).map(i => N('s' + i, 0.6, 1.8 - i * 1.2, sets[i], i === nt ? 'hi' : 'ok', i === nt ? 0.8 : 0));
    return F(caps[k], paint(heads, ['n' + nt], 'hi').concat(done));
  });
  const COLS = ['', 'print', 'id', 'num', ',', ';'];
  const grid = () => COLS.map((t, j) => N('h' + j, -4.6 + j * 1.85, 2.2, t || 'M', 'acc'))
    .concat(NT.map((t, i) => N('r' + i, -4.6, 1.2 - i, t, 'acc')));
  const cell = (i, j, t) => N(`c${i}_${j}`, -4.6 + j * 1.85, 1.2 - i, t, 'ok');
  const CELLS = [
    ['S: το FIRST(print L ;) είναι { print }', [cell(0, 1, 'print L ;')]],
    ['L: το FIRST(I R) είναι { id, num }', [cell(1, 2, 'I R'), cell(1, 3, 'I R')]],
    ['R → , I R πάει στη στήλη «,»', [cell(2, 4, ', I R')]],
    ['R → ε πάει στο FOLLOW(R) = { ; }', [cell(2, 5, 'ε')]],
    ['I: ένας κανόνας σε κάθε στήλη', [cell(3, 2, 'id'), cell(3, 3, 'num')]]
  ];
  const tableFrames = CELLS.map(([cap], k) => F(cap, grid().concat(CELLS.slice(0, k + 1).flatMap(([, cs], j) => j === k ? cs.map(c => ({ ...c, c: 'hi', z: 0.8 })) : cs))));

  const INPUT = ['print', 'id', ',', 'num', ';', '$'];
  function descent() {
    const t = tree(['S', 'print', ['L', ['I', 'id'], ['R', ',', ['I', 'num'], ['R', 'ε']]], ';'], { gap: 1.35, level: 1.05, y: 2.9 });
    const byText = (text, nth = 0) => t.nodes.filter(n => n.text === text)[nth].id;
    const order = [
      ['S()', byText('S'), 0], ['match(print)', byText('print'), 0], ['L()', byText('L'), 1], ['I()', byText('I'), 1],
      ['match(id)', byText('id'), 1], ['R(): βλέπει «,»', byText('R'), 2], ['match(,)', byText(','), 2], ['I()', byText('I', 1), 3],
      ['match(num)', byText('num'), 3], ['R(): βλέπει «;», άρα ε', byText('R', 1), 4], ['ε: δεν διαβάζει τίποτα', byText('ε'), 4], ['match(;)', byText(';'), 4]
    ];
    return order.map(([cap, id, look], k) => {
      const seen = new Set(order.slice(0, k + 1).map(o => o[1]));
      const nodes = t.nodes.filter(n => seen.has(n.id)).map(n => n.id === id ? { ...n, c: 'hi', z: 0.8 } : n);
      const input = row('in', INPUT, -2.4, 1.4).map((n, i) => i === look ? { ...n, c: 'hi', z: 0.8 } : i < look ? { ...n, c: 'dim' } : n);
      return F(cap, nodes.concat(input), t.edges.filter(e => seen.has(e[0]) && seen.has(e[1])));
    });
  }
  const ll = [
    reveal(column('g', RULES, 0, 2, 'acc'), RULES.map(() => 'Ένα μη τερματικό σε κάθε γραμμή')),
    setFrames([3, 2, 1, 0], ['{ print }', '{ id, num }', '{ , ε }', '{ id, num }'],
      ['FIRST(I): αρχίζει με τερματικό', 'FIRST(R): «,» ή ε', 'FIRST(L) = FIRST(I)', 'FIRST(S) = { print }']),
    setFrames([0, 1, 2, 3], ['{ $ }', '{ ; }', '{ ; }', '{ , ; }'],
      ['Αρχικό σύμβολο: $', 'Μετά το L ακολουθεί «;»', 'Το R είναι στο τέλος του L: FOLLOW(L)', 'Μετά το I: FIRST(R) και, λόγω ε, FOLLOW(L)']),
    tableFrames,
    [
      F('Αριστερή αναδρομή: το A καλεί ξανά το A χωρίς να διαβάσει τίποτα ✗', [N('A', 0, 2, 'A', 'bad'), N('A1', -1, 0.6, 'A', 'bad'), N('al1', 1, 0.6, 'α'), N('A2', -2, -0.8, 'A', 'bad'), N('al2', 0, -0.8, 'α'), N('dots', -3, -2.2, '…', 'bad')],
        [['A', 'A1'], ['A', 'al1'], ['A1', 'A2'], ['A1', 'al2'], ['A2', 'dots']]),
      F('Μετά τη μετατροπή: πρώτα β, ύστερα όσα α θέλουμε ✓', [N('A', 0, 2, 'A', 'acc'), N('al1', -1.2, 0.6, 'β', 'ok'), N('A1', 1.2, 0.6, "A'", 'acc'), N('al2', 0.2, -0.8, 'α', 'ok'), N('A2', 2.2, -0.8, "A'", 'acc'), N('dots', 2.2, -2.2, 'ε', 'ok')],
        [['A', 'al1'], ['A', 'A1'], ['A1', 'al2'], ['A1', 'A2'], ['A2', 'dots']])
    ],
    descent()
  ];

  // ---------- Θέμα 4: τετράδες ----------
  const flow = (k, on) => {
    const nodes = [N('k', 0, 2.2, 'k = ' + k, 'acc'), N('q', 0, 0.6, 'k ίσο με 5 ;'), N('t', -2.4, -1.2, 'r = a'), N('f', 2.4, -1.2, 'r = b')];
    return F(k === 5 ? 'k = 5: ακολουθούμε τον αληθή δρόμο' : 'Αλλιώς: ακολουθούμε τη default',
      paint(nodes, ['q', on], 'hi'), [['k', 'q'], ['q', 't', on === 't' ? 'ok' : ''], ['q', 'f', on === 'f' ? 'ok' : '']]);
  };
  const quads = (texts, hi = [], c = 'hi', x = 0) => texts.map((t, i) => {
    const n = N('q' + i, x, 2.4 - i * 0.95, `${10 + i}:  ${t}`);
    return hi.includes(i) ? { ...n, c, z: 0.8 } : n;
  });
  const PATCH = ['(=, k, 5, *)', '(jump, -, -, *)', '(:=, a, -, r)', '(jump, -, -, *)', '(:=, b, -, r)', '...'];
  const patched = upto => PATCH.map((t, i) => {
    if (i === 0 && upto > 0) return '(=, k, 5, 12)';
    if (i === 1 && upto > 1) return '(jump, -, -, 14)';
    if (i === 3 && upto > 2) return '(jump, -, -, 15)';
    return t;
  });
  const FULL = patched(3), FEW = ['(<>, k, 5, 13)', '(:=, a, -, r)', '(jump, -, -, 14)', '(:=, b, -, r)', '...'];
  const link = (texts, from, to) => quads(texts, [from, to]).map((n, i) => i === from ? { ...n, x: -2.4 } : i === to ? { ...n, x: 2.4, c: 'ok' } : n);
  const exec = (list, path, k) => path.map((i, s) => F(`Εκτέλεση με k = ${k}: τετράδα ${10 + i}`,
    quads(list, [i]).concat(N('pc', -3.6, 2.4 - i * 0.95, '▶ k = ' + k, 'ok')).map(n => path.slice(0, s).some(p => n.id === 'q' + p) ? { ...n, c: 'ok' } : n)));
  const ir = [
    [flow(5, 't'), flow(7, 'f')],
    [
      F('Πρώτος έλεγχος: ο τύπος της έκφρασης', [N('e', -2, 0, 'E = k : int', 'acc'), N('chk', 2, 0, 'int ή long ;', 'hi')], [['e', 'chk']]),
      F('Δεκτό ✓', [N('e', -2, 0, 'E = k : int', 'ok'), N('chk', 2, 0, 'int ή long ✓', 'ok')], [['e', 'chk', 'ok']]),
      F('Αν ήταν float: μήνυμα λάθους ✗', [N('e', -2, 0, 'E : float', 'bad'), N('chk', 2, 0, 'ERROR', 'bad', 0.8)], [['e', 'chk', 'bad']])
    ],
    [
      F('Η E είναι int και η σταθερά long', [N('e', -3.2, 1, 'E : int', 'acc'), N('v', 3.2, 1, 'E1 : long', 'acc')]),
      F('Βγαίνει τετράδα μετατροπής σε νέα προσωρινή', [N('e', -3.2, 1, 'E : int', 'acc'), N('v', 3.2, 1, 'E1 : long', 'acc'), N('op', -3.2, -0.6, 'inttolong', 'hi', 0.8), N('t', -0.4, -0.6, 't : long', 'ok')], [['e', 'op'], ['op', 't']]),
      F('Η σύγκριση γίνεται long με long ✓', [N('e', -3.2, 1.6, 'E : int', 'dim'), N('v', 1.4, -0.6, 'E1 : long', 'ok'), N('op', -3.2, -0.6, 'inttolong', 'dim'), N('t', -1.4, -0.6, 't : long', 'ok'), N('eq', 0, -2, '(=, t, E1, *)', 'hi', 0.8)], [['e', 'op'], ['op', 't'], ['t', 'eq'], ['v', 'eq']])
    ],
    [
      F('L1: το άλμα της αληθούς συνθήκης', quads(PATCH.slice(0, 1), [0]).concat(N('L1', 3.8, 2.4, 'L1 = {10}', 'ok'))),
      F('L2: το άλμα της ψευδούς', quads(PATCH.slice(0, 2), [1]).concat(N('L1', 3.8, 2.4, 'L1 = {10}', 'ok'), N('L2', 3.8, 1.45, 'L2 = {11}', 'bad'))),
      F('Η ανάθεση της περίπτωσης', quads(PATCH.slice(0, 3), [2]).concat(N('L1', 3.8, 2.4, 'L1 = {10}', 'ok'), N('L2', 3.8, 1.45, 'L2 = {11}', 'bad'))),
      F('L3: η έξοδος από την εντολή', quads(PATCH.slice(0, 4), [3]).concat(N('L1', 3.8, 2.4, 'L1 = {10}', 'ok'), N('L2', 3.8, 1.45, 'L2 = {11}', 'bad'), N('L3', 3.8, -0.45, 'L3 = {13}', 'acc')), [['q3', 'L3']])
    ],
    [
      F('Όλα τα άλματα έχουν ακόμη *', quads(PATCH)),
      // Η πηγή του άλματος βγαίνει αριστερά και ο στόχος δεξιά, ώστε να φαίνεται η σύνδεση.
      F('backpatch(L1, 12): το αληθές πάει στην ανάθεση', link(patched(1), 0, 2), [['q0', 'q2', 'hi']]),
      F('backpatch(L2, 14): το ψευδές πάει στη default', link(patched(2), 1, 4), [['q1', 'q4', 'hi']]),
      F('backpatch(L3, 15): η έξοδος πάει μετά την εντολή', link(patched(3), 3, 5), [['q3', 'q5', 'hi']])
    ],
    exec(FULL, [0, 2, 3, 5], 5).concat(exec(FULL, [0, 1, 4, 5], 7)),
    [
      F('Πριν: δύο άλματα ανά περίπτωση', quads(FULL, [0, 1], 'bad')),
      F('Με αντίστροφη σύγκριση το αληθές «πέφτει» στην ανάθεση ✓', quads(FEW, [0], 'ok'))
    ].concat(exec(FEW, [0, 1, 2, 4], 5))
  ];

  // ---------- Θέμα 5: SLR (από το πραγματικό ίχνος της μηχανής) ----------
  const G = CT.parseGrammar('S ::= "a" S "b" | "c"');
  const trace = CT.lrParse(CT.slr(G), CT.tokenize(G, 'aacbb')).steps;
  const slrFrame = (s, cap) => {
    const stack = s.stack.split(' '), input = s.input.split(' ');
    // Τα id της εισόδου μετρούν από το τέλος, ώστε κάθε σύμβολο να μένει το ίδιο αντικείμενο.
    const nodes = stack.map((t, i) => N('k' + i + '_' + t, -4.4, -2.2 + i * 0.68, t, i % 2 ? 'acc' : 'n'))
      .concat(input.map((t, i) => N('i' + (input.length - i), -0.6 + i * 1.1, 0.6, t, i ? 'n' : 'hi', i ? 0 : 0.8)))
      .concat(N('ls', -4.4, -3.1, 'στοίβα', 'dim'), N('li', -0.6, -0.5, 'είσοδος', 'dim'),
        N('act', 1.6, 2.2, s.action, s.action.startsWith('acc') ? 'ok' : s.action.startsWith('r') ? 'hi' : 'acc'));
    return F(cap, nodes);
  };
  const allSlr = trace.map((s, i) => slrFrame(s, `Βήμα ${i}: ${s.action}`));
  const slr = [
    [slrFrame(trace[0], 'Η συμβολοσειρά περιμένει στην είσοδο')],
    [slrFrame(trace[0], 'Στοίβα 0, είσοδος με $ στο τέλος')],
    [allSlr[0], allSlr[1], allSlr[2], allSlr[3], allSlr[4]],
    allSlr
  ];

  // ---------- Θέμα 6: JVM ----------
  const code = ['aload_0', 'iload_1', 'iload_2', 'i2f', 'fastore'];
  const slots = column('v', ['θέση 0 : a', 'θέση 1 : i', 'θέση 2 : j'], -5, 1.6, 'acc');
  const listing = hi => column('c', code, -1.8, 2.2).map((n, i) => i === hi ? { ...n, c: 'hi', z: 0.8 } : n);
  const run = CG.runJvm(code.join('\n'), '0 a, 1 i, 2 j').steps;
  const jvmRun = run.map((s, k) => F(s.stmt ? `${s.line}: βγάζει τρία και παράγει ${s.stmt}` : `${s.line}: η κορυφή γίνεται ${s.stack[s.stack.length - 1]}`,
    slots.concat(listing(k), s.stack.map((v, i) => N('st' + i, 2.4, -1.8 + i * 0.9, v, i === s.stack.length - 1 ? 'ok' : 'n')),
      N('lst', 2.4, -2.9, 'στοίβα', 'dim'), s.stmt ? [N('out', 3, 0, s.stmt, 'ok', 1)] : [])));
  const ig = (colors, cap) => F(cap, [['a', 0, 2], ['b', -2.2, 0], ['c', 2.2, 0], ['d', 0, -2]].map(([id, x, y], i) => N(id, x, y, ' ' + id + (colors[i] ? ' → R' + colors[i] : '') + ' ', ['n', 'acc', 'ok'][colors[i] || 0])),
    [['a', 'b'], ['a', 'c'], ['b', 'd'], ['c', 'd']]);
  const jvm = [
    [F('Οι μεταβλητές σε θέσεις και ο κώδικας', slots.concat(listing(-1)))],
    reveal([N('p0', -2.6, 1.6, 'i = int'), N('p1', 0, 1.6, 'f = float'), N('p2', 2.6, 1.6, 'a = αναφορά'), N('p3', -1.3, 0, 'l = long'), N('p4', 1.3, 0, 'd = double')],
      ['Ακέραιος', 'Πραγματικός', 'Πίνακας ή αντικείμενο', 'Μεγάλος ακέραιος', 'Διπλής ακρίβειας']),
    jvmRun,
    [F('fastore ⇒ η a είναι float[]', [N('a', -2.4, 1.4, 'a : float[]', 'ok'), N('i', 0, 1.4, 'i : int', 'acc'), N('j', 2.4, 1.4, 'j : int', 'acc'), N('out', 0, -0.6, 'a[i] = (float) j;', 'hi', 0.8)], [['a', 'out'], ['i', 'out'], ['j', 'out']])],
    [
      ig([], 'Γράφος παρεμβολής: ακμή = ζωντανές ταυτόχρονα'),
      ig([1], 'Δίνουμε καταχωρητή R1 στην a'),
      ig([1, 2], 'Η b γειτονεύει με την a: R2'),
      ig([1, 2, 2], 'Η c γειτονεύει με την a: R2'),
      ig([1, 2, 2, 1], 'Η d δεν γειτονεύει με την a: R1. Δύο καταχωρητές αρκούν ✓')
    ]
  ];

  const SCENES = [re, trees, ll, ir, slr, jvm];
  if (typeof module !== 'undefined') module.exports = SCENES;
  root.SCENES = SCENES;
})(typeof globalThis !== 'undefined' ? globalThis : this);
