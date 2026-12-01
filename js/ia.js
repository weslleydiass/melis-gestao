/* Melis Gestão — leitura de foto/projeto com IA (Claude).
   Precisa de internet e de uma chave de API da Anthropic, guardada só neste aparelho.
   Usa a biblioteca oficial (js/anthropic-sdk.min.js), carregada só quando for usar. */
'use strict';

const IA = {
  modelo: 'claude-opus-5-5',
  arquivos: [],      // { nome, tipo: 'imagem'|'pdf', media_type, base64, preview }
  notas: '',
  resultado: null,   // última análise (JSON)
  carregando: false,
  erro: '',
};

/* ---------- carregamento da biblioteca e da chave ---------- */
let sdkPromise;
function carregarSDK() {
  if (window.Anthropic) return Promise.resolve();
  sdkPromise = sdkPromise || new Promise((res, rej) => {
    const s = document.createElement('script'); s.src = 'js/anthropic-sdk.min.js'; s.onload = res; s.onerror = rej; document.head.appendChild(s);
  });
  return sdkPromise;
}
async function clienteIA() {
  await carregarSDK();
  // dangerouslyAllowBrowser: o app não tem servidor; a chave é do próprio dono e fica só no aparelho dele.
  return new window.Anthropic({ apiKey: S.iaChave, dangerouslyAllowBrowser: true, maxRetries: 1 });
}

/* ---------- arquivos (fotos e PDF) ---------- */
const MAX_ARQ = 4;
function reduzirImagem(arquivo) {
  return new Promise((res, rej) => {
    const url = URL.createObjectURL(arquivo);
    const img = new Image();
    img.onload = () => {
      const max = 1600, esc = Math.min(1, max / Math.max(img.width, img.height));
      const c = document.createElement('canvas');
      c.width = Math.round(img.width * esc); c.height = Math.round(img.height * esc);
      const ctx = c.getContext('2d'); ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height);
      ctx.drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(url);
      const dataUrl = c.toDataURL('image/jpeg', 0.85);
      res({ nome: arquivo.name, tipo: 'imagem', media_type: 'image/jpeg', base64: dataUrl.split(',')[1], preview: dataUrl });
    };
    img.onerror = () => { URL.revokeObjectURL(url); rej(new Error('img')); };
    img.src = url;
  });
}
function lerPDF(arquivo) {
  return new Promise((res, rej) => {
    if (arquivo.size > 15 * 1024 * 1024) { rej(new Error('grande')); return; }
    const r = new FileReader();
    r.onload = () => res({ nome: arquivo.name, tipo: 'pdf', media_type: 'application/pdf', base64: String(r.result).split(',')[1], preview: '' });
    r.onerror = () => rej(new Error('pdf'));
    r.readAsDataURL(arquivo);
  });
}
async function adicionarArquivosIA(lista) {
  for (const f of Array.from(lista)) {
    if (IA.arquivos.length >= MAX_ARQ) { toast(`No máximo ${MAX_ARQ} arquivos por análise`); break; }
    try {
      if (f.type === 'application/pdf' || /\.pdf$/i.test(f.name)) IA.arquivos.push(await lerPDF(f));
      else if (f.type.startsWith('image/')) IA.arquivos.push(await reduzirImagem(f));
      else toast('Envie foto (JPG/PNG) ou PDF');
    } catch (e) { toast(e.message === 'grande' ? 'PDF muito grande (máx. 15 MB)' : 'Não consegui abrir esse arquivo'); }
  }
  renderIA();
}

