const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
function show(id, fn) { const el = $('#' + id); try { el.innerHTML = fn() } catch (e) { el.innerHTML = '<div class="err">' + esc(e.message) + '</div>'; console.error(e) } }
function fillSelect(sel, items, onchange) { sel.innerHTML = items.map((x, i) => `<option value="${i}">${esc(x.name)}</option>`).join(''); sel.onchange = () => onchange(items[sel.value]) }
const table = (head, rows) => `<div style="overflow:auto"><table><tr>${head.map(h => `<th>${esc(h)}</th>`).join('')}</tr>${rows.map(r => `<tr>${r.map(c => `<td>${esc(c)}</td>`).join('')}</tr>`).join('')}</table></div>`;
const setStr = s => '{ ' + [...s].join(', ') + ' }';
const getG = () => CT.parseGrammar($('#grText').value);
const verdict = ok => ok ? '<p class="ok">✔ Η συμβολοσειρά γίνεται δεκτή</p>' : '<p class="bad">✘ Συντακτικό σφάλμα</p>';

/* ----- Κανονικές εκφράσεις ----- */
function reTest() {
  show('reOut', () => {
    const re = CT.compileFlex($('#reText').value);
    const lines = id => $(id).value.split('\n').map(s => s.trim()).filter(Boolean);
    const cases = [...lines('#reYes').map(w => [w, true]), ...lines('#reNo').map(w => [w, false])];
    if (!cases.length) return '<p class="mut">Γράψε παραδείγματα για έλεγχο.</p>';
    const fails = cases.filter(([w, want]) => re.test(w) !== want).length;
    return (fails ? `<p class="bad">✘ ${fails} από ${cases.length} δεν βγαίνουν όπως πρέπει</p>` : `<p class="ok">✔ Και τα ${cases.length} παραδείγματα βγαίνουν σωστά</p>`) +
      table(['συμβολοσειρά', 'πρέπει', 'η έκφραση', ''], cases.map(([w, want]) => [w, want ? 'δεκτή' : 'όχι', re.test(w) ? 'δεκτή' : 'όχι', re.test(w) === want ? '✔' : '✘']));
  });
}

/* ----- Γραμματική ----- */
function ffHtml(G) {
  const { first, follow, why } = CT.firstFollow(G);
  return '<h3>Σύνολα FIRST και FOLLOW</h3>' + table(['μη τερματικό', 'FIRST', 'FOLLOW'], G.nts.map(A => [A, setStr(first[A]), setStr(follow[A])])) +
    '<details><summary>Από πού βγήκε κάθε στοιχείο του FOLLOW</summary>' + G.nts.map(A => `<p><b>FOLLOW(${esc(A)})</b>: ${why[A].map(esc).join(' · ') || 'κενό'}</p>`).join('') + '</details>';
}
function ffShow() { show('grOut', () => ffHtml(getG())) }
function llShow() {
  show('grOut', () => {
    const G = getG(), L = CT.llTable(G), cols = [...G.terms, CT.END];
    const rows = G.nts.map(A => [A, ...cols.map(a => (L.table[A][a] || []).map(i => CT.prodStr(G.prods[i])).join('  |  '))]);
    return (L.conflicts.length ? `<p class="bad">✘ Δεν είναι LL(1): ${L.conflicts.map(c => `M[${esc(c.nt)}, ${esc(c.t)}]`).join(', ')}</p>` : '<p class="ok">✔ Είναι LL(1)</p>') + table(['', ...cols], rows) + ffHtml(G);
  });
}
function fixShow() {
  show('grOut', () => {
    const a = CT.removeLeftRecursion(getG()), b = CT.leftFactor(a.G), log = [...a.log, ...b.log];
    if (!log.length) return '<p>Δεν υπάρχει άμεση/έμμεση αριστερή αναδρομή ούτε κοινό πρόθεμα.</p>';
    const c = CT.llTable(b.G).conflicts.length;
    return `<ol>${log.map(x => `<li>${esc(x)}</li>`).join('')}</ol><pre>${esc(CT.grammarText(b.G))}</pre>` +
      (c ? '<p class="bad">Παραμένουν συγκρούσεις: η γραμματική θέλει και άλλη αλλαγή (π.χ. είναι διφορούμενη).</p>' : '<p class="ok">✔ Η νέα γραμματική είναι LL(1). Αντίγραψέ την στο πεδίο πάνω για τον πίνακα.</p>');
  });
}
function rdShow() { show('grOut', () => '<h3>Αναλυτής αναδρομικής κατάβασης (ψευδοκώδικας)</h3><pre>' + esc(CT.descentCode(getG())) + '</pre>') }
function llRun() {
  show('grOut', () => {
    const G = getG(), r = CT.llParse(G, CT.tokenize(G, $('#llWord').value));
    return verdict(r.ok) + table(['στοίβα (κορυφή δεξιά)', 'είσοδος', 'ενέργεια'], r.steps.map(s => [s.stack, s.input, s.action]));
  });
}

