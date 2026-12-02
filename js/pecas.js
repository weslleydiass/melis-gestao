/* Melis Gestão — lista de peças (plano de corte) e ferragens do orçamento detalhado.
   Soma m² por material/cor, calcula chapas, fita de borda e ferragens, e pode virar a lista de materiais. */
'use strict';

const FITAS = { '': 'sem fita', '1C': '1 lado curto', '1L': '1 lado longo', '2C': '2 curtos', '2L': '2 longos', '1L1C': '1 longo + 1 curto', '2L1C': '2 longos + 1 curto', '1L2C': '1 longo + 2 curtos', '2L2C': 'todos os lados' };

const chapasLista = () => S.materiais.filter((m) => m.unidade === 'chapa');
const naoChapas = () => S.materiais.filter((m) => m.unidade !== 'chapa');
function fitaMateriais() {
  const fitas = S.materiais.filter((m) => /fita/i.test(m.nome));
  const colorida = fitas.find((m) => /color|amadeir|madeir/i.test(m.nome));
  const padrao = fitas.find((m) => m !== colorida) || colorida || { nome: 'Fita de borda', preco: 2, unidade: 'm' };
  return { padrao, colorida: colorida || padrao, temColorida: !!colorida };
}
const ehBranco = (pc, mat) => /branc/i.test(pc.cor || '') || (!pc.cor && /branc/i.test(mat?.nome || ''));

/** Totais da lista de peças. */
function calcPecas(o) {
  const c = S.config;
  const area = (parseNum(c.chapaL) / 1000) * (parseNum(c.chapaA) / 1000);
  const util = area * pct(c.aproveitamento);
  const grupos = new Map(); const fita = { branca: 0, colorida: 0 }; const avisos = [];
  for (const pc of o.pecas || []) {
    const L = parseNum(pc.l), A = parseNum(pc.a), q = parseNum(pc.qtd) || 0;
    if (!L || !A || !q) continue;
    const mat = S.materiais.find((m) => m.id === pc.mat);
    const chave = (pc.mat || '?') + '|' + norm(pc.cor || '');
    if (!grupos.has(chave)) grupos.set(chave, { mat, cor: pc.cor || '', area: 0, pecas: 0 });
    const g = grupos.get(chave); g.area += (L / 1000) * (A / 1000) * q; g.pecas += q;
    const maior = Math.max(L, A), menor = Math.min(L, A), cod = pc.fita || '';
    const nL = +(cod.match(/(\d)L/)?.[1] || 0), nC = +(cod.match(/(\d)C/)?.[1] || 0);
    fita[ehBranco(pc, mat) ? 'branca' : 'colorida'] += q * (nL * maior + nC * menor) / 1000;
    if (maior > Math.max(parseNum(c.chapaL), parseNum(c.chapaA)) || menor > Math.min(parseNum(c.chapaL), parseNum(c.chapaA)))
      avisos.push(`${pc.nome || 'Peça'} (${num(L, 0)} × ${num(A, 0)} mm) é maior que a chapa — vai emenda ou dividir.`);
  }
  const materiais = [...grupos.values()].map((g) => {
    const exatas = util ? g.area / util : 0; const compra = Math.ceil(exatas - 1e-9);
    return { ...g, exatas, compra, preco: parseNum(g.mat?.preco), valor: compra * parseNum(g.mat?.preco) };
  }).sort((a, b) => (a.mat?.nome || '').localeCompare(b.mat?.nome || '') || a.cor.localeCompare(b.cor));
  const fm = fitaMateriais();
  const fitas = [];
  if (fita.branca) fitas.push({ nome: fm.padrao.nome, m: Math.ceil(fita.branca * 1.1), preco: parseNum(fm.padrao.preco), mat: fm.padrao });
  if (fita.colorida) fitas.push({ nome: fm.colorida.nome + (fm.temColorida ? '' : ' (cores)'), m: Math.ceil(fita.colorida * 1.1), preco: parseNum(fm.colorida.preco), mat: fm.colorida });
  fitas.forEach((f) => { f.valor = f.m * f.preco; });
  const ferr = (o.ferr || []).filter((f) => parseNum(f.qtd)).map((f) => ({ ...f, valor: parseNum(f.qtd) * parseNum(f.preco) }));
  const tot = { chapas: materiais.reduce((s, m) => s + m.compra, 0), chapasR: materiais.reduce((s, m) => s + m.valor, 0), fitaR: fitas.reduce((s, f) => s + f.valor, 0),
    ferrR: ferr.reduce((s, f) => s + f.valor, 0), pecas: (o.pecas || []).reduce((s, p) => s + (parseNum(p.l) && parseNum(p.a) ? parseNum(p.qtd) : 0), 0), area: materiais.reduce((s, m) => s + m.area, 0) };
  tot.total = tot.chapasR + tot.fitaR + tot.ferrR;
  return { materiais, fitas, ferr, tot, util, avisos, semFitaColorida: !!fita.colorida && !fm.temColorida };
}
const FITA_CURTA = { '1C': '1 curto', '1L': '1 longo', '2C': '2 curtos', '2L': '2 longos', '1L1C': '1L + 1C', '2L1C': '2L + 1C', '1L2C': '1L + 2C', '2L2C': 'todos' };
const matCurto = (mat, cor) => `${(mat?.nome || '?').match(/MDF\s*\d+\s*mm/i)?.[0].replace(/\s*mm/i, '') || (mat?.nome || '?').split(' –')[0]}${cor ? ' – ' + cor : ''}`;
const nomeMaterial = (g) => `${(g.mat?.nome || 'Material?').split(' –')[0]}${g.cor ? ' – ' + g.cor : ''}`;