/* ---------- pedido para a IA ---------- */
const ESQUEMA_IA = {
  type: 'object',
  additionalProperties: false,
  required: ['tipo_movel', 'descricao', 'medidas', 'itens_identificados', 'materiais', 'dias_trabalho', 'duvidas'],
  properties: {
    tipo_movel: { type: 'string', description: 'Ex.: Guarda-roupa casal, Cozinha em L, Painel de TV' },
    descricao: { type: 'string', description: 'Descrição do móvel para a proposta ao cliente, em português, 2 a 5 frases, sem preços' },
    medidas: {
      type: 'object', additionalProperties: false,
      required: ['largura_mm', 'altura_mm', 'profundidade_mm', 'estimadas'],
      properties: {
        largura_mm: { type: 'number' }, altura_mm: { type: 'number' }, profundidade_mm: { type: 'number' },
        estimadas: { type: 'boolean', description: 'true se alguma medida foi estimada pela imagem e não informada' },
      },
    },
    itens_identificados: {
      type: 'array', description: 'Portas, gavetas, prateleiras, nichos, cabideiros, etc.',
      items: { type: 'object', additionalProperties: false, required: ['item', 'quantidade'], properties: { item: { type: 'string' }, quantidade: { type: 'integer' } } },
    },
    materiais: {
      type: 'array',
      items: {
        type: 'object', additionalProperties: false,
        required: ['material_id', 'nome', 'quantidade', 'unidade', 'motivo'],
        properties: {
          material_id: { type: 'string', description: 'id do material da lista de preços, ou "novo" se não houver na lista' },
          nome: { type: 'string' }, quantidade: { type: 'number' }, unidade: { type: 'string' },
          motivo: { type: 'string', description: 'Conta curta de onde veio a quantidade' },
        },
      },
    },
    dias_trabalho: { type: 'number', description: 'Dias de mão de obra estimados (fabricação + instalação)' },
    duvidas: { type: 'array', items: { type: 'string' }, description: 'O que precisa ser confirmado com o cliente ou o marceneiro' },
  },
};

function promptSistemaIA() {
  const c = S.config;
  const area = (parseNum(c.chapaL) / 1000) * (parseNum(c.chapaA) / 1000);
  const util = area * pct(c.aproveitamento);
  const lista = S.materiais.map((m) => `- id "${m.id}": ${m.nome} (por ${m.unidade})${m.obs ? ' — ' + m.obs : ''}`).join('\n');
  return `Você ajuda a Melis Móveis Planejados, uma marcenaria de Ribeirão Preto/SP, a orçar móveis planejados em MDF.
Você recebe fotos, desenhos ou projetos (PDF) de um móvel e, às vezes, observações do marceneiro. Escreva tudo em português do Brasil.

Seu trabalho:
1. Descrever o móvel: tipo, módulos, portas (de abrir, de correr ou basculantes), gavetas, prateleiras, nichos, cabideiros, cores/acabamentos visíveis.
2. Informar as medidas gerais em milímetros. Use as medidas que o marceneiro informar. Se não houver, estime pela imagem (altura de bancada, portas, pessoas e objetos ajudam) e marque "estimadas": true.
3. Listar os materiais com quantidades, usando de preferência os itens da lista de preços abaixo (pelo id). Não informe preços.
4. Estimar os dias de mão de obra (fabricação + instalação) de um marceneiro.
5. Listar as dúvidas que podem mudar o orçamento (medida que não dá para ver, tipo de porta, cor, se tem fundo, etc.).

Como calcular:
- Chapa padrão ${num(c.chapaL, 0)} × ${num(c.chapaA, 0)} mm = ${num(area)} m²; com ${num(c.aproveitamento)}% de aproveitamento sobram ${num(util)} m² úteis por chapa. Quantidade de chapas = área das peças ÷ ${num(util)}. Pode usar fração (ex.: 0,4 chapa).
- Estrutura interna (laterais, base, tampo, prateleiras, divisórias) em MDF branco; portas, frentes de gaveta e tamponamentos na cor indicada; fundo em MDF 6 mm quando houver.
- Fita de borda: some as bordas aparentes das peças, em metros.
- Dobradiças por porta de abrir: 2 até 900 mm de altura, 3 até 1600 mm, 4 acima disso.
- Puxador: um por porta e um por frente de gaveta (a não ser que a imagem mostre perfil/cava).
- Corrediça telescópica: uma por gaveta.
- Parafusos, cola e cavilhas: um kit por móvel/ambiente.
- Se precisar de algo que não está na lista (ex.: pistão, trilho de correr, espelho), use material_id "novo" e dê um nome claro.
- Seja realista: na dúvida entre duas quantidades, use a maior e explique no "motivo".

Lista de preços atual (use os ids):
${lista}`;
}