/* ----- Δένδρα ----- */
function drawTree(t) {
  let x = 0, depth = 0, edges = '', nodes = '';
  (function walk(n, d) {
    depth = Math.max(depth, d);
    const y = 24 + d * 56;
    let cx;
    if (!n.kids) { const w = Math.max(44, n.sym.length * 9 + 18); cx = x + w / 2; x += w; }
    else {
      const k = n.kids.map(c => walk(c, d + 1));
      cx = (k[0] + k[k.length - 1]) / 2;
      k.forEach(c => edges += `<line x1="${cx}" y1="${y + 8}" x2="${c}" y2="${y + 40}" stroke="currentColor" stroke-width="1"/>`);
    }
    nodes += `<text x="${cx}" y="${y + 4}" text-anchor="middle" font-size="14" fill="${n.leaf ? 'var(--acc)' : 'currentColor'}" font-weight="${n.leaf ? 700 : 400}">${esc(n.sym)}</text>`;
    return cx;
  })(t, 0);
  const W = x + 10, H = 48 + depth * 56;
  return `<div class="svgw"><svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" xmlns="http://www.w3.org/2000/svg">${edges}${nodes}</svg></div>`;
}
function treeShow() {
  show('treeOut', () => {
    const G = getG(), trees = CT.parseTrees(G, CT.tokenize(G, $('#treeWord').value));
    if (!trees.length) return '<p class="bad">✘ Δεν υπάρχει συντακτικό δένδρο: η συμβολοσειρά δεν ανήκει στη γλώσσα.</p>';
    if (trees.length === 1) return '<p class="ok">Ένα συντακτικό δένδρο.</p>' + drawTree(trees[0]);
    return '<p class="bad">Βρέθηκαν τουλάχιστον δύο διαφορετικά δένδρα: η γραμματική είναι διφορούμενη.</p>' + trees.map((t, i) => `<h3>Δένδρο ${i + 1}</h3>` + drawTree(t)).join('');
  });
}
function opMake() {
  show('opOut', () => {
    const g = CT.operatorGrammar($('#opSpec').value, $('#opAtoms').value);
    return `<pre>${esc(g)}</pre><div class="row"><button class="b s" data-action="opUse">Χρήση αυτής της γραμματικής</button></div>`;
  });
}
function opUse() { setGrammar($('#opOut pre').textContent) }

/* ----- SLR ----- */
function slrShow() {
  show('slrOut', () => {
    const G = getG(), T = CT.slr(G);
    const rules = T.prods.map((p, i) => `${i}: ${CT.prodStr(p)}`).join('\n');
    const states = T.states.map((st, i) => {
      const go = T.trans.filter(t => t.from === i).map(t => `GOTO(I${i}, ${t.sym}) = I${t.to}`).join('\n');
      return `<pre><b>I${i}</b>\n${esc(st.map(T.itemStr).join('\n'))}${go ? '\n\n' + esc(go) : ''}</pre>`;
    }).join('');
    const rows = T.action.map((a, i) => [i, ...T.terms.map(t => a[t] || ''), ...T.nts.map(n => T.goto[i][n] ?? '')]);
    return (T.conflicts.length ? `<p class="bad">✘ Δεν είναι SLR(1): συγκρούσεις στις καταστάσεις ${[...new Set(T.conflicts.map(c => c.state))].join(', ')}</p>` : '<p class="ok">✔ Είναι SLR(1)</p>') +
      `<pre>${esc(rules)}</pre><h3>Πίνακας (ACTION | GOTO)</h3>` + table(['', ...T.terms.map(t => t === CT.END ? 'EOF' : t), ...T.nts], rows) +
      `<details><summary>Σύνολα στοιχείων I0…I${T.states.length - 1}</summary>${states}</details>`;
  });
}
function lrRun() {
  show('lrOut', () => {
    const G = getG(), txt = $('#lrTable').value.trim();
    const T = txt ? CT.parseTable(G, txt) : CT.slr(G);
    const r = CT.lrParse(T, CT.tokenize(G, $('#lrWord').value));
    return verdict(r.ok) + table(['βήμα', 'στοίβα', 'είσοδος', 'ενέργεια'], r.steps.map((s, i) => [i, s.stack, s.input, s.action]));
  });
}

