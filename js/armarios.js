/* Melis Gestão — montador de armários (orçamento manual e por foto).
   Cada armário (tipo, medidas, portas, gavetas…) vira peças de MDF e ferragens na lista de peças.
   Regra da casa: caixa interna branca; portas e frentes na cor escolhida. */
'use strict';

const ESP = 15; // espessura da caixa (mm)
const TIPOS_ARM = {
  superior:    { nome: 'Armário superior (aéreo)', L: 800, A: 700, P: 350, portas: 2, gavetas: 0, prat: 1, div: 0, fundo: true, rodape: false, travessas: false },
  inferior:    { nome: 'Armário inferior (balcão)', L: 800, A: 720, P: 550, portas: 2, gavetas: 0, prat: 1, div: 0, fundo: false, rodape: true, travessas: true },
  gaveteiro:   { nome: 'Gaveteiro', L: 500, A: 720, P: 550, portas: 0, gavetas: 4, prat: 0, div: 0, fundo: false, rodape: true, travessas: true },
  torre:       { nome: 'Torre / paneleiro', L: 600, A: 2200, P: 550, portas: 2, gavetas: 0, prat: 3, div: 0, fundo: true, rodape: true, travessas: false },
  guardaroupa: { nome: 'Guarda-roupa', L: 1800, A: 2400, P: 550, portas: 3, gavetas: 4, prat: 2, div: 1, fundo: true, rodape: true, travessas: false },
  nicho:       { nome: 'Nicho / estante aberta', L: 800, A: 350, P: 300, portas: 0, gavetas: 0, prat: 0, div: 0, fundo: true, rodape: false, travessas: false },
};
const TIPO_PORTA = { giro: 'De giro', basculante: 'Basculante', correr: 'De correr' };
const PUXADOR = { comum: 'Puxador comum', cava: 'Puxador cava (usinado)', perfil: 'Perfil de alumínio' };
const BRANCO = 'Branco TX';

function novoArmario(tipo = 'superior', base = {}) {
  const t = TIPOS_ARM[tipo] || TIPOS_ARM.superior;
  return {
    id: uid(), tipo, nome: base.nome || t.nome, L: String(t.L), A: String(t.A), P: String(t.P), qtd: '1',
    portas: String(t.portas), tipoPorta: 'giro', portaBranca: false, corPorta: base.corPorta || '',
    caixaCor: false, corCaixa: '', gavetas: String(t.gavetas), prat: String(t.prat), div: String(t.div),
    fundo: t.fundo, rodape: t.rodape, puxador: base.puxador || 'comum',
  };
}

/* ---------- materiais da lista de preços ---------- */
function acharMat(re, unidade) { return S.materiais.find((m) => (!unidade || m.unidade === unidade) && re.test(m.nome)); }
function matsPadrao() {
  const ch = S.materiais.filter((m) => m.unidade === 'chapa');
  return {
    branco: S.materiais.find((m) => m.id === 'm1') || ch.find((m) => /15/.test(m.nome) && /branc/i.test(m.nome)) || ch[0],
    cor15: S.materiais.find((m) => m.id === 'm2') || ch.find((m) => /15/.test(m.nome) && /cor|amadeir/i.test(m.nome)) || ch[0],
    cor18: S.materiais.find((m) => m.id === 'm3') || ch.find((m) => /18/.test(m.nome)) || ch[0],
    fundo: S.materiais.find((m) => m.id === 'm4') || ch.find((m) => /\b6\s*mm/i.test(m.nome)) || ch[0],
    dobradica: acharMat(/dobradi.*amortec/i) || acharMat(/dobradi/i),
    corredica: acharMat(/corredi/i),
    puxador: acharMat(/^puxador/i),
    perfil: acharMat(/perfil/i),
    pistao: acharMat(/pist[aã]o/i),
    correr: acharMat(/correr/i),
    kit: acharMat(/parafus/i),
    pe: acharMat(/p[eé] regul|sapata/i),
  };
}
const dobradicasPorPorta = (alturaPorta) => (alturaPorta <= 900 ? 2 : alturaPorta <= 1600 ? 3 : 4);