/* ---------- tela ---------- */
function pecasCardHTML(o) {
  return `<div class="card" id="pecas-card"><details class="recolhe" ${S.ui.pecasAberto ? 'open' : ''} id="pecas-det">
    <summary><span>Lista de peças e ferragens <small class="sub" id="pecas-sum"></small></span></summary>
    <div id="pecas-box">${pecasCorpoHTML(o)}</div></details></div>`;
}
function grupoMoveis(o) {
  const nomes = []; (o.pecas || []).forEach((p) => { if (!nomes.includes(p.movel || '')) nomes.push(p.movel || ''); });
  (o.ferr || []).forEach((f) => { if (!nomes.includes(f.movel || '')) nomes.push(f.movel || ''); });
  return nomes;
}
function pecasCorpoHTML(o) {
  const ch = chapasLista();
  const optMat = (sel) => ch.map((m) => `<option value="${m.id}" ${m.id === sel ? 'selected' : ''}>${esc(m.nome.split(' –')[0])}</option>`).join('') + (sel && !ch.some((m) => m.id === sel) ? `<option value="${esc(sel)}" selected>(material removido)</option>` : '');
  const optFita = (sel) => Object.entries(FITAS).map(([k, n]) => `<option value="${k}" ${k === (sel || '') ? 'selected' : ''}>${k ? `Fita: ${n}` : 'Sem fita'}</option>`).join('');
  const optFerr = (sel) => `<option value="">Outro…</option>` + naoChapas().filter((m) => !/fita/i.test(m.nome)).map((m) => `<option value="${m.id}" ${m.id === sel ? 'selected' : ''}>${esc(m.nome)}</option>`).join('');
  const moveis = grupoMoveis(o);
  const cores = [...new Set((o.pecas || []).map((p) => p.cor).filter(Boolean))];
  return `
    <div class="dica" style="margin:4px 0 10px">Liste as peças de cada móvel (medidas em mm). O app soma a área por material e cor, calcula as chapas (com ${num(S.config.aproveitamento)}% de aproveitamento), a fita de borda (+10% de perda) e as ferragens.</div>
    <datalist id="dl-cores">${['Branco TX', ...cores].filter((v, i, a) => a.indexOf(v) === i).map((c) => `<option value="${esc(c)}">`).join('')}</datalist>
    ${moveis.map((mv, gi) => {
      const pcs = (o.pecas || []).map((p, i) => [p, i]).filter(([p]) => (p.movel || '') === mv);
      const fs = (o.ferr || []).map((f, i) => [f, i]).filter(([f]) => (f.movel || '') === mv);
      return `<div class="pc-grupo">
        <div class="pc-grupo-cab"><input class="inp" data-grp="${gi}" value="${esc(mv)}" placeholder="Nome do móvel"><span class="selo">${pcs.reduce((s, [p]) => s + (parseNum(p.qtd) || 0), 0)} peças</span></div>
        ${pcs.map(([p, i]) => `<div class="pc">
          <input class="inp pc-nome" data-pc="${i}" data-k="nome" value="${esc(p.nome)}" placeholder="Peça (ex.: lateral)">
          <div class="pc-dims">
            ${campoNum(`data-pc="${i}" data-k="l"`, p.l, { ph: 'Comp.' })}<span>×</span>${campoNum(`data-pc="${i}" data-k="a"`, p.a, { ph: 'Larg.' })}
            ${campoNum(`data-pc="${i}" data-k="qtd"`, p.qtd, { suf: 'un', ph: '1' })}
          </div>
          <div class="pc-mat">
            <select class="inp" data-pc="${i}" data-k="mat">${optMat(p.mat)}</select>
            <input class="inp" data-pc="${i}" data-k="cor" value="${esc(p.cor || '')}" list="dl-cores" placeholder="Cor">
          </div>
          <div class="pc-mat">
            <select class="inp" data-pc="${i}" data-k="fita">${optFita(p.fita)}</select>
            <button class="btn-x" data-act="pc-del" data-i="${i}" aria-label="Remover peça">×</button>
          </div>
        </div>`).join('')}
        ${fs.length ? `<div class="pc-sub">Ferragens</div>${fs.map(([f, i]) => `<div class="pc-ferr">
          <select class="inp" data-fe="${i}" data-k="matId">${optFerr(f.matId)}</select>
          ${f.matId ? '' : `<input class="inp" data-fe="${i}" data-k="nome" value="${esc(f.nome || '')}" placeholder="Nome da ferragem">`}
          <div class="pc-dims">${campoNum(`data-fe="${i}" data-k="qtd"`, f.qtd, { suf: 'un', ph: '1' })}${campoRS(`data-fe="${i}" data-k="preco"`, f.preco)}
          <button class="btn-x" data-act="fe-del" data-i="${i}" aria-label="Remover ferragem">×</button></div>
        </div>`).join('')}` : ''}
        <div class="btns b2" style="margin-top:8px"><button class="btn contorno peq" data-act="pc-add" data-g="${gi}">${IC.novo} Peça</button><button class="btn contorno peq" data-act="fe-add" data-g="${gi}">${IC.novo} Ferragem</button></div>
      </div>`;
    }).join('')}
    <button class="btn contorno bloco" data-act="pc-movel">${IC.novo} Novo móvel na lista</button>
    <div id="pecas-resumo" style="margin-top:12px"></div>`;
}
function pecasResumoHTML(o) {
  const r = calcPecas(o);
  if (!r.tot.pecas && !r.ferr.length) return '<div class="lista-vazia" style="padding:16px">Nenhuma peça ainda.</div>';
  const L = (a, b, cls = '') => `<div class="resumo-lin ${cls}"><span>${a}</span><b>${b}</b></div>`;
  return `<div class="pc-resumo">
    <h3>Resumo das peças</h3>
    ${r.materiais.map((g) => L(`${esc(matCurto(g.mat, g.cor))}<br><small class="sub">${num(g.pecas)} peças · ${num(g.area)} m² · ${num(g.exatas)} chapa(s) → compra ${g.compra}</small>`, brl(g.valor))).join('')}
    ${L(`Chapas (${r.tot.chapas})`, brl(r.tot.chapasR), 'forte')}
    ${r.fitas.map((f) => L(`${esc(f.nome)} · ${num(f.m, 0)} m`, brl(f.valor))).join('')}
    ${r.ferr.length ? L(`Ferragens (${num(r.ferr.reduce((s, f) => s + parseNum(f.qtd), 0))} itens)`, brl(r.tot.ferrR)) : ''}
    ${L('Total de material', brl(r.tot.total), 'forte')}
    ${r.semFitaColorida ? '<div class="dica">Fita das peças coloridas calculada com o preço da fita comum. Cadastre "Fita de borda colorida/amadeirada" em Preços para o valor exato.</div>' : ''}
    ${r.avisos.length ? `<div class="ia-duvidas"><b>Atenção:</b><ul>${r.avisos.map((a) => `<li>${esc(a)}</li>`).join('')}</ul></div>` : ''}
    <div class="btns" style="margin-top:10px">
      <button class="btn primario" data-act="pc-usar">${IC.ok} Usar no orçamento (materiais)</button>
      <button class="btn escuro" data-act="pc-pdf">${IC.pdf} PDF da lista para conferir</button>
    </div>
  </div>`;
}
function atualizarPecas(o) {
  const box = $('#pecas-resumo'); if (box) box.innerHTML = pecasResumoHTML(o);
  const s = $('#pecas-sum'); if (s) { const r = calcPecas(o); s.textContent = r.tot.pecas ? `· ${num(r.tot.pecas)} peças · ${r.tot.chapas} chapas · ${brl(r.tot.total)}` : ''; }
}
function redesenharPecas() { const b = $('#pecas-box'); if (b) b.innerHTML = pecasCorpoHTML(S.draft); atualizarPecas(S.draft); }

