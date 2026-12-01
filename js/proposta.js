/* Melis Gestão — proposta comercial (modelo Melis: logo, DejaVu Sans/Serif, valor por móvel com foto,
   valor final fechado e condições de pagamento personalizadas). */
'use strict';

const PARCELAS_PADRAO = [{ nome: 'Entrada', pct: '60' }, { nome: 'Entrega dos móveis', pct: '20' }, { nome: 'Finalização', pct: '20' }];

/* =================== modelo de dados da proposta =================== */
function medidasItemRapido(l, it) {
  if (it.unidade === 'm') {
    const c = parseNum(it.medida), a = parseNum(it.altura) || parseNum(it.altBase), p = parseNum(it.prof) || parseNum(it.profBase);
    return [c ? `${num(c / 1000, 2)} m` : '', a ? `alt. ${num(a / 1000, 2)} m` : '', p ? `prof. ${num(p / 1000, 2)} m` : ''].filter(Boolean).join(' × ');
  }
  if (it.unidade === 'm2') { const a = parseNum(it.medida), b = parseNum(it.medida2); return a && b ? `${num(a / 1000, 2)} × ${num(b / 1000, 2)} m` : ''; }
  return '';
}

/** Distribui `total` entre os itens na proporção dos pesos, com arredondamento; a sobra vai para o maior item. */
function distribuir(itens, total, passo) {
  const soma = itens.reduce((s, i) => s + Math.max(0, i.peso), 0);
  itens.forEach((i) => { i.valor = Math.round((soma > 0 ? total * Math.max(0, i.peso) / soma : total / itens.length) / passo) * passo; });
  const resto = Math.round((total - itens.reduce((s, i) => s + i.valor, 0)) * 100) / 100;
  if (itens.length && resto) itens.reduce((a, b) => (b.valor > a.valor ? b : a)).valor += resto;
}

function proposta(o) {
  const r = calc(o); const cfg = o.cfg || S.config;
  const d = pct(cfg.desconto), parc = r.parcelas;
  const vf = parseNum(o.valorFinal);
  const pers = o.pagModo === 'personalizado';
  let itens;
  if (o.modo === 'rapido') {
    itens = r.linhas.map((l, i) => {
      const it = o.itens[i] || {};
      return { titulo: l.nome || 'Móvel', medidas: medidasItemRapido(l, it), cor: it.cor || '', desc: it.descProposta || l.desc || '', foto: it.foto || '', qtd: l.qtd, peso: l.total };
    });
    if (r.frete) itens.push({ titulo: 'Frete / deslocamento', medidas: '', cor: '', desc: 'Transporte até o local de instalação.', foto: '', peso: r.frete });
  } else {
    const mv = (o.moveis || []).filter((m) => m.nome || m.desc || m.foto);
    itens = mv.length
      ? mv.map((m) => ({ titulo: m.nome || 'Móvel', medidas: m.medidas || '', cor: m.cor || '', desc: m.desc || '', foto: m.foto || '', peso: parseNum(m.valor) }))
      : [{ titulo: 'Projeto sob medida', medidas: '', cor: '', desc: o.descricao || 'Móveis planejados sob medida: material, fabricação e instalação.', foto: '', peso: 1 }];
  }
  const cartao = vf && !pers ? vf : r.cartao;
  const vista = cartao * (1 - d);
  const total = pers ? (vf || r.vista) : cartao;
  distribuir(itens, total, vf ? 10 : 0.01);
  const lista = (o.pagParcelas && o.pagParcelas.length ? o.pagParcelas : PARCELAS_PADRAO);
  const pagamento = pers ? lista.map((p) => ({ nome: p.nome || 'Parcela', pct: parseNum(p.pct), valor: Math.round(total * parseNum(p.pct)) / 100 })) : null;
  const somaPct = pers ? pagamento.reduce((s, p) => s + p.pct, 0) : 100;
  return { r, itens, total, cartao, vista, parcela: cartao / parc, parcelas: parc, descontoPct: parseNum(cfg.desconto), pers, fechado: !!vf, pagamento, somaPct,
    valorRef: pers ? total : vista };
}
const tituloPadrao = () => 'Móveis Planejados Sob Medida';

