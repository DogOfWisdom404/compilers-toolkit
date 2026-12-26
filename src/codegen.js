// Ενδιάμεσος κώδικας (τετράδες με backpatching) και προσομοίωση στοίβας JVM.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.CG = factory();
})(this, function () {
  const RANK = { int: 1, long: 2, float: 3, double: 4 };

  function lex(src) {
    src = src.replace(/\/\/.*$/gm, '');
    const re = /\s*(\d+\.\d+|\d+[Ll]?|[A-Za-z_]\w*|==|!=|<=|>=|&&|\|\||[-+*\/=<>!(){}\[\],;])/y;
    const out = [];
    let i = 0;
    src = src.trimEnd();
    while (i < src.length) {
      re.lastIndex = i;
      const m = re.exec(src);
      if (!m) throw Error('Άγνωστος χαρακτήρας: «' + src.slice(i).trim()[0] + '»');
      out.push(m[1]); i = re.lastIndex;
    }
    return out;
  }

  /* opts: {start: πρώτη τετράδα, fewer: λιγότερα άλματα στο select} */
  function compile(src, opts = {}) {
    const toks = lex(src), start = opts.start ?? 100;
    const quads = [], log = [], sym = new Map();
    let pos = 0, temps = 0;
    const peek = () => toks[pos];
    const next = () => toks[pos++];
    const eat = t => { if (next() !== t) throw Error('Περίμενα «' + t + '» αλλά βρήκα «' + (toks[pos - 1] ?? 'τέλος') + '»'); };
    const opt = t => peek() === t && (pos++, true);
    const nextQuad = () => start + quads.length;
    const gen = (op, a = '-', b = '-', r = '-') => { quads.push([op, a, b, r]); return nextQuad() - 1; };
    const patch = (list, target) => {
      if (!list.length) return;
      list.forEach(q => quads[q - start][3] = target);
      log.push('backpatch({' + list.join(', ') + '}, ' + target + ')');
    };
    const temp = type => ({ place: 't' + (++temps), type });
    const widen = (v, type) => {
      if (v.type === type) return v;
      if (RANK[v.type] > RANK[type]) throw Error('Σφάλμα τύπων: δεν γίνεται σιωπηρά ' + v.type + ' → ' + type + ' (' + v.place + ')');
      const t = temp(type);
      gen(v.type + 'to' + type, v.place, '-', t.place);
      return t;
    };
    const common = (a, b) => RANK[a.type] >= RANK[b.type] ? a.type : b.type;
    const lookup = name => {
      if (!sym.has(name)) throw Error('Η μεταβλητή «' + name + '» δεν έχει δηλωθεί.');
      return sym.get(name);
    };
    const isName = t => /^[A-Za-z_]/.test(t || '');

    function primary() {
      const t = next();
      if (t === '(') { const v = expr(); eat(')'); return v; }
      if (t === '-') { const v = primary(), r = temp(v.type); gen('uminus', v.place, '-', r.place); return r; }
      if (/^\d+\./.test(t)) return { place: t, type: 'float' };
      if (/^\d+[Ll]$/.test(t)) return { place: t, type: 'long' };
      if (/^\d+$/.test(t)) return { place: t, type: 'int' };
      if (!isName(t)) throw Error('Περίμενα έκφραση, βρήκα «' + (t ?? 'τέλος') + '»');
      const s = lookup(t);
      if (opt('[')) {
        const i = expr(); eat(']');
        if (!s.array) throw Error('Το ' + t + ' δεν είναι πίνακας.');
        const r = temp(s.type); gen('=[]', t, i.place, r.place); return r;
      }
      if (s.array) throw Error('Ο πίνακας ' + t + ' χρειάζεται δείκτη.');
      return { place: t, type: s.type };
    }
    function binary(sub, ops) {
      let a = sub();
      while (ops.includes(peek())) {
        const op = next();
        const at = a;
        let b = sub();
        const ty = common(at, b);
        a = widen(at, ty); b = widen(b, ty);
        const r = temp(ty); gen(op, a.place, b.place, r.place); a = r;
      }
      return a;
    }
    const term = () => binary(primary, ['*', '/']);
    const expr = () => binary(term, ['+', '-']);

    /* Συνθήκες με κώδικα αλμάτων: επιστρέφουν {t: truelist, f: falselist} */
    function cond() {
      let c = andCond();
      while (opt('||') || opt('or')) {
        patch(c.f, nextQuad());
        const d = andCond();
        c = { t: c.t.concat(d.t), f: d.f };
      }
      return c;
    }
    function andCond() {
      let c = notCond();
      while (opt('&&') || opt('and')) {
        patch(c.t, nextQuad());
        const d = notCond();
        c = { t: d.t, f: c.f.concat(d.f) };
      }
      return c;
    }
    function notCond() {
      if (opt('!') || opt('not')) { const c = notCond(); return { t: c.f, f: c.t }; }
      if (peek() === '(' && isGroupedCond()) { eat('('); const c = cond(); eat(')'); return c; }
      let a = expr();
      const rel = next();
      if (!['==', '!=', '<', '<=', '>', '>='].includes(rel)) throw Error('Περίμενα τελεστή σύγκρισης, βρήκα «' + (rel ?? 'τέλος') + '»');
      let b = expr();
      const ty = common(a, b);
      a = widen(a, ty); b = widen(b, ty);
      return { t: [gen(rel, a.place, b.place, '*')], f: [gen('jump', '-', '-', '*')] };
    }
    function isGroupedCond() {
      let depth = 0;
      for (let i = pos; i < toks.length; i++) {
        if (toks[i] === '(') depth++;
        else if (toks[i] === ')') { if (--depth === 0) return false; }
        else if (/^(==|!=|<|<=|>|>=|&&|\|\||!|and|or|not)$/.test(toks[i])) return true;
      }
      return false;
    }

    function assignVar(name, v, index) {
      const s = lookup(name);
      v = widen(v, s.type);
      if (index) gen('[]=', v.place, index.place, name);
      else gen(':=', v.place, '-', name);
    }
    /* x = select(E, (E1,V1), (E2,V2), ..., Vdefault); */
    function select(name) {
      eat('(');
      const e = expr(), ends = [];
      while (true) {
        eat(',');
        if (!opt('(')) break;
        let k = expr();
        const ty = common(e, k), a = widen(e, ty);
        k = widen(k, ty);
        let skip;
        if (opts.fewer) skip = [gen('!=', a.place, k.place, '*')];
        else {
          const yes = [gen('==', a.place, k.place, '*')];
          skip = [gen('jump', '-', '-', '*')];
          patch(yes, nextQuad());
        }
        eat(',');
        assignVar(name, expr());
        eat(')');
        ends.push(gen('jump', '-', '-', '*'));
        patch(skip, nextQuad());
      }
      assignVar(name, expr());
      eat(')');
      patch(ends, nextQuad());
    }

    function stmt() {
      const t = peek();
      if (t in RANK) {
        next();
        do {
          const name = next();
          if (!isName(name)) throw Error('Περίμενα όνομα μεταβλητής.');
          let array = false;
          if (opt('[')) { eat(']'); array = true; }
          sym.set(name, { type: t, array });
        } while (opt(','));
        eat(';');
        return [];
      }
      if (opt('{')) {
        let nl = [];
        while (peek() !== '}') {
          if (pos >= toks.length) throw Error('Λείπει «}».');
          patch(nl, nextQuad());
          nl = stmt();
        }
        next();
        return nl;
      }
      if (opt('if')) {
        eat('('); const c = cond(); eat(')');
        patch(c.t, nextQuad());
        const s1 = stmt();
        if (opt('else')) {
          const over = gen('jump', '-', '-', '*');
          patch(c.f, nextQuad());
          return s1.concat([over], stmt());
        }
        return c.f.concat(s1);
      }
      if (opt('while')) {
        const top = nextQuad();
        eat('('); const c = cond(); eat(')');
        patch(c.t, nextQuad());
        patch(stmt(), top);
        gen('jump', '-', '-', top);
        return c.f;
      }
      const name = next();
      if (!isName(name)) throw Error('Περίμενα εντολή, βρήκα «' + name + '»');
      const s = lookup(name);
      let index = null;
      if (opt('[')) { index = expr(); eat(']'); if (!s.array) throw Error('Το ' + name + ' δεν είναι πίνακας.'); }
      else if (s.array) throw Error('Ο πίνακας ' + name + ' χρειάζεται δείκτη.');
      eat('=');
      if (opt('select')) {
        if (index) throw Error('Το select ανατίθεται μόνο σε απλή μεταβλητή.');
        select(name);
      } else assignVar(name, expr(), index);
      eat(';');
      return [];
    }

    let nl = [];
    while (pos < toks.length) { patch(nl, nextQuad()); nl = stmt(); }
    patch(nl, nextQuad());
    return { quads, start, end: nextQuad(), log };
  }
  const quadStr = (q, n) => n + ': (' + q.join(', ') + ')';

  /* ---------- JVM ---------- */
  const TYPE = { i: 'int', l: 'long', f: 'float', d: 'double', a: 'αναφορά' };
  const OPS = { add: '+', sub: '-', mul: '*', div: '/', rem: '%' };
  function runJvm(code, namesText = '') {
    const names = {}, types = {}, stack = [], steps = [], stmts = [];
    namesText.split(/[\n,]+/).map(s => s.trim()).filter(Boolean).forEach(s => {
      const [slot, name] = s.split(/[\s=:]+/);
      names[slot] = name;
    });
    const name = k => names[k] || 'v' + k;
    const par = v => v.atom ? v.s : '(' + v.s + ')';
    const val = (s, type, atom = true) => ({ s, type, atom });
    const pop = () => { if (!stack.length) throw Error('Άδεια στοίβα.'); return stack.pop(); };
    const setType = (v, t) => { if (v.slot !== undefined) types[v.slot] = t; };

    for (const raw of code.split(/\n/)) {
      const line = raw.replace(/\/\/.*$/, '').trim();
      if (!line) continue;
      const [op0, ...args] = line.split(/[\s,]+/);
      let op = op0.toLowerCase(), arg = args[0], m, stmtText = '';
      if ((m = op.match(/^([ilfda](?:load|store))_([0-3])$/))) { op = m[1]; arg = m[2]; }
      try {
        if ((m = op.match(/^([ilfda])load$/))) {
          types[arg] = types[arg] || TYPE[m[1]];
          stack.push({ ...val(name(arg), TYPE[m[1]]), slot: arg });
        } else if ((m = op.match(/^([ilfda])store$/))) {
          const v = pop(); types[arg] = TYPE[m[1]]; stmtText = name(arg) + ' = ' + v.s + ';';
        } else if ((m = op.match(/^([ilfd])const_(m1|\d)$/))) {
          stack.push(val((m[2] === 'm1' ? '-1' : m[2]) + ({ f: '.0f', d: '.0', l: 'L' }[m[1]] || ''), TYPE[m[1]]));
        } else if (op === 'bipush' || op === 'sipush') stack.push(val(arg, 'int'));
        else if (/^ldc/.test(op)) stack.push(val(args.join(' '), /\./.test(arg) ? 'float' : /^"/.test(arg) ? 'String' : 'int'));
        else if ((m = op.match(/^([ilfd])(add|sub|mul|div|rem)$/))) {
          const b = pop(), a = pop();
          stack.push(val(par(a) + ' ' + OPS[m[2]] + ' ' + par(b), TYPE[m[1]], false));
        } else if (/^[ilfd]neg$/.test(op)) { const a = pop(); stack.push(val('-' + par(a), a.type, false)); }
        else if ((m = op.match(/^([ilfd])2([ilfdbcs])$/))) {
          const a = pop(), t = TYPE[m[2]] || { b: 'byte', c: 'char', s: 'short' }[m[2]];
          stack.push(val('(' + t + ')' + par(a), t));
        } else if ((m = op.match(/^([ilfda])aload$/))) {
          const i = pop(), a = pop(), t = TYPE[m[1]];
          setType(a, t + '[]'); stack.push(val(a.s + '[' + i.s + ']', t));
        } else if ((m = op.match(/^([ilfda])astore$/))) {
          const v = pop(), i = pop(), a = pop();
          setType(a, TYPE[m[1]] + '[]'); stmtText = a.s + '[' + i.s + '] = ' + v.s + ';';
        } else if (op === 'iinc') { types[arg] = 'int'; stmtText = name(arg) + ' += ' + args[1] + ';'; }
        else if (op === 'dup') { const a = pop(); stack.push(a, a); }
        else if (op === 'pop') pop();
        else if (op === 'swap') { const a = pop(), b = pop(); stack.push(a, b); }
        else if (/^[ilfda]?return$/.test(op)) stmtText = op === 'return' ? 'return;' : 'return ' + pop().s + ';';
        else throw Error('Η εντολή δεν υποστηρίζεται (τα άλματα και οι κλήσεις μεθόδων λείπουν).');
      } catch (e) { throw Error(line + ': ' + e.message); }
      if (stmtText) stmts.push(stmtText);
      steps.push({ line, stack: stack.map(v => v.s), stmt: stmtText });
    }
    const locals = Object.keys(types).sort((a, b) => a - b).map(k => ({ slot: k, name: name(k), type: types[k] }));
    return { steps, stmts, locals, stack: stack.map(v => v.s) };
  }

  return { compile, quadStr, runJvm };
});