/** Gera peças e ferragens de uma lista de armários. */
function gerarPecasArmarios(armarios) {
  const M = matsPadrao(); const pecas = []; const ferr = []; const avisos = [];
  const addF = (movel, mat, nome, qtd) => {
    if (qtd <= 0) return;
    if (!mat) avisos.push(`"${nome}" não está na sua lista de preços (aba Preços): entrou com preço 0.`);
    ferr.push({ movel, matId: mat?.id || '', nome: mat?.nome || nome, qtd: String(Math.round(qtd * 100) / 100), preco: mat ? mat.preco : 0, gen: true });
  };
  let modulos = 0;
  for (const a of armarios) {
    const L = parseNum(a.L), A = parseNum(a.A), P = parseNum(a.P), n = Math.max(1, Math.round(parseNum(a.qtd) || 1));
    if (!L || !A || !P) { avisos.push(`${a.nome || 'Armário'}: preencha comprimento, altura e profundidade.`); continue; }
    modulos += n;
    const mv = a.nome || TIPOS_ARM[a.tipo]?.nome || 'Armário';
    const corFrente = a.portaBranca ? BRANCO : (a.corPorta || 'Cor a definir');
    const matCaixa = a.caixaCor ? M.cor15 : M.branco, corCaixa = a.caixaCor ? (a.corCaixa || corFrente) : BRANCO;
    const matFrente = a.portaBranca ? M.branco : (a.tipo === 'guardaroupa' ? M.cor18 : M.cor15);
    const P_ = (nome, l, w, qtd, mat, cor, fita) => { if (l > 0 && w > 0 && qtd > 0) pecas.push({ movel: mv, nome, l: String(Math.round(l)), a: String(Math.round(w)), qtd: String(qtd * n), mat: mat?.id || '', cor, fita, gen: true }); };
    const rod = a.rodape ? 100 : 0, nDiv = Math.max(0, Math.round(parseNum(a.div))), nPrat = Math.max(0, Math.round(parseNum(a.prat)));
    const nPortas = Math.max(0, Math.round(parseNum(a.portas))), nGav = Math.max(0, Math.round(parseNum(a.gavetas)));
    const Acx = A - rod;                      // altura da caixa
    const Lint = L - 2 * ESP;                 // largura interna
    const Pint = P - (a.fundo ? 6 : 0) - 20;  // profundidade de prateleiras/divisórias
    // caixa
    P_('Lateral', A, P, 2, matCaixa, corCaixa, '1L');
    P_('Base (piso)', Lint, P, 1, matCaixa, corCaixa, '1L');
    if (TIPOS_ARM[a.tipo]?.travessas) P_('Travessa superior', Lint, 100, 2, matCaixa, corCaixa, '');
    else P_('Tampo', Lint, P, 1, matCaixa, corCaixa, '1L');
    P_('Divisória', Acx - 2 * ESP, Pint, nDiv, matCaixa, corCaixa, '1L');
    const vao = (Lint - nDiv * ESP) / (nDiv + 1);
    P_('Prateleira', vao, Pint - 20, nPrat, matCaixa, corCaixa, '1L');
    if (a.fundo) P_('Fundo 6 mm', L - 4, Acx - 4, 1, M.fundo, '', '');
    if (a.rodape) P_('Rodapé', L, rod, 1, matFrente, corFrente, '1L');
    // gavetas: no guarda-roupa ficam por dentro (frente branca, 180 mm); nos outros, com portas, formam uma coluna ao lado
    const gr = a.tipo === 'guardaroupa';
    const colGav = nGav ? (gr ? vao : nPortas ? (nDiv ? vao + ESP : Math.min(500, Math.round(L / 3))) : L) : 0;
    const hGav = nGav ? (gr ? 180 : Math.floor((Acx - 3 * (nGav + 1)) / nGav)) : 0;
    if (nGav) {
      P_(gr && nPortas ? 'Frente de gaveta interna' : 'Frente de gaveta', colGav - 3, hGav, nGav, gr && nPortas ? M.branco : matFrente, gr && nPortas ? BRANCO : corFrente, '2L2C');
      const larCx = (gr || nPortas ? Math.min(colGav, vao) : Lint) - 26, profCx = Math.min(500, Pint - 30), altCx = Math.max(80, hGav - 50);
      P_('Lateral da caixa de gaveta', profCx, altCx, 2 * nGav, M.branco, BRANCO, '1L');
      P_('Frente/fundo da caixa de gaveta', larCx - 2 * ESP, altCx, 2 * nGav, M.branco, BRANCO, '1L');
      P_('Fundo de gaveta 6 mm', profCx, larCx, nGav, M.fundo, '', '');
      addF(mv, M.corredica, 'Corrediça telescópica (par)', nGav * n);
    }
    // portas: cobrem a largura que sobra das gavetas (ou tudo, no guarda-roupa)
    if (nPortas) {
      const larPortas = gr || !nGav ? L : L - colGav;
      const hPorta = Acx - 6;
      if (a.tipoPorta === 'correr') {
        P_('Porta de correr', hPorta - 40, larPortas / nPortas + 25, nPortas, matFrente, corFrente, '2L2C');
        addF(mv, M.correr, 'Kit porta de correr (trilho + roldanas)', n);
      } else if (a.tipoPorta === 'basculante') {
        P_('Porta basculante', (larPortas - 3 * (nPortas + 1)) / nPortas, hPorta, nPortas, matFrente, corFrente, '2L2C');
        addF(mv, M.dobradica, 'Dobradiça com amortecimento', 2 * nPortas * n);
        addF(mv, M.pistao, 'Pistão a gás (porta basculante)', (larPortas / nPortas > 600 ? 2 : 1) * nPortas * n);
      } else {
        P_('Porta de giro', hPorta, (larPortas - 3 * (nPortas + 1)) / nPortas, nPortas, matFrente, corFrente, '2L2C');
        addF(mv, M.dobradica, 'Dobradiça com amortecimento', dobradicasPorPorta(hPorta) * nPortas * n);
      }
    }
    const larGav = colGav;
    // puxadores
    const frentes = nPortas + nGav;
    if (frentes && a.puxador === 'comum') addF(mv, M.puxador, 'Puxador', frentes * n);
    if (frentes && a.puxador === 'perfil') addF(mv, M.perfil, 'Perfil puxador de alumínio (m)', Math.ceil(((nPortas ? L : 0) + nGav * larGav) / 100) / 10 * n);
  }
  if (modulos) {
    const kits = Math.max(1, Math.ceil(modulos / 4));
    ferr.push({ movel: 'Geral', matId: M.kit?.id || '', nome: M.kit?.nome || 'Parafusos, cola, cavilhas', qtd: String(kits), preco: M.kit ? M.kit.preco : 0, gen: true });
  }
  return { pecas, ferr, avisos: [...new Set(avisos)] };
}