/* =================== tela (editor) =================== */
function fotoCampoHTML(chave, foto) {
  return `<div class="foto-campo">
    ${foto ? `<img src="${foto}" alt=""><button class="ia-x" data-act="pf-del" data-k="${chave}" aria-label="Remover foto">×</button>` : '<div class="foto-vazia">Sem foto</div>'}
    <label class="btn contorno peq"><input type="file" accept="image/*" data-foto="${chave}" hidden>${foto ? 'Trocar foto' : '＋ Foto'}</label>
  </div>`;
}
function itemPropostaHTML(it, i) {
  return `<details class="recolhe mini"><summary>Foto, cor e descrição na proposta</summary>
    ${fotoCampoHTML('it:' + i, it.foto)}
    <label class="campo" style="margin-top:8px"><span>Cor / acabamento</span><input class="inp" data-i="${i}" data-k="cor" value="${esc(it.cor || '')}" placeholder="Ex.: Branco TX, Freijó"></label>
    <label class="campo"><span>Descrição para o cliente</span><textarea class="inp" data-i="${i}" data-k="descProposta" style="min-height:60px" placeholder="${esc(it.desc || 'Ex.: 3 portas de giro com puxador cava, dobradiças com amortecimento')}">${esc(it.descProposta || '')}</textarea></label>
  </details>`;
}
function moveisPropostaHTML(o) {
  const mv = o.moveis || [];
  return `<div class="card">
    <h3>Móveis da proposta</h3>
    <div class="dica" style="margin:-4px 0 10px">Cada móvel vira uma linha do PDF, com foto e valor. Deixe o valor em branco para o app dividir o total igualmente, ou coloque um valor estimado: o app ajusta tudo até fechar o total.</div>
    ${mv.map((m, i) => `<div class="item">
      <div class="item-topo"><label class="campo" style="margin:0;flex:1"><span>Móvel ${i + 1}</span><input class="inp" data-mv="${i}" data-k="nome" value="${esc(m.nome)}" placeholder="Ex.: Armário alto complemento"></label>
        <button class="btn-x" style="margin-top:22px" data-act="mv-del" data-i="${i}" aria-label="Remover">×</button></div>
      ${fotoCampoHTML('mv:' + i, m.foto)}
      <div class="grade g2" style="margin-top:8px">
        <label class="campo"><span>Medidas</span><input class="inp" data-mv="${i}" data-k="medidas" value="${esc(m.medidas)}" placeholder="1,99 × 3,53 × 0,45 m"></label>
        <label class="campo"><span>Cor</span><input class="inp" data-mv="${i}" data-k="cor" value="${esc(m.cor)}" placeholder="Amadeirado"></label>
      </div>
      <label class="campo" style="margin-top:10px"><span>Descrição</span><textarea class="inp" data-mv="${i}" data-k="desc" style="min-height:60px">${esc(m.desc)}</textarea></label>
      <label class="campo"><span>Valor estimado (opcional)</span>${campoRS(`data-mv="${i}" data-k="valor"`, m.valor)}</label>
      <div class="item-total"><span>Na proposta</span><b id="mv-val-${i}"></b></div>
    </div>`).join('')}
    <button class="btn contorno bloco" data-act="mv-add">${IC.novo} Adicionar móvel à proposta</button>
  </div>`;
}
function propostaCardHTML(o) {
  const pers = o.pagModo === 'personalizado';
  const pp = o.pagParcelas && o.pagParcelas.length ? o.pagParcelas : PARCELAS_PADRAO;
  return `<div class="card">
    <h3>Proposta (PDF)</h3>
    <label class="campo"><span>Título da proposta</span><input class="inp" data-f="titulo" value="${esc(o.titulo || '')}" placeholder="${esc(tituloPadrao(o))}"></label>
    <div class="grade g2">
      <label class="campo"><span>Local de instalação</span><input class="inp" data-f="local" value="${esc(o.local || '')}" placeholder="Ex.: Ribeirão Preto / SP"></label>
      <label class="campo"><span>Acabamento previsto</span><input class="inp" data-f="acabamento" value="${esc(o.acabamento || '')}" placeholder="MDF 15 mm Branco TX"></label>
    </div>
    <div class="sub-tit">Valor e pagamento</div>
    <label class="campo"><span>Valor final fechado (opcional)</span>${campoRS('data-f="valorFinal"', o.valorFinal || '', 'Calculado pelo app')}</label>
    <div class="dica" style="margin:-4px 0 10px">Se preencher, este é o valor da proposta e o app divide entre os móveis. Em "Cartão / à vista" ele é o total no cartão.</div>
    <div class="seg">
      <button data-act="pag-modo" data-v="padrao" class="${pers ? '' : 'ativo'}">Cartão / à vista</button>
      <button data-act="pag-modo" data-v="personalizado" class="${pers ? 'ativo' : ''}">Parcelas (entrada…)</button>
    </div>
    ${pers ? `<div class="parcelas-pag">
      ${pp.map((p, i) => `<div class="pp-linha">
        <input class="inp" data-pp="${i}" data-k="nome" value="${esc(p.nome)}" placeholder="Ex.: Entrada">
        ${campoNum(`data-pp="${i}" data-k="pct"`, p.pct, { suf: '%' })}
        <button class="btn-x" data-act="pp-del" data-i="${i}" aria-label="Remover">×</button>
        <div class="pp-val" id="pp-val-${i}"></div>
      </div>`).join('')}
      <div class="dica" id="pp-soma"></div>
      <button class="btn contorno bloco" data-act="pp-add">${IC.novo} Adicionar parcela</button>
    </div>` : ''}
    <div class="grade g2" style="margin-top:12px">
      <label class="campo"><span>Prazo de entrega</span><input class="inp" data-f="prazo" value="${esc(o.prazo)}" placeholder="Ex.: 40 dias úteis"></label>
      <label class="campo"><span>Validade (dias)</span>${campoNum('data-f="validade"', o.validade, { ph: String(S.config.validade || 15) })}</label>
    </div>
    <label class="campo" style="margin-top:10px"><span>Observações (não inclui…)</span><textarea class="inp" data-f="obs" placeholder="Ex.: Não inclui pedras, pontos elétricos e pintura.">${esc(o.obs)}</textarea></label>
  </div>`;
}
/** Atualiza valores da proposta sem redesenhar o editor (chamado por atualizarTotais). */
function atualizarProposta(o) {
  const p = proposta(o);
  (p.pagamento || []).forEach((pp, i) => { const el = $('#pp-val-' + i); if (el) el.textContent = brl(pp.valor); });
  const s = $('#pp-soma');
  if (s) { s.innerHTML = Math.abs(p.somaPct - 100) < 0.01 ? `Soma: 100% = ${brl(p.total)}` : `<b style="color:var(--vermelho)">As parcelas somam ${num(p.somaPct)}% — ajuste para 100%.</b>`; }
  if (o.modo === 'detalhado') {
    const reais = (o.moveis || []).map((m, i) => [m, i]).filter(([m]) => m.nome || m.desc || m.foto);
    reais.forEach(([, i], k) => { const el = $('#mv-val-' + i); if (el) el.textContent = brl(p.itens[k]?.valor); });
  }
  return p;
}
function destaqueHTML(o, r) {
  const p = proposta(o);
  if (!p.pers && !p.fechado) return null;
  if (p.pers) {
    return `<div class="lbl">Valor final${p.fechado ? ' (fechado)' : ' · à vista calculado'}</div>
      <div class="parcela">${brl(p.total)}</div>
      <div class="vista">${p.pagamento.map((x) => `<div class="lin"><div class="tot">${num(x.pct)}% · ${esc(x.nome)}</div><div class="v" style="font-size:18px">${brl(x.valor)}</div></div>`).join('')}</div>
      <div class="tot" style="margin-top:8px">Pela tabela: cartão ${brl(r.cartao)} · à vista ${brl(r.vista)}</div>`;
  }
  return `<div class="lbl">Valor fechado · ${p.parcelas}x sem juros</div>
    <div class="parcela">${p.parcelas}x ${brl(p.parcela)}</div>
    <div class="tot">Total no cartão: ${brl(p.cartao)} · pela tabela ${brl(r.cartao)}</div>
    <div class="vista"><div class="lbl">À vista · PIX ou dinheiro</div><div class="lin"><div class="v">${brl(p.vista)}</div><div class="tot">${num(p.descontoPct)}% de desconto</div></div></div>`;
}