/* ----- Ενδιάμεσος κώδικας / JVM ----- */
function irRun() {
  show('irOut', () => {
    const r = CG.compile($('#irText').value, { start: parseInt($('#irStart').value, 10) || 0, fewer: $('#irFewer').checked });
    return `<h3>Τετράδες (τελεστής, όρισμα1, όρισμα2, αποτέλεσμα/στόχος)</h3><pre>${esc(r.quads.map((q, i) => CG.quadStr(q, r.start + i)).join('\n'))}\n${r.end}: …</pre>` +
      `<details${r.log.length ? ' open' : ''}><summary>Βήματα backpatching</summary><pre>${esc(r.log.join('\n') || 'κανένα άλμα')}</pre></details>`;
  });
}
function jvmRun() {
  show('jvmOut', () => {
    const r = CG.runJvm($('#jvmText').value, $('#jvmNames').value);
    return table(['εντολή', 'στοίβα (κορυφή δεξιά)', 'εντολή υψηλού επιπέδου'], r.steps.map(s => [s.line, s.stack.join('  ,  '), s.stmt])) +
      '<h3>Τύποι μεταβλητών</h3>' + table(['θέση', 'όνομα', 'τύπος'], r.locals.map(l => [l.slot, l.name, l.type])) +
      `<h3>Κώδικας</h3><pre>${esc(r.stmts.join('\n') || '(καμία εντολή ανάθεσης: η τιμή μένει στη στοίβα: ' + r.stack.join(', ') + ')')}</pre>`;
  });
}

/* ----- Κάρτες ----- */
const QKEY = 'compKnown';
let qKnown = new Set(), qOrder = [], qIdx = 0, qShown = false;
try { qKnown = new Set(JSON.parse(localStorage.getItem(QKEY) || '[]')) } catch (e) { }
const qSave = () => { try { localStorage.setItem(QKEY, JSON.stringify([...qKnown])) } catch (e) { } };
function qBuild() { qOrder = CARDS.map((_, i) => i).filter(i => !$('#qOnlyUnk').checked || !qKnown.has(i)); qIdx = 0; qShown = false; qRender() }
function qRender() {
  $('#qStat').textContent = `ξέρεις ${qKnown.size} από ${CARDS.length}`;
  if (!qOrder.length) { $('#qCard').innerHTML = '<p class="ok">Τις ξέρεις όλες!</p>'; return }
  qIdx %= qOrder.length;
  const [q, a] = CARDS[qOrder[qIdx]];
  $('#qCard').innerHTML = `<p class="mut">${qIdx + 1} / ${qOrder.length}</p><p><b>${esc(q)}</b></p>` + (qShown ? `<p>${esc(a)}</p><div class="row"><button class="b" data-action="qKnow">Το ήξερα</button><button class="b s" data-action="qUnknow">Δεν το ήξερα</button></div>` : '<div class="row"><button class="b" data-action="qShow">Δείξε την απάντηση</button></div>');
}
function qMark(k) { const id = qOrder[qIdx]; k ? qKnown.add(id) : qKnown.delete(id); qSave(); qIdx++; qShown = false; qRender() }
function qShuffle() { for (let i = qOrder.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1));[qOrder[i], qOrder[j]] = [qOrder[j], qOrder[i]] } qIdx = 0; qShown = false; qRender() }
function qReset() { qKnown.clear(); qSave(); qBuild() }
const qShow = () => { qShown = true; qRender() }, qKnow = () => qMark(true), qUnknow = () => qMark(false);