/** Gera as linhas de materiais do orçamento a partir da lista de peças. */
function materiaisDasPecas(o) {
  const r = calcPecas(o);
  return [
    ...r.materiais.map((g) => ({ matId: g.mat?.id, nome: nomeMaterial(g), unidade: 'chapa', qtd: String(g.compra), preco: g.preco })),
    ...r.fitas.map((f) => ({ matId: f.mat?.id, nome: f.nome, unidade: 'm', qtd: String(f.m), preco: f.preco })),
    ...r.ferr.map((f) => { const m = S.materiais.find((x) => x.id === f.matId); return { matId: f.matId || undefined, nome: (m?.nome || f.nome || 'Ferragem') + (f.movel ? ` (${f.movel})` : ''), unidade: m?.unidade || 'un', qtd: numCampo(parseNum(f.qtd)), preco: parseNum(f.preco) }; }),
  ];
}

/* ---------- eventos ---------- */
document.addEventListener('toggle', (e) => { if (e.target.id === 'pecas-det') S.ui.pecasAberto = e.target.open; if (e.target.id === 'mats-det') S.ui.matsAberto = e.target.open; }, true);
document.addEventListener('input', (e) => {
  const t = e.target, ds = t.dataset, d = S.draft;
  if (ds.pc != null && ds.k && t.tagName !== 'SELECT') { d.pecas[+ds.pc][ds.k] = t.value; salvarRascunho(); atualizarPecas(d); }
  else if (ds.fe != null && ds.k && t.tagName !== 'SELECT') { d.ferr[+ds.fe][ds.k] = t.value; salvarRascunho(); atualizarPecas(d); }
});
document.addEventListener('change', (e) => {
  const t = e.target, ds = t.dataset, d = S.draft;
  if (ds.pc != null && ds.k && t.tagName === 'SELECT') { d.pecas[+ds.pc][ds.k] = t.value; salvarRascunho(); atualizarPecas(d); }
  else if (ds.fe != null && ds.k === 'matId') {
    const f = d.ferr[+ds.fe]; f.matId = t.value; const m = S.materiais.find((x) => x.id === t.value);
    if (m) { f.nome = m.nome; f.preco = m.preco; } salvarRascunho(); redesenharPecas();
  } else if (ds.grp != null) {
    const antigo = grupoMoveis(d)[+ds.grp], novo = t.value.trim();
    (d.pecas || []).forEach((p) => { if ((p.movel || '') === antigo) p.movel = novo; });
    (d.ferr || []).forEach((f) => { if ((f.movel || '') === antigo) f.movel = novo; });
    salvarRascunho(); redesenharPecas();
  }
});
document.addEventListener('click', async (e) => {
  const el = e.target.closest('[data-act^="pc-"],[data-act^="fe-"]'); if (!el) return;
  const d = S.draft; d.pecas = d.pecas || []; d.ferr = d.ferr || [];
  const mv = grupoMoveis(d)[+el.dataset.g] ?? '';
  switch (el.dataset.act) {
    case 'pc-add': {
      const ult = [...d.pecas].reverse().find((p) => (p.movel || '') === mv);
      d.pecas.push({ movel: mv, nome: '', l: '', a: '', qtd: '1', mat: ult?.mat || chapasLista()[0]?.id || '', cor: ult?.cor || '', fita: '1L' });
      salvarRascunho(); redesenharPecas(); break;
    }
    case 'fe-add': { const m = naoChapas().find((x) => /dobradi/i.test(x.nome)); d.ferr.push({ movel: mv, matId: m?.id || '', nome: m?.nome || '', qtd: '1', preco: m?.preco ?? '' }); salvarRascunho(); redesenharPecas(); break; }
    case 'pc-movel': {
      const nome = `Móvel ${grupoMoveis(d).length + 1}`;
      d.pecas.push({ movel: nome, nome: 'Lateral', l: '', a: '', qtd: '2', mat: chapasLista()[0]?.id || '', cor: '', fita: '1L' });
      salvarRascunho(); redesenharPecas(); break;
    }
    case 'pc-del': if (await confirmar(`Remover a peça <b>${esc(d.pecas[+el.dataset.i].nome || '')}</b>?`, { ok: 'Remover' })) { d.pecas.splice(+el.dataset.i, 1); salvarRascunho(); redesenharPecas(); } break;
    case 'fe-del': if (await confirmar('Remover esta ferragem?', { ok: 'Remover' })) { d.ferr.splice(+el.dataset.i, 1); salvarRascunho(); redesenharPecas(); } break;
    case 'pc-usar': {
      const novos = materiaisDasPecas(d); if (!novos.length) { toast('A lista está vazia'); break; }
      if (d.mats.length && !(await confirmar(`Substituir os ${d.mats.length} materiais do orçamento pelos ${novos.length} calculados da lista de peças?`, { ok: 'Substituir', perigo: false, titulo: 'Usar lista de peças' }))) break;
      d.mats = novos; salvarRascunho(); renderEditor(); toast('Materiais atualizados pela lista de peças'); break;
    }
    case 'pc-pdf': pdfListaPecas(d); break;
  }
});