/* fotos (reduzidas para o PDF) */
function reduzirParaFoto(src, max = 900) {
  return new Promise((res, rej) => {
    const img = new Image();
    img.onload = () => {
      const e = Math.min(1, max / Math.max(img.width, img.height)); const c = document.createElement('canvas');
      c.width = Math.round(img.width * e); c.height = Math.round(img.height * e);
      const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(img, 0, 0, c.width, c.height);
      res(c.toDataURL('image/jpeg', 0.82));
    };
    img.onerror = rej; img.src = src;
  });
}

document.addEventListener('change', async (e) => {
  const t = e.target;
  if (!t.dataset.foto || !t.files?.[0]) return;
  const url = URL.createObjectURL(t.files[0]);
  try {
    const foto = await reduzirParaFoto(url);
    const [tipo, i] = t.dataset.foto.split(':');
    (tipo === 'it' ? S.draft.itens : S.draft.moveis)[+i].foto = foto;
    salvarRascunho(); renderEditor(); toast('Foto adicionada');
  } catch (err) { toast('Não consegui abrir essa foto'); } finally { URL.revokeObjectURL(url); }
});
document.addEventListener('input', (e) => {
  const t = e.target, ds = t.dataset, d = S.draft;
  if (ds.mv != null && ds.k) { d.moveis[+ds.mv][ds.k] = t.value; salvarRascunho(); atualizarTotais(); }
  else if (ds.pp != null && ds.k) {
    if (!d.pagParcelas || !d.pagParcelas.length) d.pagParcelas = JSON.parse(JSON.stringify(PARCELAS_PADRAO));
    d.pagParcelas[+ds.pp][ds.k] = t.value; salvarRascunho(); atualizarTotais();
  }
});
document.addEventListener('click', async (e) => {
  const el = e.target.closest('[data-act]'); if (!el) return;
  const d = S.draft, i = +el.dataset.i;
  switch (el.dataset.act) {
    case 'pag-modo': d.pagModo = el.dataset.v; if (d.pagModo === 'personalizado' && !(d.pagParcelas || []).length) d.pagParcelas = JSON.parse(JSON.stringify(PARCELAS_PADRAO)); salvarRascunho(); renderEditor(); break;
    case 'pp-add': d.pagParcelas = d.pagParcelas || []; d.pagParcelas.push({ nome: '', pct: '' }); salvarRascunho(); renderEditor(); break;
    case 'pp-del': if (await confirmar(`Remover a parcela <b>${esc(d.pagParcelas[i].nome || i + 1)}</b>?`, { ok: 'Remover' })) { d.pagParcelas.splice(i, 1); salvarRascunho(); renderEditor(); } break;
    case 'mv-add': d.moveis = d.moveis || []; d.moveis.push({ nome: '', medidas: '', cor: '', desc: '', foto: '', valor: '' }); salvarRascunho(); renderEditor(); break;
    case 'mv-del': if (await confirmar(`Remover <b>${esc(d.moveis[i].nome || 'este móvel')}</b> da proposta?`, { ok: 'Remover' })) { d.moveis.splice(i, 1); salvarRascunho(); renderEditor(); } break;
    case 'pf-del': {
      if (!(await confirmar('Remover esta foto?', { ok: 'Remover' }))) break;
      const [tipo, k] = el.dataset.k.split(':'); (tipo === 'it' ? d.itens : d.moveis)[+k].foto = ''; salvarRascunho(); renderEditor(); break;
    }
  }
});