/* ----- Οδηγός λύσης ----- */
let tutT = 0, tutK = 0;
function tutRender() {
  const steps = TUTORIALS[tutT].steps, [title, body] = steps[tutK];
  show('tutOut', () => `<div class="blk"><h3>${title}</h3>${typeof body === 'function' ? body() : body}</div>`);
  Stage.load(SCENES[tutT][tutK]);
  $('#tutPos').textContent = `βήμα ${tutK + 1} / ${steps.length}`;
  $('[data-action=tutPrev]').disabled = tutK === 0;
  $('[data-action=tutNext]').disabled = tutK === steps.length - 1;
}
function tutPrev() { if (tutK > 0) { tutK--; tutRender() } }
function tutNext() { if (tutK < TUTORIALS[tutT].steps.length - 1) { tutK++; tutRender() } }
function tutTry() {
  const t = TUTORIALS[tutT].try;
  if (t.grammar) setGrammar(t.grammar);
  for (const id in t.set) $('#' + id).value = t.set[id];
  $$('#' + t.tab + ' [id$=Out]').forEach(x => x.innerHTML = '');
  if (t.tab === 't-lr') $('#lrTable').value = '';
  $$('#tabs button')[$$('.panel').findIndex(p => p.id === t.tab)].click();
  scrollTo(0, 0);
}

/* ----- Εκκίνηση ----- */
const ACTIONS = { tutPrev, tutNext, tutTry, stagePrev: () => Stage.prev(), stageNext: () => Stage.next(), stagePlay: () => Stage.play(), reTest, ffShow, llShow, fixShow, rdShow, llRun, treeShow, opMake, opUse, slrShow, lrRun, irRun, jvmRun, qShuffle, qReset, qShow, qKnow, qUnknow };
document.addEventListener('click', e => {
  const b = e.target.closest('[data-action]');
  if (!b || !ACTIONS[b.dataset.action]) return;
  const g = b.closest('.modes');
  if (g) { g.querySelectorAll('button').forEach(x => x.classList.remove('act')); b.classList.add('act') }
  ACTIONS[b.dataset.action]();
});

/* η ίδια γραμματική σε όλες τις καρτέλες */
function setGrammar(text) {
  $$('.gsync').forEach(t => t.value = text);
  ['grOut', 'treeOut', 'slrOut', 'lrOut'].forEach(id => $('#' + id).innerHTML = '');
  $('#lrTable').value = '';
}
document.addEventListener('input', e => {
  if (!e.target.classList.contains('gsync')) return;
  $$('.gsync').forEach(t => { if (t !== e.target) t.value = e.target.value });
});

const loadRe = p => { $('#reText').value = p.text; $('#reYes').value = p.yes; $('#reNo').value = p.no; $('#reOut').innerHTML = '' };
fillSelect($('#rePreset'), RE_PRESETS, loadRe); loadRe(RE_PRESETS[0]);
const loadGr = p => { setGrammar(p.text); $('#llWord').value = $('#treeWord').value = $('#lrWord').value = p.w };
fillSelect($('#grPreset'), GR_PRESETS, loadGr); loadGr(GR_PRESETS[0]);
const loadIr = p => { $('#irText').value = p.text; $('#irOut').innerHTML = '' };
fillSelect($('#irPreset'), IR_PRESETS, loadIr); loadIr(IR_PRESETS[0]);
const loadJvm = p => { $('#jvmText').value = p.text; $('#jvmNames').value = p.names; $('#jvmOut').innerHTML = '' };
fillSelect($('#jvmPreset'), JVM_PRESETS, loadJvm); loadJvm(JVM_PRESETS[0]);
$('#qOnlyUnk').addEventListener('change', qBuild);
$('#irFewer').addEventListener('change', () => { if ($('#irOut').innerHTML) irRun() });

const tabs = $('#tabs');
$$('.panel').forEach((p, i) => {
  const b = document.createElement('button');
  b.textContent = p.dataset.title;
  b.onclick = () => { $$('.panel').forEach(x => x.classList.remove('on')); $$('#tabs button').forEach(x => x.classList.remove('on')); p.classList.add('on'); b.classList.add('on'); history.replaceState(null, '', '#' + p.id) };
  tabs.appendChild(b);
  if (location.hash ? location.hash === '#' + p.id : i === 0) b.click();
});
if (!$('.panel.on')) $('#tabs button').click();
fillSelect($('#tutSel'), TUTORIALS, t => { tutT = TUTORIALS.indexOf(t); tutK = 0; tutRender() });
tutRender();
qBuild();