/** Texto curto de um armário, para a proposta. */
function resumoArmario(a) {
  const n = Math.max(1, Math.round(parseNum(a.qtd) || 1));
  const partes = [
    `${num(parseNum(a.L) / 1000, 2)} × ${num(parseNum(a.A) / 1000, 2)} × ${num(parseNum(a.P) / 1000, 2)} m`,
    parseNum(a.portas) ? `${a.portas} porta(s) ${TIPO_PORTA[a.tipoPorta]?.toLowerCase() || ''}` : '',
    parseNum(a.gavetas) ? `${a.gavetas} gaveta(s)` : '',
    parseNum(a.prat) ? `${a.prat} prateleira(s)` : '',
  ].filter(Boolean);
  return `${n > 1 ? n + '× ' : ''}${partes.join(', ')}`;
}

/** Calcula: armários → peças/ferragens → materiais do orçamento → descrição e móveis da proposta. */
function calcularArmarios(d, { silencioso = false } = {}) {
  const r = gerarPecasArmarios(d.armarios || []);
  d.pecas = (d.pecas || []).filter((p) => !p.gen).concat(r.pecas);
  d.ferr = (d.ferr || []).filter((f) => !f.gen).concat(r.ferr);
  d.mats = materiaisDasPecas(d);
  d.armSujo = false;
  // móveis da proposta: um por armário (mantém fotos e textos que você já colocou)
  const antigos = d.moveis || [];
  const auto = (d.armarios || []).map((a) => {
    const ant = antigos.find((m) => m.armId === a.id);
    return { armId: a.id, nome: ant?.nome || a.nome, medidas: resumoArmario(a).split(', ')[0], cor: a.portaBranca ? 'Branco' : (a.corPorta || ''), desc: ant?.desc || resumoArmario(a), foto: ant?.foto || '', valor: '' };
  });
  d.moveis = antigos.filter((m) => !m.armId).concat(auto);
  if (!d.descricao || d.descAuto) {
    d.descricao = 'Móveis planejados sob medida: ' + (d.armarios || []).map((a) => `${a.nome} (${resumoArmario(a)})`).join('; ') + '. Caixa interna em MDF Branco TX; frentes na cor escolhida.';
    d.descAuto = true;
  }
  salvarRascunho(); renderEditor();
  const p = calcPecas(d);
  if (!silencioso) toast(`${num(p.tot.pecas)} peças · ${p.tot.chapas} chapas · material ${brl(p.tot.total)}`);
  if (r.avisos.length) setTimeout(() => toast(r.avisos[0]), 2700);
  return r;
}