/* ---------- PDF da lista de peças (para conferir) ---------- */
async function pdfListaPecas(o) {
  let R; try { await carregarJsPDF(); R = await recursosPDF(); } catch (e) { toast('Não foi possível carregar o gerador de PDF'); return; }
  const { jsPDF } = window.jspdf; const r = calcPecas(o);
  const doc = new jsPDF({ unit: 'pt', format: 'a4' });
  doc.addFileToVFS('DejaVuSans.ttf', R.sans); doc.addFont('DejaVuSans.ttf', 'Sans', 'normal');
  doc.addFileToVFS('DejaVuSans-Bold.ttf', R.sansB); doc.addFont('DejaVuSans-Bold.ttf', 'Sans', 'bold');
  doc.addFileToVFS('DejaVuSerif.ttf', R.serif); doc.addFont('DejaVuSerif.ttf', 'Serif', 'normal');
  const W = 595.28, H = 841.89, ML = 51, MR = W - 48, LARG = MR - ML, BASE = H - 42;
  const PRETO = [26, 26, 26], CINZA = [122, 122, 122], CINZA2 = [138, 138, 138], LINHA = [217, 217, 217], COBRE = [168, 101, 63], FUNDO = [236, 236, 236];
  const f = (e, t, c) => { doc.setFont(e === 'serif' ? 'Serif' : 'Sans', e === 'bold' ? 'bold' : 'normal'); doc.setFontSize(t); doc.setTextColor(...c); };
  const linha = (y, cor = LINHA, w = 0.6) => { doc.setDrawColor(...cor); doc.setLineWidth(w); doc.line(ML, y, MR, y); };
  const esp = (t, x, y, cs, dir) => doc.text(t, dir ? x - doc.getTextWidth(t) - cs * (t.length - 1) : x, y, { charSpace: cs });
  const rod = () => { f('normal', 6.8, CINZA2); doc.text('MELIS MÓVEIS PLANEJADOS • Lista de peças para conferência • uso interno', ML, H - 18); doc.text(String(doc.getNumberOfPages()).padStart(2, '0'), MR, H - 18, { align: 'right' }); };
  const nova = () => { rod(); doc.addPage(); doc.addImage(R.logo, 'PNG', ML + 2, 21, 44, 44 * 315 / 443); f('normal', 7.6, CINZA); esp(`LISTA DE PEÇAS${o.cliente ? ' • ' + o.cliente.toUpperCase() : ''}`, MR, 36, 0.5, true); linha(60); return 76; };
  doc.addImage(R.logo, 'PNG', ML + 2, 31, 72, 72 * 315 / 443);
  f('bold', 9, CINZA); esp('LISTA DE PEÇAS E FERRAGENS', MR, 54, 0.6, true);
  f('normal', 8.5, CINZA); esp(`USO INTERNO • ${dataBR(hoje()).replace(/\//g, '.')}`, MR, 66, 0.5, true);
  linha(87);
  f('serif', 24, PRETO); doc.text('Lista de Peças', ML, 124);
  f('normal', 9.6, CINZA); doc.text(`${o.cliente ? 'Cliente: ' + o.cliente + ' • ' : ''}${num(r.tot.pecas)} peças • ${num(r.tot.area)} m² • ${r.tot.chapas} chapas • medidas em mm (comprimento × largura)`, ML, 142);
  let y = 166;
  const cols = [{ t: 'PEÇA', x: ML + 4 }, { t: 'MEDIDAS (MM)', x: ML + 172 }, { t: 'QTD', x: ML + 250 }, { t: 'MATERIAL / COR', x: ML + 278 }, { t: 'FITA', x: MR - 4, dir: true }];
  const cab = (yy) => { f('bold', 6.4, CINZA); cols.forEach((c) => esp(c.t, c.x, yy, 1.1, c.dir)); linha(yy + 5, CINZA2, 0.8); return yy + 5; };
  for (const mv of grupoMoveis(o)) {
    const pcs = (o.pecas || []).filter((p) => (p.movel || '') === mv && parseNum(p.l) && parseNum(p.a));
    const fs = (o.ferr || []).filter((x) => (x.movel || '') === mv && parseNum(x.qtd));
    if (!pcs.length && !fs.length) continue;
    if (y + 60 > BASE) y = nova();
    f('bold', 10.5, COBRE); doc.text(mv || 'Sem móvel', ML, y); y += 12; y = cab(y);
    for (const p of pcs) {
      if (y + 15 > BASE) { y = nova(); f('bold', 9, COBRE); doc.text(`${mv || 'Sem móvel'} (cont.)`, ML, y); y = cab(y + 12); }
      const mat = S.materiais.find((m) => m.id === p.mat);
      y += 12;
      f('normal', 8.6, PRETO); doc.text(doc.splitTextToSize(p.nome || '—', 164)[0], cols[0].x, y);
      f('bold', 8.6, PRETO); doc.text(`${num(parseNum(p.l), 0)} × ${num(parseNum(p.a), 0)}`, cols[1].x, y);
      doc.text(num(parseNum(p.qtd)), cols[2].x, y);
      f('normal', 8, PRETO); doc.text(doc.splitTextToSize(matCurto(mat, p.cor), 156)[0], cols[3].x, y);
      f('normal', 7.6, CINZA); doc.text(p.fita ? FITA_CURTA[p.fita] : '—', cols[4].x, y, { align: 'right' });
      y += 4; linha(y);
    }
    if (fs.length) {
      y += 13; f('bold', 7.6, CINZA); esp('FERRAGENS', ML + 4, y, 1.1);
      for (const x of fs) { const m = S.materiais.find((k) => k.id === x.matId); y += 12; if (y > BASE) y = nova(); f('normal', 8.6, PRETO); doc.text(`${num(parseNum(x.qtd))} × ${m?.nome || x.nome || 'Ferragem'}`, ML + 4, y); doc.text(brl(parseNum(x.qtd) * parseNum(x.preco)), MR - 4, y, { align: 'right' }); }
      y += 4; linha(y);
    }
    y += 20;
  }
  // resumo
  const linhasR = [
    ...r.materiais.map((g) => [matCurto(g.mat, g.cor), `${num(g.area)} m²`, `${num(g.exatas)} → ${g.compra}`, brl(g.valor)]),
    ...r.fitas.map((x) => [x.nome, `${num(x.m, 0)} m`, '', brl(x.valor)]),
    ['Ferragens', `${num(r.ferr.reduce((s, x) => s + parseNum(x.qtd), 0))} itens`, '', brl(r.tot.ferrR)],
  ];
  if (y + 60 + linhasR.length * 17 > BASE) y = nova();
  f('bold', 7.4, CINZA); esp('RESUMO DE MATERIAL', ML, y, 1.6); y += 14;
  f('bold', 6.4, CINZA); esp('MATERIAL / COR', ML + 4, y, 1.1); esp('ÁREA', ML + 280, y, 1.1); esp('CHAPAS', ML + 340, y, 1.1); esp('VALOR', MR - 4, y, 1.1, true); linha(y + 5, CINZA2, 0.8); y += 5;
  for (const l of linhasR) {
    y += 13; f('normal', 8.6, PRETO); doc.text(doc.splitTextToSize(l[0], 220)[0], ML + 4, y); doc.text(l[1], ML + 280, y); doc.text(l[2], ML + 340, y); f('bold', 8.8, PRETO); doc.text(l[3], MR - 4, y, { align: 'right' }); y += 4; linha(y);
  }
  doc.setFillColor(...FUNDO); doc.rect(ML, y, LARG, 20, 'F'); f('bold', 9.4, PRETO); doc.text(`Total de material (${r.tot.chapas} chapas + fita + ferragens)`, ML + 4, y + 13.5); doc.text(brl(r.tot.total), MR - 4, y + 13.5, { align: 'right' });
  y += 34;
  if (r.avisos.length) { f('normal', 7.8, COBRE); r.avisos.forEach((a) => { if (y > BASE) y = nova(); doc.text('• ' + a, ML, y); y += 10; }); }
  f('normal', 7.8, CINZA); doc.text('Fita: L = lado longo, C = lado curto. Chapas: quantidade exata → quantidade a comprar.', ML, Math.min(y + 4, BASE)); y += 11;
  doc.text(`Chapa ${num(parseNum(S.config.chapaL), 0)} × ${num(parseNum(S.config.chapaA), 0)} mm com ${num(S.config.aproveitamento)}% de aproveitamento (${num(r.util)} m² úteis). Fita com 10% de perda.`, ML, Math.min(y + 4, BASE));
  rod();
  const nome = `Lista de pecas${o.cliente ? ' - ' + o.cliente : ''}.pdf`.replace(/[\\/:*?"<>|]+/g, '');
  const blob = doc.output('blob'); const arq = new File([blob], nome, { type: 'application/pdf' });
  const share = !!(navigator.canShare && navigator.canShare({ files: [arq] }));
  abrirModal(`<h3>Lista de peças pronta</h3><p class="msg" style="font-size:14.5px">${esc(nome)}</p><div class="btns">
    ${share ? `<button class="btn verde" data-p="share">${IC.compart} Enviar</button>` : ''}<button class="btn primario" data-p="baixar">${IC.baixar} Baixar PDF</button><button class="btn contorno" data-p="x">Fechar</button></div>`,
  (m) => m.addEventListener('click', async (e) => { const b = e.target.closest('[data-p]'); if (!b) return; if (b.dataset.p === 'share') { try { await navigator.share({ files: [arq] }); } catch (er) {} } else if (b.dataset.p === 'baixar') baixarBlob(blob, nome); fecharModal(); }));
}