async function analisarIA() {
  if (IA.carregando) return;
  if (!S.iaChave) { toast('Cadastre a chave da IA na aba Preços'); return; }
  if (!IA.arquivos.length) { toast('Adicione pelo menos uma foto ou PDF'); return; }
  if (!navigator.onLine) { toast('A leitura com IA precisa de internet'); return; }
  IA.carregando = true; IA.erro = ''; renderIA();
  try {
    const client = await clienteIA();
    const conteudo = IA.arquivos.map((a) => a.tipo === 'pdf'
      ? { type: 'document', source: { type: 'base64', media_type: 'application/pdf', data: a.base64 } }
      : { type: 'image', source: { type: 'base64', media_type: a.media_type, data: a.base64 } });
    let texto = 'Analise o móvel destes arquivos e monte a lista para o orçamento.';
    if (IA.notas.trim()) texto += `\n\nObservações do marceneiro (têm prioridade sobre a imagem):\n${IA.notas.trim()}`;
    if (IA.resultado) texto += `\n\nSua análise anterior foi esta. Refaça aplicando as observações/correções acima:\n${JSON.stringify(IA.resultado)}`;
    conteudo.push({ type: 'text', text: texto });

    const resp = await client.beta.messages.create({
      model: IA.modelo,
      max_tokens: 16000,
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
      output_config: { effort: 'medium', format: { type: 'json_schema', schema: ESQUEMA_IA } },
      system: promptSistemaIA(),
      messages: [{ role: 'user', content: conteudo }],
    });
    if (resp.stop_reason === 'refusal') throw new Error('recusa');
    if (resp.stop_reason === 'max_tokens') throw new Error('corte');
    const bloco = resp.content.find((b) => b.type === 'text');
    if (!bloco) throw new Error('vazio');
    IA.resultado = JSON.parse(bloco.text);
    IA.resultado.materiais.forEach((m) => { m.usar = true; });
    IA.notas = '';
  } catch (e) {
    IA.erro = mensagemErroIA(e);
  } finally {
    IA.carregando = false; renderIA();
  }
}

function mensagemErroIA(e) {
  const A = window.Anthropic;
  if (A) {
    if (e instanceof A.AuthenticationError) return 'Chave da IA inválida. Confira na aba Preços.';
    if (e instanceof A.PermissionDeniedError) return 'Essa chave não tem permissão para usar a IA.';
    if (e instanceof A.RateLimitError) return 'Muitos pedidos seguidos. Espere um minuto e tente de novo.';
    if (e instanceof A.BadRequestError) return /credit/i.test(e.message) ? 'Sem crédito na conta da Anthropic. Coloque crédito em console.anthropic.com.' : 'A IA não aceitou o pedido: ' + (e.error?.error?.message || e.message);
    if (e instanceof A.APIConnectionError) return 'Sem conexão com a IA. Verifique a internet.';
    if (e instanceof A.InternalServerError) return 'A IA está instável agora. Tente de novo em instantes.';
    if (e instanceof A.APIError) return 'Erro da IA: ' + e.message;
  }
  if (e.message === 'recusa') return 'A IA não quis analisar esses arquivos. Tente outra foto.';
  if (e.message === 'corte') return 'A resposta ficou grande demais. Tente com menos arquivos.';
  if (e instanceof SyntaxError || e.message === 'vazio') return 'A IA respondeu num formato inesperado. Tente de novo.';
  return 'Não foi possível analisar: ' + e.message;
}