/* ---------- tela ---------- */
function armariosCardHTML(o) {
  const arms = o.armarios || [];
  const optTipo = (sel) => Object.entries(TIPOS_ARM).map(([k, t]) => `<option value="${k}" ${k === sel ? 'selected' : ''}>${t.nome}</option>`).join('');
  const opt = (obj, sel) => Object.entries(obj).map(([k, v]) => `<option value="${k}" ${k === sel ? 'selected' : ''}>${v}</option>`).join('');
  const tot = calcPecas(o).tot;
  return `<div class="card" id="arm-card">
    <h3>Armários</h3>
    <div class="dica" style="margin:-4px 0 10px">Cadastre cada armário. Ao tocar em <b>Calcular</b>, o app monta a lista de peças (caixa branca, frentes na cor escolhida, fundo 6 mm, rodapé), as ferragens (dobradiças, pistões, corrediças, puxadores) e o total de material.</div>
    ${arms.map((a, i) => `<div class="arm">
      <div class="item-topo"><label class="campo" style="margin:0;flex:1"><span>Armário ${i + 1}</span><input class="inp" data-arm="${i}" data-k="nome" value="${esc(a.nome)}"></label>
        <button class="btn-x" style="margin-top:22px" data-act="arm-del" data-i="${i}" aria-label="Remover armário">×</button></div>
      <div class="grade g2" style="margin-top:8px">
        <label class="campo"><span>Tipo</span><select class="inp" data-arm="${i}" data-k="tipo">${optTipo(a.tipo)}</select></label>
        <label class="campo"><span>Quantidade igual</span>${campoNum(`data-arm="${i}" data-k="qtd"`, a.qtd, { suf: 'un', ph: '1' })}</label>
      </div>
      <div class="arm-dims">
        <label class="campo"><span>Comprimento</span>${campoNum(`data-arm="${i}" data-k="L"`, a.L, { suf: 'mm' })}</label>
        <label class="campo"><span>Altura</span>${campoNum(`data-arm="${i}" data-k="A"`, a.A, { suf: 'mm' })}</label>
        <label class="campo"><span>Profund.</span>${campoNum(`data-arm="${i}" data-k="P"`, a.P, { suf: 'mm' })}</label>
      </div>
      <div class="grade g2" style="margin-top:10px">
        <label class="campo"><span>Portas</span>${campoNum(`data-arm="${i}" data-k="portas"`, a.portas, { ph: '0' })}</label>
        <label class="campo"><span>Tipo de porta</span><select class="inp" data-arm="${i}" data-k="tipoPorta">${opt(TIPO_PORTA, a.tipoPorta)}</select></label>
        <label class="campo"><span>Gavetas</span>${campoNum(`data-arm="${i}" data-k="gavetas"`, a.gavetas, { ph: '0' })}</label>
        <label class="campo"><span>Prateleiras</span>${campoNum(`data-arm="${i}" data-k="prat"`, a.prat, { ph: '0' })}</label>
        <label class="campo"><span>Divisórias</span>${campoNum(`data-arm="${i}" data-k="div"`, a.div, { ph: '0' })}</label>
        <label class="campo"><span>Puxador</span><select class="inp" data-arm="${i}" data-k="puxador">${opt(PUXADOR, a.puxador)}</select></label>
      </div>
      <div class="arm-cor">
        <div class="seg mini"><button data-act="arm-porta" data-i="${i}" data-v="cor" class="${a.portaBranca ? '' : 'ativo'}">Porta colorida</button><button data-act="arm-porta" data-i="${i}" data-v="branca" class="${a.portaBranca ? 'ativo' : ''}">Porta branca</button></div>
        ${a.portaBranca ? '' : `<input class="inp" data-arm="${i}" data-k="corPorta" value="${esc(a.corPorta)}" placeholder="Cor da porta (ex.: Freijó, Cinza Sagrado)" list="dl-cores-arm">`}
        <label class="check"><input type="checkbox" data-arm="${i}" data-k="caixaCor" ${a.caixaCor ? 'checked' : ''}> Caixa interna colorida (padrão: branca)</label>
        ${a.caixaCor ? `<input class="inp" data-arm="${i}" data-k="corCaixa" value="${esc(a.corCaixa)}" placeholder="Cor da caixa (vazio = mesma da porta)">` : ''}
        <div class="arm-checks">
          <label class="check"><input type="checkbox" data-arm="${i}" data-k="fundo" ${a.fundo ? 'checked' : ''}> Fundo 6 mm</label>
          <label class="check"><input type="checkbox" data-arm="${i}" data-k="rodape" ${a.rodape ? 'checked' : ''}> Rodapé</label>
        </div>
      </div>
    </div>`).join('')}
    <datalist id="dl-cores-arm">${[...new Set(arms.map((a) => a.corPorta).filter(Boolean))].map((c) => `<option value="${esc(c)}">`).join('')}</datalist>
    <div class="arm-add">
      <select class="inp" data-act-change="arm-add"><option value="">＋ Adicionar armário…</option>${optTipo('')}</select>
    </div>
    ${arms.length ? `<button class="btn primario bloco" data-act="arm-calcular" style="margin-top:10px">${IC.ok} Calcular peças e material</button>
      <div class="dica" id="arm-estado" style="margin-top:6px;text-align:center">${o.armSujo ? '<b style="color:var(--cobre-escuro)">Você alterou os armários — toque em Calcular para atualizar.</b>' : (tot.pecas ? `${num(tot.pecas)} peças · ${tot.chapas} chapas · material ${brl(tot.total)}` : '')}</div>` : ''}
  </div>`;
}