/* =================== texto para WhatsApp =================== */
function textoWhats(o) {
  const p = proposta(o); const L = [];
  L.push('*Melis Móveis Planejados*');
  L.push(`${o.titulo || tituloPadrao(o)}${o.cliente ? ' – ' + o.cliente : ''}${o.numero ? ` (nº ${numOrc(o.numero)})` : ''}`);
  L.push('');
  p.itens.forEach((it) => L.push(`• ${it.titulo}${it.medidas ? ` (${it.medidas})` : ''}${it.cor ? ` – ${it.cor}` : ''}: ${brl(it.valor)}`));
  L.push('');
  if (p.pers) {
    L.push(`💰 *Valor final:* ${brl(p.total)}`);
    p.pagamento.forEach((x) => L.push(`• ${num(x.pct)}% ${x.nome.toLowerCase()}: ${brl(x.valor)}`));
  } else {
    L.push(`💳 *Cartão:* ${p.parcelas}x de ${brl(p.parcela)} sem juros (total ${brl(p.cartao)})`);
    L.push(`💰 *À vista (PIX/dinheiro):* ${brl(p.vista)} (${num(p.descontoPct)}% de desconto)`);
  }
  L.push('');
  if (o.prazo) L.push(`Prazo de entrega: ${o.prazo}`);
  L.push(`Validade da proposta: ${parseNum(o.validade) || S.config.validade || 15} dias`);
  if (o.obs) L.push(`Obs.: ${o.obs}`);
  L.push(''); L.push(`✨ ${CONTATO.frase}`); L.push(`Instagram: ${CONTATO.insta}`);
  return L.join('\n');
}

/* =================== PDF (modelo Melis) =================== */
const PDF_RECURSOS = {};
async function base64Arquivo(url) {
  const buf = new Uint8Array(await (await fetch(url)).arrayBuffer());
  let s = ''; for (let i = 0; i < buf.length; i += 0x8000) s += String.fromCharCode.apply(null, buf.subarray(i, i + 0x8000));
  return btoa(s);
}
async function recursosPDF() {
  if (!PDF_RECURSOS.ok) {
    const [sans, sansB, serif, logo] = await Promise.all(['fonts/pdf/DejaVuSans.ttf', 'fonts/pdf/DejaVuSans-Bold.ttf', 'fonts/pdf/DejaVuSerif.ttf', 'icons/logo-melis.png'].map(base64Arquivo));
    Object.assign(PDF_RECURSOS, { sans, sansB, serif, logo: 'data:image/png;base64,' + logo, ok: true });
  }
  return PDF_RECURSOS;
}

