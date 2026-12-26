// Καθαρή λογική (χωρίς DOM). Δουλεύει στον browser (global CT) και στο Node (require).
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.CT = factory();
})(this, function () {
  const EPS = 'ε', END = '$';
  const uniq = a => [...new Set(a)];

  /* ===================== ΓΡΑΜΜΑΤΙΚΕΣ ===================== */
  function parseGrammar(text) {
    const raw = [];
    let cur = null;
    for (let line of text.split(/\n/)) {
      line = line.trim();
      if (!line || line.startsWith('//')) continue;
      const toks = line.match(/"[^"]*"|“[^”]*”|::=|->|→|\||[^\s|"“”]+/g) || [];
      let i = 0;
      if (toks[1] === '::=' || toks[1] === '->' || toks[1] === '→') { cur = toks[0]; i = 2; raw.push({ lhs: cur, alts: [[]] }); }
      else if (toks[0] === '|' && cur) { raw.push({ lhs: cur, alts: [[]] }); i = 1; }
      else throw Error('Δεν καταλαβαίνω τη γραμμή: ' + line);
      const alts = raw[raw.length - 1].alts;
      for (; i < toks.length; i++) {
        if (toks[i] === '|') alts.push([]); else alts[alts.length - 1].push(toks[i]);
      }
    }
    if (!raw.length) throw Error('Κενή γραμματική.');
    const nts = uniq(raw.map(r => r.lhs));
    const prods = [];
    for (const r of raw) for (const a of r.alts) {
      const rhs = a.filter(t => t !== EPS && t !== 'eps').map(t => /^["“]/.test(t) ? { t: true, v: t.slice(1, -1) } : { t: !nts.includes(t), v: t }).filter(s => s.v !== '');
      prods.push({ lhs: r.lhs, rhs });
    }
    return mkGrammar(nts[0], prods);
  }
  function mkGrammar(start, prods) {
    const nts = uniq(prods.map(p => p.lhs));
    const terms = uniq(prods.flatMap(p => p.rhs.filter(s => s.t).map(s => s.v)));
    return { start, prods, nts, terms };
  }
  const symStr = s => (s.t ? (/^[A-Za-z]{1,2}$/.test(s.v) || /\s/.test(s.v) ? '"' + s.v + '"' : s.v) : s.v);
  const rhsStr = rhs => rhs.length ? rhs.map(symStr).join(' ') : EPS;
  const prodStr = p => p.lhs + ' → ' + rhsStr(p.rhs);
  function grammarText(G) {
    return G.nts.map(A => A + ' ::= ' + G.prods.filter(p => p.lhs === A)
      .map(p => p.rhs.length ? p.rhs.map(s => s.t ? '"' + s.v + '"' : s.v).join(' ') : EPS).join(' | ')).join('\n');
  }

  /* FIRST / FOLLOW */
  function firstOfSeq(seq, first) {
    const out = new Set();
    for (const s of seq) {
      if (s.t) { out.add(s.v); return out; }
      for (const x of first[s.v]) if (x !== EPS) out.add(x);
      if (!first[s.v].has(EPS)) return out;
    }
    out.add(EPS);
    return out;
  }
  function firstFollow(G) {
    const first = {}, follow = {}, why = {};
    G.nts.forEach(A => { first[A] = new Set(); follow[A] = new Set(); why[A] = []; });
    let ch = true;
    while (ch) {
      ch = false;
      for (const p of G.prods) for (const x of firstOfSeq(p.rhs, first))
        if (!first[p.lhs].has(x)) { first[p.lhs].add(x); ch = true; }
    }
    follow[G.start].add(END);
    why[G.start].push(END + ' επειδή είναι το αρχικό σύμβολο');
    ch = true;
    while (ch) {
      ch = false;
      for (const p of G.prods) p.rhs.forEach((s, i) => {
        if (s.t) return;
        const rest = p.rhs.slice(i + 1), f = firstOfSeq(rest, first);
        const add = (items, reason) => {
          const nw = items.filter(x => !follow[s.v].has(x));
          if (!nw.length) return;
          nw.forEach(x => follow[s.v].add(x));
          why[s.v].push(nw.join(' ') + ' από ' + reason);
          ch = true;
        };
        add([...f].filter(x => x !== EPS), 'FIRST(' + rhsStr(rest) + ') στον κανόνα ' + prodStr(p));
        if (f.has(EPS)) add([...follow[p.lhs]], 'FOLLOW(' + p.lhs + ') στον κανόνα ' + prodStr(p));
      });
    }
    return { first, follow, why };
  }

  /* LL(1) */
  function llTable(G) {
    const ff = firstFollow(G), table = {}, conflicts = [];
    G.nts.forEach(A => table[A] = {});
    const select = G.prods.map(p => {
      const f = firstOfSeq(p.rhs, ff.first);
      const set = new Set([...f].filter(x => x !== EPS));
      if (f.has(EPS)) ff.follow[p.lhs].forEach(x => set.add(x));
      return set;
    });
    G.prods.forEach((p, i) => select[i].forEach(a => {
      (table[p.lhs][a] = table[p.lhs][a] || []).push(i);
    }));
    for (const A of G.nts) for (const a in table[A]) if (table[A][a].length > 1) conflicts.push({ nt: A, t: a, prods: table[A][a] });
    return { table, conflicts, select, ...ff };
  }

  /* Λεκτικές μονάδες της εισόδου: μακρύτερο ταίριασμα με τα τερματικά */
  function tokenize(G, w) {
    const terms = [...G.terms].sort((a, b) => b.length - a.length), out = [];
    let i = 0;
    while (i < w.length) {
      if (/\s/.test(w[i])) { i++; continue; }
      const t = terms.find(x => w.startsWith(x, i));
      if (!t) throw Error('Άγνωστη λεκτική μονάδα στη θέση ' + i + ': «' + w.slice(i, i + 8) + '». Τερματικά: ' + G.terms.join(' '));
      out.push(t); i += t.length;
    }
    return out;
  }

  function llParse(G, toks) {
    const { table, conflicts } = llTable(G);
    if (conflicts.length) throw Error('Η γραμματική δεν είναι LL(1) (υπάρχουν συγκρούσεις στον πίνακα).');
    const input = [...toks, END], stack = [{ t: true, v: END }, { t: false, v: G.start }], steps = [];
    let i = 0;
    for (let n = 0; n < 500; n++) {
      const top = stack[stack.length - 1], a = input[i];
      const row = { stack: stack.map(s => s.v).join(' '), input: input.slice(i).join(' ') };
      steps.push(row);
      if (top.t) {
        if (top.v !== a) { row.action = 'σφάλμα: περίμενα ' + top.v; return { ok: false, steps }; }
        if (a === END) { row.action = 'αποδοχή'; return { ok: true, steps }; }
        row.action = 'ταίριασμα ' + a; stack.pop(); i++;
      } else {
        const c = table[top.v][a];
        if (!c) { row.action = 'σφάλμα: κενό κελί M[' + top.v + ', ' + a + ']'; return { ok: false, steps }; }
        const p = G.prods[c[0]];
        row.action = prodStr(p); stack.pop();
        for (let k = p.rhs.length - 1; k >= 0; k--) stack.push(p.rhs[k]);
      }
    }
    throw Error('Πάρα πολλά βήματα.');
  }

  function descentCode(G) {
    const { select, conflicts } = llTable(G);
    const fn = A => A.replace(/'/g, '_p').replace(/[^\p{L}\p{N}_]/gu, '_');
    let out = conflicts.length ? '// ΠΡΟΣΟΧΗ: η γραμματική δεν είναι LL(1), ο κώδικας δεν θα δουλεύει σωστά.\n' : '';
    out += 'void syntaxAnalysis() {\n  lookahead = nexttoken();\n  ' + fn(G.start) + '();\n  if (lookahead != EOF) syntax_error();\n}\nvoid match(t) {\n  if (lookahead == t) lookahead = nexttoken();\n  else syntax_error();\n}\n';
    for (const A of G.nts) {
      const ids = G.prods.map((p, i) => i).filter(i => G.prods[i].lhs === A);
      out += '\nvoid ' + fn(A) + '() {\n';
      ids.forEach((i, k) => {
        const p = G.prods[i];
        const cond = [...select[i]].map(t => 'lookahead == ' + (t === END ? 'EOF' : '"' + t + '"')).join(' || ') || 'false';
        out += (k ? '  else if (' : '  if (') + cond + ') {   // ' + prodStr(p) + '\n';
        out += p.rhs.map(s => '    ' + (s.t ? 'match("' + s.v + '")' : fn(s.v) + '()') + ';\n').join('') || '    // ε: δεν κάνουμε τίποτα\n';
        out += '  }\n';
      });
      out += '  else syntax_error();\n}\n';
    }
    return out;
  }

  /* Απαλοιφή αριστερής αναδρομής και αριστερή παραγοντοποίηση */
  const freshName = (base, used) => { let n = base + "'"; while (used.has(n)) n += "'"; used.add(n); return n; };
  function removeLeftRecursion(G) {
    const used = new Set([...G.nts, ...G.terms]);
    const R = new Map(G.nts.map(A => [A, G.prods.filter(p => p.lhs === A).map(p => p.rhs)]));
    const order = [...G.nts], extra = new Map();
    const log = [];
    const reaches = (from, to, seen = new Set()) => R.get(from).some(r => r[0] && !r[0].t && (r[0].v === to || (!seen.has(r[0].v) && (seen.add(r[0].v), reaches(r[0].v, to, seen)))));
    order.forEach((A, i) => {
      for (let j = 0; j < i; j++) {
        const B = order[j];
        if (!reaches(B, A)) continue; // αντικατάσταση μόνο όταν υπάρχει πράγματι έμμεση αναδρομή
        R.set(A, R.get(A).flatMap(r => r[0] && !r[0].t && r[0].v === B ? R.get(B).map(d => [...d, ...r.slice(1)]) : [r]));
      }
      const rec = R.get(A).filter(r => r[0] && !r[0].t && r[0].v === A).map(r => r.slice(1)).filter(r => r.length);
      if (!rec.length) return;
      const non = R.get(A).filter(r => !(r[0] && !r[0].t && r[0].v === A));
      const A2 = freshName(A, used), ref = { t: false, v: A2 };
      R.set(A, non.map(r => [...r, ref]));
      extra.set(A, [A2, [...rec.map(r => [...r, ref]), []]]);
      log.push('Αριστερή αναδρομή στο ' + A + ': νέο μη τερματικό ' + A2);
    });
    const prods = [];
    for (const A of order) {
      R.get(A).forEach(rhs => prods.push({ lhs: A, rhs }));
      if (extra.has(A)) { const [n, alts] = extra.get(A); alts.forEach(rhs => prods.push({ lhs: n, rhs })); }
    }
    return { G: mkGrammar(G.start, prods), log };
  }
  function leftFactor(G) {
    const used = new Set([...G.nts, ...G.terms]);
    let prods = G.prods.map(p => ({ lhs: p.lhs, rhs: p.rhs }));
    const log = [];
    const same = (a, b) => a.t === b.t && a.v === b.v;
    for (let guard = 0; guard < 50; guard++) {
      let found = null;
      for (let i = 0; i < prods.length && !found; i++) {
        const p = prods[i];
        if (!p.rhs.length) continue;
        const grp = prods.filter(q => q.lhs === p.lhs && q.rhs.length && same(q.rhs[0], p.rhs[0]));
        if (grp.length > 1) found = grp;
      }
      if (!found) break;
      let n = 1;
      while (found.every(q => q.rhs.length > n && same(q.rhs[n], found[0].rhs[n]))) n++;
      const A = found[0].lhs, A2 = freshName(A, used), pre = found[0].rhs.slice(0, n);
      const at = prods.indexOf(found[0]);
      const rest = prods.filter(q => !found.includes(q));
      rest.splice(at, 0, { lhs: A, rhs: [...pre, { t: false, v: A2 }] });
      prods = [...rest, ...found.map(q => ({ lhs: A2, rhs: q.rhs.slice(n) }))];
      log.push('Κοινό πρόθεμα «' + rhsStr(pre) + '» στο ' + A + ': νέο μη τερματικό ' + A2);
    }
    return { G: mkGrammar(G.start, prods), log };
  }

  /* Συντακτικά δένδρα: έως limit διαφορετικά (δείχνει τη διφορούμενη γραμματική) */
  function parseTrees(G, toks, limit = 2) {
    const n = toks.length;
    if (n > 30) throw Error('Πολύ μεγάλη συμβολοσειρά (έως 30 λεκτικές μονάδες).');
    const can = new Set();
    const key = (A, i, j) => A + '|' + i + '|' + j;
    const seqCan = (rhs, i, j) => {
      let pos = new Set([i]);
      for (const s of rhs) {
        const nx = new Set();
        for (const p of pos) {
          if (s.t) { if (p < j && toks[p] === s.v) nx.add(p + 1); }
          else for (let q = p; q <= j; q++) if (can.has(key(s.v, p, q))) nx.add(q);
        }
        pos = nx;
      }
      return pos.has(j);
    };
    for (let ch = true; ch;) {
      ch = false;
      for (const p of G.prods) for (let i = 0; i <= n; i++) for (let j = i; j <= n; j++)
        if (!can.has(key(p.lhs, i, j)) && seqCan(p.rhs, i, j)) { can.add(key(p.lhs, i, j)); ch = true; }
    }
    const active = new Set();
    let budget = 200000;
    function trees(A, i, j) {
      const k = key(A, i, j);
      if (!can.has(k) || active.has(k) || --budget < 0) return [];
      active.add(k);
      const out = [];
      for (const p of G.prods) {
        if (out.length >= limit) break;
        if (p.lhs !== A || !seqCan(p.rhs, i, j)) continue;
        for (const kids of seqs(p.rhs, 0, i, j)) {
          out.push({ sym: A, kids: kids.length ? kids : [{ sym: EPS, leaf: true }] });
          if (out.length >= limit) break;
        }
      }
      active.delete(k);
      return out;
    }
    function seqs(rhs, r, i, j) {
      if (r === rhs.length) return i === j ? [[]] : [];
      const s = rhs[r], out = [];
      if (s.t) {
        if (i < j && toks[i] === s.v) for (const rest of seqs(rhs, r + 1, i + 1, j)) out.push([{ sym: s.v, leaf: true }, ...rest]);
        return out;
      }
      for (let q = i; q <= j && out.length < limit; q++) {
        if (!can.has(key(s.v, i, q)) || !seqCan(rhs.slice(r + 1), q, j)) continue;
        const rest = seqs(rhs, r + 1, q, j);
        if (!rest.length) continue;
        for (const t of trees(s.v, i, q)) for (const rs of rest) if (out.length < limit) out.push([t, ...rs]);
      }
      return out;
    }
    return trees(G.start, 0, n);
  }

  /* Γραμματική τελεστών χωρίς αμφισημία. levels: από τη ΜΙΚΡΟΤΕΡΗ στη μεγαλύτερη προτεραιότητα */
  function operatorGrammar(spec, atoms, base = 'E') {
    const levels = spec.split(/\n/).map(l => l.trim()).filter(Boolean).map(l => {
      const m = l.match(/^(left|right|prefix)\s*:\s*(.+)$/);
      if (!m) throw Error('Κάθε γραμμή: left|right|prefix : τελεστές. Πρόβλημα: ' + l);
      return { assoc: m[1], ops: m[2].trim().split(/\s+/) };
    });
    const name = i => i === 0 ? base : i === levels.length ? 'F' : base + i;
    const lines = levels.map((l, i) => {
      const A = i === 0 ? base : name(i), B = name(i + 1);
      const alts = l.ops.map(op => l.assoc === 'left' ? `${A} "${op}" ${B}` : l.assoc === 'right' ? `${B} "${op}" ${A}` : `"${op}" ${A}`);
      return `${A} ::= ${[...alts, B].join(' | ')}`;
    });
    const F = levels.length ? 'F' : base;
    const at = atoms.trim().split(/\s+/).filter(Boolean).map(a => `"${a}"`);
    lines.push(`${F} ::= ${[`"(" ${base} ")"`, ...at].join(' | ')}`);
    return lines.join('\n');
  }

  /* ===================== SLR(1) ===================== */
  function slr(G) {
    let S2 = G.start + "'";
    while (G.nts.includes(S2)) S2 += "'";
    const prods = [{ lhs: S2, rhs: [{ t: false, v: G.start }] }, ...G.prods];
    const { follow } = firstFollow(G);
    const ik = it => it.p + '.' + it.d;
    function closure(items) {
      const out = [...items], seen = new Set(items.map(ik));
      for (let i = 0; i < out.length; i++) {
        const s = prods[out[i].p].rhs[out[i].d];
        if (s && !s.t) prods.forEach((q, pi) => {
          if (q.lhs === s.v && !seen.has(pi + '.0')) { seen.add(pi + '.0'); out.push({ p: pi, d: 0 }); }
        });
      }
      return out;
    }
    const sig = items => items.map(ik).sort().join(' ');
    const states = [closure([{ p: 0, d: 0 }])], ids = new Map([[sig(states[0]), 0]]), trans = [];
    for (let i = 0; i < states.length; i++) {
      const moves = new Map();
      for (const it of states[i]) {
        const s = prods[it.p].rhs[it.d];
        if (!s) continue;
        const k = (s.t ? 't:' : 'n:') + s.v;
        if (!moves.has(k)) moves.set(k, []);
        moves.get(k).push({ p: it.p, d: it.d + 1 });
      }
      for (const [k, kernel] of moves) {
        const st = closure(kernel), g = sig(st);
        if (!ids.has(g)) { ids.set(g, states.length); states.push(st); }
        trans.push({ from: i, t: k[0] === 't', sym: k.slice(2), to: ids.get(g) });
        if (states.length > 200) throw Error('Πολύ μεγάλη γραμματική.');
      }
    }
    const action = states.map(() => ({})), goto_ = states.map(() => ({})), conflicts = [];
    const put = (i, a, v) => {
      if (!action[i][a]) action[i][a] = v;
      else if (!action[i][a].split('/').includes(v)) { action[i][a] += '/' + v; conflicts.push({ state: i, t: a }); }
    };
    for (const tr of trans) { if (tr.t) put(tr.from, tr.sym, 's' + tr.to); else goto_[tr.from][tr.sym] = tr.to; }
    states.forEach((st, i) => st.forEach(it => {
      if (it.d < prods[it.p].rhs.length) return;
      if (it.p === 0) put(i, END, 'acc'); else follow[prods[it.p].lhs].forEach(a => put(i, a, 'r' + it.p));
    }));
    const itemStr = it => {
      const p = prods[it.p], r = p.rhs.map(symStr);
      r.splice(it.d, 0, '•');
      return p.lhs + ' → ' + r.join(' ');
    };
    return { prods, states, trans, action, goto: goto_, conflicts, itemStr, terms: [...G.terms, END], nts: G.nts };
  }
  function tableText(T) {
    const head = ['#', ...T.terms, ...T.nts];
    const rows = T.action.map((a, i) => [i, ...T.terms.map(t => a[t] || '.'), ...T.nts.map(n => T.goto[i][n] ?? '.')]);
    return [head, ...rows].map(r => r.join('\t')).join('\n');
  }
  /* Πίνακας που δίνεται στο θέμα: 1η γραμμή τα σύμβολα, μετά «κατάσταση κελί κελί …» (κενό κελί = .) */
  function parseTable(G, text) {
    const lines = text.split(/\n/).map(l => l.trim().split(/\s+/)).filter(l => l[0]);
    const head = lines[0][0] === '#' ? lines[0].slice(1) : lines[0];
    const cols = head.map(h => h === 'EOF' ? END : h.replace(/^"|"$/g, ''));
    const action = [], goto_ = [];
    for (const l of lines.slice(1)) {
      const st = +l[0];
      if (!Number.isInteger(st)) throw Error('Η γραμμή πρέπει να ξεκινά με αριθμό κατάστασης: ' + l.join(' '));
      if (l.length !== cols.length + 1) throw Error('Η κατάσταση ' + st + ' έχει ' + (l.length - 1) + ' κελιά αντί για ' + cols.length + ' (κενό κελί = τελεία).');
      action[st] = {}; goto_[st] = {};
      cols.forEach((c, k) => {
        const v = l[k + 1];
        if (v === '.' || v === '-') return;
        if (G.nts.includes(c)) goto_[st][c] = +v; else action[st][c] = v === 'a' ? 'acc' : v;
      });
    }
    return { action, goto: goto_, prods: [null, ...G.prods] };
  }
  function lrParse(T, toks) {
    const input = [...toks, END], stack = [0], steps = [];
    let i = 0;
    const show = () => stack.join(' ');
    for (let n = 0; n < 300; n++) {
      const s = stack[stack.length - 1], a = input[i];
      const row = { stack: show(), input: input.slice(i).join(' ') };
      steps.push(row);
      const act = T.action[s] && T.action[s][a];
      if (!act) { row.action = 'σφάλμα: κενό κελί ACTION[' + s + ', ' + a + ']'; return { ok: false, steps }; }
      if (act.includes('/')) { row.action = 'σύγκρουση ' + act; return { ok: false, steps }; }
      if (act === 'acc') { row.action = 'acc (αποδοχή)'; return { ok: true, steps }; }
      const num = +act.slice(1);
      if (act[0] === 's') { row.action = act + ': μετατόπιση ' + a; stack.push(a, num); i++; continue; }
      const p = act[0] === 'r' && T.prods[num];
      if (!p) throw Error('Μη έγκυρη ενέργεια: ' + act);
      if (stack.length < 2 * p.rhs.length + 1) throw Error('Η στοίβα δεν έχει αρκετά σύμβολα για ' + prodStr(p));
      stack.splice(stack.length - 2 * p.rhs.length, 2 * p.rhs.length);
      const t = stack[stack.length - 1], g = T.goto[t] && T.goto[t][p.lhs];
      if (g === undefined) { row.action = 'σφάλμα: κενό GOTO[' + t + ', ' + p.lhs + ']'; return { ok: false, steps }; }
      row.action = act + ': ' + prodStr(p) + ' , GOTO[' + t + ', ' + p.lhs + '] = ' + g;
      stack.push(p.lhs, g);
    }
    throw Error('Πάρα πολλά βήματα (ίσως ο πίνακας έχει κύκλο).');
  }

  /* ===================== ΚΑΝΟΝΙΚΕΣ ΕΚΦΡΑΣΕΙΣ τύπου Flex ===================== */
  function flexToJs(src, defs) {
    let out = '', i = 0;
    const esc = c => c.replace(/[.*+?^${}()|[\]\\\/]/g, '\\$&');
    while (i < src.length) {
      const c = src[i];
      if (c === '"') {
        const j = src.indexOf('"', i + 1);
        if (j < 0) throw Error('Δεν κλείνουν τα εισαγωγικά.');
        out += '(?:' + esc(src.slice(i + 1, j)) + ')'; i = j + 1;
      } else if (c === '[') {
        let j = i + 1;
        while (j < src.length && (src[j] !== ']' || j === i + 1)) j += src[j] === '\\' ? 2 : 1;
        if (j >= src.length) throw Error('Δεν κλείνει η αγκύλη [.');
        out += src.slice(i, j + 1); i = j + 1;
      } else if (c === '{') {
        const j = src.indexOf('}', i), name = src.slice(i + 1, j);
        if (j < 0) throw Error('Δεν κλείνει το {.');
        if (/^\d+(,\d*)?$/.test(name)) out += src.slice(i, j + 1);
        else if (defs.has(name)) out += '(?:' + defs.get(name) + ')';
        else throw Error('Δεν έχει οριστεί το {' + name + '}. Οι ορισμοί γράφονται πριν χρησιμοποιηθούν.');
        i = j + 1;
      } else if (c === '\\') { out += src.slice(i, i + 2); i += 2; }
      else if (/\s/.test(c)) i++;
      else { out += c === '^' || c === '$' ? '\\' + c : c; i++; }
    }
    return out;
  }
  /* Γραμμές «όνομα = έκφραση»· η τελευταία γραμμή χωρίς «=» (ή ο τελευταίος ορισμός) είναι η ζητούμενη */
  function compileFlex(text) {
    const defs = new Map();
    let last = null;
    for (const line of text.split(/\n/).map(l => l.trim()).filter(l => l && !l.startsWith('//'))) {
      const m = line.match(/^([A-Za-z_]\w*)\s*=\s*(.+)$/);
      last = flexToJs(m ? m[2] : line, defs);
      if (m) defs.set(m[1], last);
    }
    if (last === null) throw Error('Γράψε μια έκφραση.');
    return new RegExp('^(?:' + last + ')$');
  }

  return {
    EPS, END, parseGrammar, mkGrammar, grammarText, rhsStr, prodStr, firstFollow, llTable, llParse, tokenize, descentCode,
    removeLeftRecursion, leftFactor, parseTrees, operatorGrammar, slr, tableText, parseTable, lrParse, compileFlex
  };
});