async function testarChaveIA() {
  if (!S.iaChave) { toast('Digite e salve a chave primeiro'); return; }
  if (!navigator.onLine) { toast('Precisa de internet para testar'); return; }
  toast('Testando a chave…');
  try {
    const client = await clienteIA();
    const r = await client.messages.create({ model: IA.modelo, max_tokens: 2000, output_config: { effort: 'low' }, messages: [{ role: 'user', content: 'Responda só: OK' }] });
    toast(r.content.some((b) => b.type === 'text') ? 'Chave funcionando! ✓' : 'A chave respondeu, mas sem texto');
  } catch (e) { toast(mensagemErroIA(e)); }
}

/* ---------- aplicar no orçamento ---------- */
async function usarAnaliseIA() {
  const r = IA.resultado; if (!r) return;
  const d = S.draft;
  const escolhidos = r.materiais.filter((m) => m.usar && parseNum(m.quantidade) > 0);
  let substituir = true;
  if (d.mats.length) {
    substituir = await confirmar(`O orçamento já tem ${d.mats.length} material(is). <b>Substituir</b> pela lista da IA? (Cancelar = somar à lista atual)`, { ok: 'Substituir', perigo: false, titulo: 'Materiais' });
  }
  const novos = escolhidos.map((m) => {
    const cat = S.materiais.find((x) => x.id === m.material_id) || S.materiais.find((x) => norm(x.nome) === norm(m.nome));
    return cat
      ? { matId: cat.id, nome: cat.nome, unidade: cat.unidade, qtd: numCampo(Math.round(parseNum(m.quantidade) * 100) / 100), preco: cat.preco }
      : { nome: m.nome, unidade: m.unidade || 'un', qtd: numCampo(Math.round(parseNum(m.quantidade) * 100) / 100), preco: '' };
  });
  d.mats = substituir ? novos : d.mats.concat(novos);
  d.descricao = $('#ia-descricao')?.value?.trim() || r.descricao;
  d.dias = numCampo(parseNum($('#ia-dias')?.value ?? r.dias_trabalho));
  // vira também um móvel da proposta (com a primeira foto)
  d.moveis = d.moveis || [];
  if (!d.moveis.some((m) => norm(m.nome) === norm(r.tipo_movel))) {
    const img = IA.arquivos.find((x) => x.tipo === 'imagem');
    let foto = ''; try { if (img) foto = await reduzirParaFoto(img.preview); } catch (e) {}
    const md = r.medidas, mm = (v) => num(v / 1000, 2);
    d.moveis.push({ nome: r.tipo_movel, medidas: md.largura_mm ? `${mm(md.largura_mm)} × ${mm(md.altura_mm)} × ${mm(md.profundidade_mm)} m` : '', cor: '', desc: d.descricao, foto, valor: '' });
  }
  salvarRascunho(); renderEditor();
  const semPreco = novos.filter((m) => m.preco === '').length;
  toast(semPreco ? `Pronto! ${semPreco} item(ns) novo(s) sem preço — preencha` : 'Pronto! Confira os valores e salve');
  $('#destaque')?.scrollIntoView({ block: 'center' });
}