async function gerarPDF(o) {
  let R;
  try { await carregarJsPDF(); R = await recursosPDF(); } catch (e) { toast('Não foi possível carregar o gerador de PDF'); return; }
  const { jsPDF } = window.jspdf;
  const p = proposta(o);
  const doc = new jsPDF({ unit: 'pt', format: 'a4' });
  doc.addFileToVFS('DejaVuSans.ttf', R.sans); doc.addFont('DejaVuSans.ttf', 'Sans', 'normal');
  doc.addFileToVFS('DejaVuSans-Bold.ttf', R.sansB); doc.addFont('DejaVuSans-Bold.ttf', 'Sans', 'bold');
  doc.addFileToVFS('DejaVuSerif.ttf', R.serif); doc.addFont('DejaVuSerif.ttf', 'Serif', 'normal');

  const W = 595.28, H = 841.89, ML = 51, MR = W - 48, LARG = MR - ML, BASE = H - 42;
  const PRETO = [26, 26, 26], TEXTO = [43, 43, 43], CINZA = [122, 122, 122], CINZA2 = [138, 138, 138], LINHA = [217, 217, 217], COBRE = [168, 101, 63], FUNDO = [236, 236, 236];
  const f = (estilo, tam, cor) => { doc.setFont(estilo === 'serif' ? 'Serif' : 'Sans', estilo === 'bold' ? 'bold' : 'normal'); doc.setFontSize(tam); doc.setTextColor(...cor); };
  const linha = (y, x1 = ML, x2 = MR, cor = LINHA, w = 0.6) => { doc.setDrawColor(...cor); doc.setLineWidth(w); doc.line(x1, y, x2, y); };
  const larg = (t, cs = 0) => doc.getTextWidth(t) + cs * Math.max(0, t.length - 1);
  const esp = (t, x, y, cs, dir = false) => doc.text(t, dir ? x - larg(t, cs) : x, y, { charSpace: cs });
  const quebra = (t, w) => doc.splitTextToSize(String(t || ''), w);
  const dataP = dataBR(o.data || hoje()).replace(/\//g, '.');
  const validade = parseNum(o.validade) || S.config.validade || 15;
  const cli = S.clientes.find((c) => c.id === o.clienteId);
  const titulo = o.titulo || tituloPadrao(o);

  const rodape = () => {
    f('normal', 6.8, CINZA2); doc.text('MELIS MÓVEIS PLANEJADOS • Projetando espaços, realizando sonhos. • Ribeirão Preto / SP', ML, H - 18);
    doc.text(String(doc.getNumberOfPages()).padStart(2, '0'), MR, H - 18, { align: 'right' });
  };
  const novaPagina = () => {
    rodape(); doc.addPage();
    doc.addImage(R.logo, 'PNG', ML + 2, 21, 44, 44 * 315 / 443);
    f('normal', 7.6, CINZA); esp(`PROPOSTA COMERCIAL / ${dataP}${o.cliente ? ' • ' + o.cliente.toUpperCase() : ''}`, MR, 36, 0.5, true);
    linha(60); return 76;
  };
  const garante = (y, h, aoQuebrar) => { if (y + h <= BASE) return y; const ny = novaPagina(); return aoQuebrar ? aoQuebrar(ny) : ny; };

  // ---------- cabeçalho ----------
  doc.addImage(R.logo, 'PNG', ML + 2, 31, 72, 72 * 315 / 443);
  f('normal', 9, CINZA); const dt = ' / ' + dataP; const wdt = larg(dt, 0.6); esp(dt, MR, 54, 0.6, true);
  f('bold', 9, CINZA); esp('PROPOSTA COMERCIAL', MR - wdt, 54, 0.6, true);
  f('normal', 8.5, CINZA); esp('RIBEIRÃO PRETO E REGIÃO • CNPJ 62.017.915/0001-67', MR, 66, 0.5, true);
  linha(87);
  f('bold', 7.6, COBRE); esp('MÓVEIS SOB MEDIDA • PROJETANDO ESPAÇOS, REALIZANDO SONHOS', ML, 103, 1.5);
  f('serif', 27, PRETO); const tl = quebra(titulo, LARG); let y = 136; tl.forEach((l) => { doc.text(l, ML, y); y += 31; }); y -= 31;
  f('normal', 9.6, CINZA); const sub = quebra(p.itens.length > 1 ? 'Proposta detalhada móvel por móvel para fabricação e instalação sob medida.' : 'Projeto sob medida para o seu ambiente — especificações, escopo e condições de investimento.', LARG);
  y += 17; doc.text(sub, ML, y); y += (sub.length - 1) * 12.5 + 12;
  linha(y); y += 17;
  f('bold', 10.2, PRETO); doc.text('Cliente:', ML, y); const wCli = larg('Cliente:') + 5; f('normal', 10.2, PRETO); doc.text(o.cliente || '', ML + wCli, y);
  if (!o.cliente) linha(y + 1, ML + wCli, ML + LARG * 0.45 - 16, PRETO, 0.8);
  const xl = ML + LARG * 0.45; f('bold', 10.2, PRETO); doc.text('Local de instalação:', xl, y); const wLoc = larg('Local de instalação:') + 5;
  const local = o.local || [cli?.endereco, cli?.bairro].filter(Boolean).join(' – ');
  if (local) { f('normal', 10.2, PRETO); doc.text(quebra(local, MR - xl - wLoc)[0], xl + wLoc, y); }
  else linha(y + 1, xl + wLoc, MR - 20, PRETO, 0.8);
  y += 9; linha(y); y += 15;

  // ---------- investimento (topo) ----------
  const rotulo = p.pers ? `INVESTIMENTO TOTAL${p.itens.length > 1 ? ` DOS ${p.itens.length} ITENS` : ''} — VALOR FINAL`
    : `INVESTIMENTO À VISTA DE ${brl(p.vista).toUpperCase()} (OU EM ATÉ ${p.parcelas}X DE ${brl(p.parcela).toUpperCase()})`;
  f('bold', 6.6, CINZA); const rl = quebra(rotulo, LARG * 0.5 - 10); rl.forEach((l, k) => esp(l, ML, y + k * 9.5, 1.1));
  f('normal', 8.8, CINZA); const ac = quebra('Acabamento previsto: ' + (o.acabamento || 'MDF conforme projeto / padrão a confirmar na aprovação do projeto'), LARG * 0.5 - 10);
  doc.text(ac, ML, y + rl.length * 9.5 + 8, { lineHeightFactor: 1.3 });
  f('serif', 27, PRETO); doc.text(brl(p.pers ? p.total : p.vista), MR, y + 22, { align: 'right' });
  f('normal', 7.8, CINZA);
  const subInv = p.pers ? p.pagamento.map((x) => `${num(x.pct)}% ${x.nome.toLowerCase()} (${brl(x.valor)})`).join(' + ')
    : `À vista com desconto • Parcelado: ${p.parcelas}x de ${brl(p.parcela)} (${brl(p.cartao)})`;
  const sl = quebra(subInv, LARG * 0.5); doc.text(sl, MR, y + 35, { align: 'right' });
  y = Math.max(y + rl.length * 9.5 + 8 + ac.length * 11.4, y + 35 + (sl.length - 1) * 10) + 8;
  linha(y); y += 20;

  // ---------- itens ----------
  f('bold', 7.4, CINZA); esp(p.itens.length > 1 ? 'O QUE CONTEMPLA NO PROJETO — DETALHAMENTO INDIVIDUAL POR MÓVEL' : 'O QUE CONTEMPLA NO PROJETO', ML, y, 1.6);
  y += 18;
  const C = { item: ML, foto: ML + 30, desc: ML + 138, val: MR - 92 };
  const cabTabela = (yy) => {
    f('bold', 6.4, CINZA); esp('ITEM', C.item + 6, yy, 1.1); esp('MÓVEL (PROJETO)', C.foto + 6, yy, 1.1); esp('DESCRIÇÃO E MEDIDAS DO PROJETO', C.desc + 6, yy, 1.1);
    esp(p.pers || p.fechado ? 'VALOR DO MÓVEL' : 'VALOR', MR - 6, yy, 1.1, true);
    linha(yy + 6, ML, MR, CINZA2, 0.8); return yy + 6;
  };
  y = cabTabela(y);
  const linhasItens = p.itens.map((it, k) => ({ ...it, n: k + 1 }));
  linhasItens.push({ n: linhasItens.length + 1, titulo: 'Ferragens, Fabricação, Entrega e Montagem Completa', desc: 'Dobradiças com amortecimento, corrediças telescópicas, fitas de borda, transporte e instalação completa no local.', incluso: true, rotuloFoto: 'Ferragens, Transporte e Instalação' });
  const wDesc = C.val - C.desc - 12;
  for (const it of linhasItens) {
    f('bold', 9.4, PRETO); const t1 = quebra(it.incluso ? it.titulo : `Móvel ${String(it.n).padStart(2, '0')} — ${it.titulo}`, wDesc);
    f('bold', 8.2, COBRE); const t2 = it.medidas ? quebra(it.medidas, wDesc) : [];
    f('normal', 8.6, TEXTO); const t3 = it.desc ? quebra(it.desc, wDesc) : [];
    const hDesc = t1.length * 12 + t2.length * 11 + (t3.length ? 3 + t3.length * 11.2 : 0);
    let fw = 0, fh = 0;
    if (it.foto) { try { const pr = doc.getImageProperties(it.foto); const e = Math.min(96 / pr.width, 70 / pr.height); fw = pr.width * e; fh = pr.height * e; } catch (er) { it.foto = ''; } }
    f('normal', 7, CINZA); const cap = it.incluso ? [] : quebra(it.cor || '', 96);
    let hFoto = (fh ? fh + 4 : 0) + cap.length * 8.8;
    if (it.incluso) { f('bold', 7.6, PRETO); hFoto = quebra(it.rotuloFoto, 96).length * 10; }
    const hVal = it.incluso ? 24 : (p.pers || p.fechado ? 24 : 36);
    const h = Math.max(hDesc, hFoto, hVal, 26) + 16;
    y = garante(y, h, (ny) => cabTabela(ny));
    const meio = y + h / 2;
    f('normal', 10.5, PRETO); doc.text(String(it.n).padStart(2, '0'), C.item + 15, meio + 3.5, { align: 'center' });
    // coluna foto
    let fy = meio - hFoto / 2;
    if (it.incluso) { f('bold', 7.6, PRETO); doc.text(quebra(it.rotuloFoto, 96), C.foto + 54, fy + 7, { align: 'center', lineHeightFactor: 1.3 }); }
    else {
      if (fh) { doc.addImage(it.foto, 'JPEG', C.foto + 54 - fw / 2, fy, fw, fh); fy += fh + 4; }
      if (cap.length) { f('normal', 7, CINZA); doc.text(cap, C.foto + 54, fy + 6, { align: 'center', lineHeightFactor: 1.25 }); }
    }
    // descrição
    let dy = meio - hDesc / 2 + 9;
    f('bold', 9.4, PRETO); t1.forEach((l) => { doc.text(l, C.desc + 6, dy); dy += 12; });
    f('bold', 8.2, COBRE); t2.forEach((l) => { doc.text(l, C.desc + 6, dy - 1); dy += 11; });
    if (t3.length) { dy += 3; f('normal', 8.6, TEXTO); t3.forEach((l) => { doc.text(l, C.desc + 6, dy - 1); dy += 11.2; }); }
    // valor
    if (it.incluso) { f('bold', 10.5, PRETO); doc.text('Incluso', MR - 6, meio - 1, { align: 'right' }); f('normal', 7.6, CINZA); doc.text('em todos os móveis', MR - 6, meio + 10, { align: 'right' }); }
    else if (p.pers || p.fechado) {
      f('bold', 10.5, PRETO); doc.text(brl(it.valor), MR - 6, meio - 1, { align: 'right' });
      f('normal', 7.6, CINZA); doc.text(`${num(it.valor / (p.pers ? p.total : p.cartao) * 100, 1)}% do total`, MR - 6, meio + 10, { align: 'right' });
    } else {
      const vv = it.valor * (1 - p.descontoPct / 100);
      f('bold', 10.5, PRETO); doc.text(brl(it.valor), MR - 6, meio - 7, { align: 'right' });
      f('normal', 7.6, CINZA); doc.text(`${p.parcelas}x ${brl(it.valor / p.parcelas)}`, MR - 6, meio + 4, { align: 'right' });
      doc.text(`À vista: ${brl(vv)}`, MR - 6, meio + 14, { align: 'right' });
    }
    y += h; linha(y);
  }
  y += 22;

  // ---------- tabelas genéricas ----------
  const tabela = (tit, cols, linhas, destaqueUltima) => {
    // cols: [{rot, w, dir}] ; linhas: arrays de {t, b, cor, tam}
    const altura = (ln) => Math.max(...ln.map((c, j) => { f(c.b ? 'bold' : 'normal', c.tam || 9, PRETO); return quebra(c.t, cols[j].w - 12).length; })) * 11.6 + 12;
    const hTot = 36 + linhas.reduce((s, ln) => s + altura(ln), 0);
    y = garante(y, Math.min(hTot, 200));
    f('bold', 7.4, CINZA); esp(tit, ML, y, 1.6); y += 16;
    const cab = (yy) => { let x = ML; f('bold', 6.4, CINZA); cols.forEach((c) => { c.dir ? esp(c.rot, x + c.w - 6, yy, 1.1, true) : esp(c.rot, x + 6, yy, 1.1); x += c.w; }); linha(yy + 6, ML, MR, CINZA2, 0.8); return yy + 6; };
    y = cab(y);
    linhas.forEach((ln, k) => {
      const h = altura(ln);
      y = garante(y, h, (ny) => cab(ny));
      if (destaqueUltima && k === linhas.length - 1) { doc.setFillColor(...FUNDO); doc.rect(ML, y, LARG, h, 'F'); }
      let x = ML;
      ln.forEach((c, j) => {
        f(c.b ? 'bold' : 'normal', c.tam || 9, c.cor || PRETO);
        const tl2 = quebra(c.t, cols[j].w - 12); const yy = y + h / 2 - (tl2.length * 11.6) / 2 + 9;
        tl2.forEach((l, q) => doc.text(l, cols[j].dir ? x + cols[j].w - 6 : x + 6, yy + q * 11.6, cols[j].dir ? { align: 'right' } : undefined));
        x += cols[j].w;
      });
      y += h; if (!(destaqueUltima && k === linhas.length - 1)) linha(y);
    });
    y += 20;
  };

  if (p.itens.length > 1) {
    const base = p.pers ? p.total : p.cartao;
    tabela('RESUMO DO INVESTIMENTO POR MÓVEL', [{ rot: 'MÓVEL / COMPOSIÇÃO', w: LARG - 190 }, { rot: 'PARTICIPAÇÃO', w: 80, dir: true }, { rot: 'VALOR DO MÓVEL', w: 110, dir: true }],
      [...p.itens.map((it, k) => [{ t: `${String(k + 1).padStart(2, '0')}. ${it.titulo}${it.cor ? ' — ' + it.cor.toLowerCase() : ''}`, b: true, tam: 8.6 },
        { t: `${num(it.valor / base * 100, 1)}%`, cor: CINZA, tam: 8.6 }, { t: brl(it.valor), b: true, tam: 9.2 }]),
       [{ t: `Valor final${p.pers ? '' : ' no cartão'} (entrega e montagem inclusas)`, b: true, tam: 9.2 }, { t: '100%', b: true, tam: 8.6 }, { t: brl(base), b: true, tam: 10.5 }]], true);
  }
  if (p.pers) {
    tabela('INVESTIMENTO E CONDIÇÕES DE PAGAMENTO', [{ rot: 'MODALIDADE', w: 130 }, { rot: 'CONDIÇÃO COMERCIAL', w: LARG - 240 }, { rot: 'VALOR', w: 110, dir: true }],
      [...p.pagamento.map((x) => [{ t: `${x.nome} (${num(x.pct)}%)`, b: true, tam: 9.6 }, { t: `${num(x.pct)}% do valor total${/^entrada$/i.test(x.nome.trim()) ? '' : ' — ' + x.nome.toLowerCase()}`, tam: 9.2 }, { t: brl(x.valor), b: true, tam: 10 }]),
       [{ t: 'Valor Final', b: true, tam: 9.6 }, { t: `Valor fechado${p.itens.length > 1 ? ` para os ${p.itens.length} itens do projeto` : ''}`, b: true, tam: 9.2 }, { t: brl(p.total), b: true, tam: 10.5 }]], true);
  } else {
    tabela('INVESTIMENTO E CONDIÇÕES DE PAGAMENTO', [{ rot: 'MODALIDADE', w: 150 }, { rot: 'CONDIÇÃO COMERCIAL', w: LARG - 260 }, { rot: 'VALOR DO INVESTIMENTO', w: 110, dir: true }],
      [[{ t: `Parcelado em até ${p.parcelas}x`, b: true, tam: 9.6 }, { t: `${p.parcelas}x de ${brl(p.parcela)} no cartão (total parcelado: ${brl(p.cartao)})`, tam: 9.2 }, { t: brl(p.cartao), b: true, tam: 10 }],
       [{ t: 'Pagamento à Vista (Com Desconto)', b: true, tam: 9.6 }, { t: `PIX ou dinheiro com ${num(p.descontoPct)}% de desconto`, b: true, tam: 9.2 }, { t: brl(p.vista), b: true, tam: 10.5 }]], true);
  }

  // ---------- definições ----------
  f('normal', 8.6, PRETO);
  const d1 = quebra(`Medidas finais, cores e detalhes construtivos serão confirmados no projeto final antes da produção. Prazo de entrega: ${o.prazo || 'a combinar no fechamento'}. Validade desta proposta: ${validade} dias. Alterações de escopo poderão exigir revisão do valor.`, LARG);
  f('normal', 7.8, CINZA); const d2 = o.obs ? quebra(o.obs, LARG) : [];
  const d3 = ['Melis Móveis Planejados — R. Antônio Milena, 1814 - Campos Elísios, Ribeirão Preto - SP | CNPJ: 62.017.915/0001-67.', 'WhatsApp (16) 92000-5771 • Instagram @melisplanejados_ • melisplanejados.com.br'];
  y = garante(y, 22 + d1.length * 11 + d2.length * 10 + 30);
  f('bold', 7.4, CINZA); esp('DEFINIÇÕES PARA A CONTRATAÇÃO', ML, y, 1.6); y += 15;
  f('normal', 8.6, PRETO); d1.forEach((l) => { doc.text(l, ML, y); y += 11; }); y += 3;
  if (d2.length) { f('normal', 7.8, CINZA); d2.forEach((l) => { doc.text(l, ML, y); y += 10; }); y += 3; }
  f('bold', 7.8, CINZA); doc.text('Melis Móveis Planejados', ML, y); const wMel = larg('Melis Móveis Planejados'); f('normal', 7.8, CINZA); doc.text(d3[0].replace('Melis Móveis Planejados', ' '), ML + wMel, y); y += 10; doc.text(d3[1], ML, y);
  rodape();

  const nomeArq = `Proposta Melis${o.numero ? ' ' + numOrc(o.numero) : ''}${o.cliente ? ' - ' + o.cliente : ''}.pdf`.replace(/[\\/:*?"<>|]+/g, '');
  const blob = doc.output('blob');
  const arquivo = new File([blob], nomeArq, { type: 'application/pdf' });
  const podeCompartilhar = !!(navigator.canShare && navigator.canShare({ files: [arquivo] }));
  abrirModal(`<h3>PDF da proposta pronto</h3>
    <p class="msg" style="font-size:14.5px">${esc(nomeArq)}</p>
    <div class="btns">
      ${podeCompartilhar ? `<button class="btn verde" data-p="share">${IC.compart} Enviar (WhatsApp, e-mail…)</button>` : ''}
      <button class="btn primario" data-p="baixar">${IC.baixar} Baixar PDF</button>
      <button class="btn contorno" data-p="fechar">Fechar</button>
    </div>`, (m) => m.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-p]'); if (!b) return;
    if (b.dataset.p === 'share') { try { await navigator.share({ files: [arquivo], title: 'Proposta Melis Móveis Planejados' }); } catch (err) {} }
    else if (b.dataset.p === 'baixar') baixarBlob(blob, nomeArq);
    fecharModal();
  }));
}