/* ---------- eventos ---------- */
function marcarArmSujo() { S.draft.armSujo = true; salvarRascunho(); const e = $('#arm-estado'); if (e) e.innerHTML = '<b style="color:var(--cobre-escuro)">Você alterou os armários — toque em Calcular para atualizar.</b>'; }
document.addEventListener('input', (e) => {
  const t = e.target, ds = t.dataset;
  if (ds.arm == null || !ds.k || t.type === 'checkbox' || t.tagName === 'SELECT') return;
  S.draft.armarios[+ds.arm][ds.k] = t.value; marcarArmSujo();
});
document.addEventListener('change', (e) => {
  const t = e.target, ds = t.dataset, d = S.draft;
  if (ds.actChange === 'arm-add' && t.value) {
    d.armarios = d.armarios || [];
    const ult = d.armarios[d.armarios.length - 1];
    const tipos = d.armarios.filter((a) => a.tipo === t.value).length;
    const novo = novoArmario(t.value, { corPorta: ult?.corPorta, puxador: ult?.puxador });
    if (tipos) novo.nome = `${novo.nome} ${tipos + 1}`;
    d.armarios.push(novo); d.armSujo = true; salvarRascunho(); renderEditor();
    setTimeout(() => $(`[data-arm="${d.armarios.length - 1}"][data-k="L"]`)?.scrollIntoView({ block: 'center' }), 30);
    return;
  }
  if (ds.arm == null || !ds.k) return;
  const a = d.armarios[+ds.arm];
  if (t.type === 'checkbox') { a[ds.k] = t.checked; marcarArmSujo(); if (ds.k === 'caixaCor') renderEditor(); return; }
  if (t.tagName === 'SELECT') {
    a[ds.k] = t.value;
    if (ds.k === 'tipo') { // aplica os padrões do novo tipo sem perder cor/puxador
      const n = novoArmario(t.value, { corPorta: a.corPorta, puxador: a.puxador });
      Object.assign(a, { ...n, id: a.id, nome: Object.values(TIPOS_ARM).some((x) => a.nome.startsWith(x.nome)) ? n.nome : a.nome, portaBranca: a.portaBranca, caixaCor: a.caixaCor, corCaixa: a.corCaixa });
      renderEditor();
    }
    marcarArmSujo();
  }
});
document.addEventListener('click', async (e) => {
  const el = e.target.closest('[data-act^="arm-"]'); if (!el) return;
  const d = S.draft, i = +el.dataset.i;
  switch (el.dataset.act) {
    case 'arm-del': if (await confirmar(`Remover <b>${esc(d.armarios[i].nome)}</b>?`, { ok: 'Remover' })) { d.armarios.splice(i, 1); d.armSujo = true; salvarRascunho(); renderEditor(); } break;
    case 'arm-porta': d.armarios[i].portaBranca = el.dataset.v === 'branca'; d.armSujo = true; salvarRascunho(); renderEditor(); break;
    case 'arm-calcular': calcularArmarios(d); setTimeout(() => $('#destaque')?.scrollIntoView({ block: 'center' }), 50); break;
  }
});