/* ---------- tela ---------- */
function iaCardHTML() {
  return `<div class="card ia-card"><details class="recolhe" ${IA.arquivos.length || IA.resultado ? 'open' : ''}>
    <summary>📷 Ler foto ou projeto com IA</summary>
    <div id="ia-box"></div>
  </details></div>`;
}
function renderIA() {
  const box = $('#ia-box'); if (!box) return;
  if (!S.iaChave) {
    box.innerHTML = `<p class="dica" style="margin-top:0">Envie a foto do móvel ou o projeto e a IA descreve o que tem (portas, gavetas, medidas) e monta a lista de materiais para você conferir.</p>
      <p class="dica">Para ligar, cadastre a chave da IA em <b>Preços → Leitura de foto com IA</b>.</p>
      <button class="btn contorno bloco" data-act="ia-ir-config">Configurar agora</button>`;
    return;
  }
  const r = IA.resultado;
  const catPreco = (m) => { const c = S.materiais.find((x) => x.id === m.material_id); return c ? brl(c.preco) + '/' + esc(c.unidade) : 'sem preço na lista'; };
  box.innerHTML = `
    <div class="ia-arqs">
      ${IA.arquivos.map((a, i) => `<div class="ia-arq">${a.tipo === 'pdf' ? '<div class="ia-pdf">PDF</div>' : `<img src="${a.preview}" alt="">`}
        <button class="ia-x" data-act="ia-del" data-i="${i}" aria-label="Remover">×</button><span>${esc(a.nome || '')}</span></div>`).join('')}
      ${IA.arquivos.length < MAX_ARQ ? `<label class="ia-add"><input type="file" id="ia-arquivo" accept="image/*,application/pdf" multiple hidden><b>＋</b><span>Foto ou PDF</span></label>` : ''}
    </div>
    <label class="campo" style="margin-top:10px"><span>${r ? 'Correções para a IA (o que está errado?)' : 'Informações extras (opcional)'}</span>
      <textarea class="inp" id="ia-notas" style="min-height:64px" placeholder="${r ? 'Ex.: são 3 portas, não 2; altura é 2600 mm; sem fundo' : 'Ex.: largura 2400 mm, altura 2600, portas de correr, cor freijó'}">${esc(IA.notas)}</textarea></label>
    <button class="btn ${r ? 'contorno' : 'primario'} bloco" data-act="ia-analisar" ${IA.carregando ? 'disabled' : ''}>${IA.carregando ? '<span class="giro"></span> Analisando… (até 1 minuto)' : r ? '↻ Analisar de novo com as correções' : '✨ Analisar com IA'}</button>
    ${IA.erro ? `<div class="ia-erro">${esc(IA.erro)}</div>` : ''}
    ${r ? `
      <div class="ia-res">
        <div class="ia-tit">${esc(r.tipo_movel)}</div>
        <div class="dica">Medidas: ${num(r.medidas.largura_mm, 0)} × ${num(r.medidas.altura_mm, 0)} × ${num(r.medidas.profundidade_mm, 0)} mm (L × A × P)${r.medidas.estimadas ? ' · <b style="color:var(--cobre-escuro)">estimadas pela imagem — confira</b>' : ''}</div>
        ${r.itens_identificados.length ? `<div class="ia-itens">${r.itens_identificados.map((it) => `<span class="selo">${num(it.quantidade, 0)} × ${esc(it.item)}</span>`).join('')}</div>` : ''}
        <label class="campo" style="margin-top:10px"><span>Descrição para a proposta (pode editar)</span><textarea class="inp" id="ia-descricao" style="min-height:90px">${esc(r.descricao)}</textarea></label>
        <div class="ia-sub">Materiais sugeridos <small>(desmarque o que não usar e ajuste a quantidade)</small></div>
        ${r.materiais.map((m, i) => `<div class="ia-mat ${m.usar ? '' : 'off'}">
          <label class="check" style="min-height:44px"><input type="checkbox" data-iamat="${i}" data-k="usar" ${m.usar ? 'checked' : ''}></label>
          <div class="ia-mat-info"><b>${esc(m.nome)}</b><small>${catPreco(m)}${m.motivo ? ' · ' + esc(m.motivo) : ''}</small></div>
          <div class="sufixo ia-qtd"><input class="inp num" type="text" inputmode="decimal" data-iamat="${i}" data-k="quantidade" value="${esc(numCampo(Math.round(parseNum(m.quantidade) * 100) / 100))}"><i>${esc(m.unidade)}</i></div>
        </div>`).join('')}
        <label class="campo" style="margin-top:10px"><span>Dias de mão de obra sugeridos</span>${campoNum('id="ia-dias"', r.dias_trabalho)}</label>
        ${r.duvidas.length ? `<div class="ia-duvidas"><b>Confira antes de mandar:</b><ul>${r.duvidas.map((x) => `<li>${esc(x)}</li>`).join('')}</ul></div>` : ''}
        <button class="btn verde bloco" data-act="ia-usar" style="margin-top:10px">✓ Está certo — usar no orçamento</button>
        <button class="btn contorno bloco" data-act="ia-limpar" style="margin-top:8px">Descartar análise</button>
      </div>` : `<p class="dica" style="margin:10px 0 0">A IA lê a foto/projeto, descreve o móvel e sugere materiais e dias. Você corrige o que precisar e só então os valores entram no orçamento. Cada análise usa a internet e custa alguns centavos na sua conta da Anthropic.</p>`}`;
}

/* ---------- configuração (aba Preços) ---------- */
function iaConfigHTML() {
  const tem = !!S.iaChave;
  return `<div class="card">
    <h3>Leitura de foto com IA</h3>
    <p class="dica" style="margin-top:0">Para a IA ler fotos e projetos no orçamento detalhado, cole aqui uma chave de API da Anthropic (crie em console.anthropic.com → API Keys). A chave fica <b>só neste celular</b> e não vai no backup.</p>
    ${tem ? `<div class="dica" style="margin-bottom:8px">Chave salva: <b>…${esc(S.iaChave.slice(-4))}</b></div>` : ''}
    <label class="campo"><span>${tem ? 'Trocar chave' : 'Chave de API'}</span><input class="inp" id="ia-chave" type="password" autocomplete="off" placeholder="sk-ant-…"></label>
    <div class="btns b2"><button class="btn primario" data-act="ia-chave-salvar">Salvar chave</button><button class="btn contorno" data-act="ia-chave-testar" ${tem ? '' : 'disabled style="opacity:.5"'}>Testar</button></div>
    ${tem ? '<button class="btn perigo bloco" style="margin-top:8px" data-act="ia-chave-apagar">Remover chave deste celular</button>' : ''}
  </div>`;
}

/* ---------- eventos ---------- */
document.addEventListener('click', async (e) => {
  const el = e.target.closest('[data-act^="ia-"]'); if (!el || el.disabled) return;
  switch (el.dataset.act) {
    case 'ia-analisar': IA.notas = $('#ia-notas')?.value || ''; analisarIA(); break;
    case 'ia-del': IA.arquivos.splice(+el.dataset.i, 1); renderIA(); break;
    case 'ia-usar': usarAnaliseIA(); break;
    case 'ia-limpar':
      if (await confirmar('Descartar a análise e as fotos?', { ok: 'Descartar' })) { IA.resultado = null; IA.arquivos = []; IA.notas = ''; IA.erro = ''; renderIA(); }
      break;
    case 'ia-ir-config': irPara('precos'); setTimeout(() => $('#ia-chave')?.scrollIntoView({ block: 'center' }), 50); break;
    case 'ia-chave-salvar': {
      const v = $('#ia-chave').value.trim();
      if (!v) { toast('Cole a chave no campo'); break; }
      if (!/^sk-ant-/.test(v)) { toast('A chave começa com sk-ant-'); break; }
      S.iaChave = v; await DB.set('iaChave', v); renderPrecos(); toast('Chave salva neste celular'); break;
    }
    case 'ia-chave-testar': testarChaveIA(); break;
    case 'ia-chave-apagar':
      if (await confirmar('Remover a chave da IA deste celular?', { ok: 'Remover' })) { S.iaChave = ''; await DB.set('iaChave', ''); renderPrecos(); toast('Chave removida'); }
      break;
  }
});
document.addEventListener('change', (e) => {
  const t = e.target;
  if (t.id === 'ia-arquivo' && t.files.length) { adicionarArquivosIA(t.files); return; }
  if (t.dataset.iamat != null && IA.resultado) {
    const m = IA.resultado.materiais[+t.dataset.iamat];
    if (t.dataset.k === 'usar') { m.usar = t.checked; t.closest('.ia-mat').classList.toggle('off', !t.checked); }
    else m.quantidade = parseNum(t.value);
  }
});
document.addEventListener('input', (e) => {
  if (e.target.id === 'ia-notas') IA.notas = e.target.value;
  if (e.target.id === 'ia-descricao' && IA.resultado) IA.resultado.descricao = e.target.value;
  if (e.target.id === 'ia-dias' && IA.resultado) IA.resultado.dias_trabalho = parseNum(e.target.value);
});
