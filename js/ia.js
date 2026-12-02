/* Melis Gestão — leitura de foto/projeto com IA (Claude, da Anthropic, ou Gemini, do Google).
   Precisa de internet e de uma chave de API, guardada só neste aparelho.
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
  required: ['tipo_movel', 'descricao', 'medidas', 'itens_identificados', 'armarios', 'materiais', 'pecas', 'ferragens', 'dias_trabalho', 'duvidas'],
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
    armarios: {
      type: 'array', description: 'Cada armário/módulo do projeto, para o app montar as peças pelas regras da marcenaria',
      items: {
        type: 'object', additionalProperties: false,
        required: ['nome', 'tipo', 'comprimento_mm', 'altura_mm', 'profundidade_mm', 'quantidade', 'portas', 'tipo_porta', 'porta_branca', 'cor_porta', 'caixa_colorida', 'gavetas', 'prateleiras', 'divisorias', 'fundo', 'rodape', 'puxador'],
        properties: {
          nome: { type: 'string', description: 'Ex.: Cozinha – superior sobre a pia' },
          tipo: { type: 'string', enum: ['superior', 'inferior', 'gaveteiro', 'torre', 'guardaroupa', 'nicho'] },
          comprimento_mm: { type: 'number' }, altura_mm: { type: 'number' }, profundidade_mm: { type: 'number' },
          quantidade: { type: 'integer', description: 'Módulos iguais' },
          portas: { type: 'integer' }, tipo_porta: { type: 'string', enum: ['giro', 'basculante', 'correr'] },
          porta_branca: { type: 'boolean' }, cor_porta: { type: 'string', description: 'Cor das portas e frentes; "Cor a definir" se não der para ver' },
          caixa_colorida: { type: 'boolean', description: 'false (caixa interna branca) a não ser que o marceneiro diga o contrário' },
          gavetas: { type: 'integer' }, prateleiras: { type: 'integer' }, divisorias: { type: 'integer' },
          fundo: { type: 'boolean' }, rodape: { type: 'boolean' },
          puxador: { type: 'string', enum: ['comum', 'cava', 'perfil'] },
        },
      },
    },
    pecas: {
      type: 'array', description: 'Lista de corte: todas as peças de MDF de cada móvel',
      items: {
        type: 'object', additionalProperties: false,
        required: ['movel', 'nome', 'comprimento_mm', 'largura_mm', 'quantidade', 'material_id', 'cor', 'fita'],
        properties: {
          movel: { type: 'string' }, nome: { type: 'string' },
          comprimento_mm: { type: 'number' }, largura_mm: { type: 'number' }, quantidade: { type: 'integer' },
          material_id: { type: 'string', description: 'id da chapa na lista de preços' },
          cor: { type: 'string', description: 'Ex.: Branco TX, Amadeirado, Cinza chumbo' },
          fita: { type: 'string', enum: ['', '1C', '1L', '2C', '2L', '1L1C', '2L1C', '1L2C', '2L2C'] },
        },
      },
    },
    ferragens: {
      type: 'array',
      items: {
        type: 'object', additionalProperties: false, required: ['movel', 'material_id', 'nome', 'quantidade'],
        properties: { movel: { type: 'string' }, material_id: { type: 'string', description: 'id da lista de preços ou "novo"' }, nome: { type: 'string' }, quantidade: { type: 'number' } },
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
4. Descrever cada armário/módulo em "armarios" (tipo, medidas externas em mm, portas e tipo de porta, gavetas, prateleiras, divisórias, fundo, rodapé, puxador). O app da marcenaria monta as peças e ferragens a partir disso, então NÃO repita em "pecas" as peças desses armários.
   Regra da casa: a caixa interna é SEMPRE branca (caixa_colorida = false), a não ser que o marceneiro peça; portas, frentes de gaveta e rodapé vão na cor do projeto (porta_branca = false). Superiores levam fundo 6 mm; inferiores normalmente têm rodapé e não têm fundo.
   Separe armários com medidas ou portas diferentes; módulos iguais usam "quantidade".
   Use "pecas" e "ferragens" só para o que NÃO é armário (painel de TV, ripado, tampo avulso, prateleira solta, tamponamento extra), com comprimento × largura em mm, material_id da chapa, cor e fita (L = lado longo, C = lado curto; ex.: "1L", "2L2C", "" sem fita).
   Em "materiais" pode deixar vazio quando tudo estiver em "armarios".
5. Estimar os dias de mão de obra (fabricação + instalação) de um marceneiro.
6. Listar as dúvidas que podem mudar o orçamento (medida que não dá para ver, tipo de porta, cor, se tem fundo, etc.).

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
  if (!temChaveIA()) { toast('Cadastre a chave da IA na aba Preços'); return; }
  if (!IA.arquivos.length) { toast('Adicione pelo menos uma foto ou PDF'); return; }
  if (!navigator.onLine) { toast('A leitura com IA precisa de internet'); return; }
  IA.carregando = true; IA.erro = ''; renderIA();
  try {
    const conteudo = IA.arquivos.map((a) => a.tipo === 'pdf'
      ? { type: 'document', source: { type: 'base64', media_type: 'application/pdf', data: a.base64 } }
      : { type: 'image', source: { type: 'base64', media_type: a.media_type, data: a.base64 } });
    let texto = 'Analise o móvel destes arquivos e monte a lista para o orçamento.';
    if (IA.notas.trim()) texto += `\n\nObservações do marceneiro (têm prioridade sobre a imagem):\n${IA.notas.trim()}`;
    if (IA.resultado) texto += `\n\nSua análise anterior foi esta. Refaça aplicando as observações/correções acima:\n${JSON.stringify(IA.resultado)}`;
    conteudo.push({ type: 'text', text: texto });

    if ((S.iaProv || 'claude') === 'gemini') IA.resultado = await chamarGemini(promptSistemaIA(), IA.arquivos, texto);
    else {
      const client = await clienteIA();
      const resp = await client.beta.messages.stream({
        model: IA.modelo,
        max_tokens: 32000,
        betas: ['server-side-fallback-2026-07-01'],
        fallbacks: 'default',
        output_config: { effort: 'medium', format: { type: 'json_schema', schema: ESQUEMA_IA } },
        system: promptSistemaIA(),
        messages: [{ role: 'user', content: conteudo }],
      }).finalMessage();
      if (resp.stop_reason === 'refusal') throw new Error('recusa');
      if (resp.stop_reason === 'max_tokens') throw new Error('corte');
      const bloco = resp.content.find((b) => b.type === 'text');
      if (!bloco) throw new Error('vazio');
      IA.resultado = JSON.parse(bloco.text);
    }
    normalizarResultado(IA.resultado);
    IA.resultado.materiais.forEach((m) => { m.usar = true; });
    IA.notas = '';
    if (S.draft.entrada === 'foto' && IA.resultado.armarios.length) { IA.carregando = false; await usarAnaliseIA({ auto: true }); }
  } catch (e) {
    IA.erro = mensagemErroIA(e);
  } finally {
    IA.carregando = false; renderIA();
  }
}

/* ---------- Google Gemini (REST) ---------- */
const GEMINI_PADRAO = 'gemini-3.5-flash';
const temChaveIA = () => ((S.iaProv || 'claude') === 'gemini' ? !!S.iaGChave : !!S.iaChave);
const nomeIA = () => ((S.iaProv || 'claude') === 'gemini' ? 'Google Gemini' : 'Claude (Anthropic)');
class ErroGemini extends Error { constructor(msg, status, codigo) { super(msg); this.status = status; this.codigo = codigo; } }
function limparJSON(t) { return String(t || '').trim().replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/, ''); }
async function chamarGemini(sistema, arquivos, texto, { esquema = ESQUEMA_IA, maxTokens = 32768 } = {}) {
  const modelo = (S.iaGModelo || GEMINI_PADRAO).trim();
  const corpo = {
    systemInstruction: { parts: [{ text: esquema ? `${sistema}\n\nResponda SOMENTE com um JSON válido que siga exatamente este JSON Schema (todas as chaves obrigatórias):\n${JSON.stringify(esquema)}` : sistema }] },
    contents: [{ role: 'user', parts: [...arquivos.map((a) => ({ inline_data: { mime_type: a.media_type, data: a.base64 } })), { text: texto }] }],
    generationConfig: { ...(esquema ? { responseMimeType: 'application/json' } : {}), maxOutputTokens: maxTokens },
  };
  let r;
  try {
    r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(modelo)}:generateContent`, {
      method: 'POST', headers: { 'Content-Type': 'application/json', 'x-goog-api-key': S.iaGChave }, body: JSON.stringify(corpo),
    });
  } catch (e) { throw new ErroGemini('sem conexão', 0, 'CONEXAO'); }
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new ErroGemini(j.error?.message || `HTTP ${r.status}`, r.status, j.error?.status || '');
  const cand = j.candidates?.[0];
  if (!cand) throw new Error(j.promptFeedback?.blockReason ? 'recusa' : 'vazio');
  if (cand.finishReason === 'MAX_TOKENS') throw new Error('corte');
  if (['SAFETY', 'PROHIBITED_CONTENT', 'BLOCKLIST', 'SPII', 'RECITATION'].includes(cand.finishReason)) throw new Error('recusa');
  const txt = (cand.content?.parts || []).filter((x) => x.text && !x.thought).map((x) => x.text).join('');
  return esquema ? JSON.parse(limparJSON(txt)) : txt;
}
/** Garante que todas as partes esperadas existam (o Gemini não segue o esquema à força). */
function normalizarResultado(r) {
  if (!r || typeof r !== 'object') throw new Error('vazio');
  r.tipo_movel = r.tipo_movel || 'Móvel'; r.descricao = r.descricao || '';
  r.medidas = { largura_mm: 0, altura_mm: 0, profundidade_mm: 0, estimadas: true, ...(r.medidas || {}) };
  for (const k of ['itens_identificados', 'armarios', 'materiais', 'pecas', 'ferragens', 'duvidas']) if (!Array.isArray(r[k])) r[k] = [];
  r.dias_trabalho = parseNum(r.dias_trabalho);
  return r;
}

function mensagemErroIA(e) {
  if (e instanceof ErroGemini) {
    if (e.codigo === 'CONEXAO') return 'Sem conexão com o Google. Verifique a internet.';
    if (e.status === 429 || e.codigo === 'RESOURCE_EXHAUSTED') return 'Limite grátis do Google atingido (por minuto ou por dia). Espere um pouco ou tente amanhã.';
    if (/API key not valid|API_KEY_INVALID/i.test(e.message) || e.status === 401) return 'Chave do Google inválida. Confira na aba Preços.';
    if (e.status === 403) return 'Essa chave do Google não tem permissão para usar o Gemini.';
    if (e.status === 404) return `O modelo "${S.iaGModelo || GEMINI_PADRAO}" não foi encontrado. Confira o nome do modelo na aba Preços.`;
    if (e.status >= 500) return 'O Gemini está instável agora. Tente de novo em instantes.';
    return 'O Google não aceitou o pedido: ' + e.message;
  }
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
  if (!temChaveIA()) { toast('Digite e salve a chave primeiro'); return; }
  if (!navigator.onLine) { toast('Precisa de internet para testar'); return; }
  toast('Testando a chave…');
  try {
    if ((S.iaProv || 'claude') === 'gemini') { const t = await chamarGemini('Responda de forma curta.', [], 'Responda só: OK', { esquema: null, maxTokens: 200 }); toast(t ? 'Chave do Google funcionando! ✓' : 'A chave respondeu, mas sem texto'); return; }
    const client = await clienteIA();
    const r = await client.messages.create({ model: IA.modelo, max_tokens: 2000, output_config: { effort: 'low' }, messages: [{ role: 'user', content: 'Responda só: OK' }] });
    toast(r.content.some((b) => b.type === 'text') ? 'Chave funcionando! ✓' : 'A chave respondeu, mas sem texto');
  } catch (e) { toast(mensagemErroIA(e)); }
}

/* ---------- aplicar no orçamento ---------- */
async function usarAnaliseIA({ auto = false } = {}) {
  const r = IA.resultado; if (!r) return;
  const d = S.draft;
  if (r.armarios.length) { // caminho automático: armários → regras do app → peças, material e preço
    const T = (x) => (TIPOS_ARM[x] ? x : 'inferior');
    d.armarios = r.armarios.map((x) => ({ ...novoArmario(T(x.tipo)), nome: x.nome || TIPOS_ARM[T(x.tipo)].nome,
      L: String(Math.round(parseNum(x.comprimento_mm))), A: String(Math.round(parseNum(x.altura_mm))), P: String(Math.round(parseNum(x.profundidade_mm))),
      qtd: String(Math.max(1, parseNum(x.quantidade) || 1)), portas: String(parseNum(x.portas)), tipoPorta: TIPO_PORTA[x.tipo_porta] ? x.tipo_porta : 'giro',
      portaBranca: !!x.porta_branca, corPorta: x.cor_porta || '', caixaCor: !!x.caixa_colorida, corCaixa: '', gavetas: String(parseNum(x.gavetas)),
      prat: String(parseNum(x.prateleiras)), div: String(parseNum(x.divisorias)), fundo: !!x.fundo, rodape: !!x.rodape, puxador: PUXADOR[x.puxador] ? x.puxador : 'comum' }));
    const chapa1 = S.materiais.find((m) => m.unidade === 'chapa');
    const extras = r.pecas.map((x) => ({ movel: x.movel || 'Extras', nome: x.nome, l: String(Math.round(parseNum(x.comprimento_mm))), a: String(Math.round(parseNum(x.largura_mm))), qtd: String(parseNum(x.quantidade) || 1),
      mat: S.materiais.some((m) => m.id === x.material_id && m.unidade === 'chapa') ? x.material_id : chapa1?.id || '', cor: x.cor || '', fita: FITAS[x.fita] !== undefined ? x.fita : '', ia: true }));
    const extrasF = r.ferragens.map((x) => { const m = S.materiais.find((k) => k.id === x.material_id) || S.materiais.find((k) => norm(k.nome) === norm(x.nome));
      return { movel: x.movel || 'Extras', matId: m?.id || '', nome: m?.nome || x.nome, qtd: String(parseNum(x.quantidade) || 1), preco: m ? m.preco : '', ia: true }; });
    d.pecas = (d.pecas || []).filter((p) => !p.gen && !p.ia).concat(extras);
    d.ferr = (d.ferr || []).filter((f) => !f.gen && !f.ia).concat(extrasF);
    d.descricao = $('#ia-descricao')?.value?.trim() || r.descricao; d.descAuto = false;
    d.dias = numCampo(parseNum($('#ia-dias')?.value ?? r.dias_trabalho));
    calcularArmarios(d, { silencioso: true });
    const img = IA.arquivos.find((x) => x.tipo === 'imagem');
    if (img && d.moveis?.length && !d.moveis.some((m) => m.foto)) { try { d.moveis[0].foto = await reduzirParaFoto(img.preview); salvarRascunho(); } catch (e) {} }
    S.ui.pecasAberto = true; renderEditor();
    const pc = calcPecas(d), pr = proposta(d);
    toast(`Pronto: ${d.armarios.length} armário(s), ${num(pc.tot.pecas)} peças, material ${brl(pc.tot.total)} → ${brl(pr.cartao)}`);
    if (!auto) $('#destaque')?.scrollIntoView({ block: 'center' });
    return;
  }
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
  // lista de peças e ferragens da IA
  if (r.pecas.length || r.ferragens.length) {
    const trocar = !(d.pecas || []).length || await confirmar(`O orçamento já tem uma lista de peças. <b>Substituir</b> pelas ${r.pecas.length} peças da IA? (Cancelar = somar)`, { ok: 'Substituir', perigo: false, titulo: 'Lista de peças' });
    const chapa1 = S.materiais.find((m) => m.unidade === 'chapa');
    const pecas = r.pecas.map((x) => ({ movel: x.movel || r.tipo_movel, nome: x.nome, l: String(Math.round(parseNum(x.comprimento_mm))), a: String(Math.round(parseNum(x.largura_mm))), qtd: String(parseNum(x.quantidade) || 1),
      mat: S.materiais.some((m) => m.id === x.material_id && m.unidade === 'chapa') ? x.material_id : chapa1?.id || '', cor: x.cor || '', fita: FITAS[x.fita] !== undefined ? x.fita : '' }));
    const ferr = r.ferragens.map((x) => { const m = S.materiais.find((k) => k.id === x.material_id) || S.materiais.find((k) => norm(k.nome) === norm(x.nome));
      return { movel: x.movel || r.tipo_movel, matId: m?.id || '', nome: m?.nome || x.nome, qtd: String(parseNum(x.quantidade) || 1), preco: m ? m.preco : '' }; });
    d.pecas = trocar ? pecas : (d.pecas || []).concat(pecas); d.ferr = trocar ? ferr : (d.ferr || []).concat(ferr);
    S.ui.pecasAberto = true;
  }
  salvarRascunho(); renderEditor();
  const semPreco = novos.filter((m) => m.preco === '').length;
  toast(semPreco ? `Pronto! ${semPreco} item(ns) novo(s) sem preço — preencha` : 'Pronto! Confira os valores e salve');
  $('#destaque')?.scrollIntoView({ block: 'center' });
}

/* ---------- tela ---------- */
function iaCardHTML(aberto = false) {
  return `<div class="card ia-card"><details class="recolhe" ${aberto || IA.arquivos.length || IA.resultado ? 'open' : ''}>
    <summary>📷 Orçamento automático por foto ou projeto</summary>
    <div id="ia-box"></div>
  </details></div>`;
}
function renderIA() {
  const box = $('#ia-box'); if (!box) return;
  if (!temChaveIA()) {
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
        ${r.armarios.length ? `<div class="ia-sub">Armários identificados <small>(já aplicados abaixo — corrija em "Armários" e toque em Calcular)</small></div>
          ${r.armarios.map((a) => `<div class="ia-mat" style="grid-template-columns:1fr"><div class="ia-mat-info"><b>${esc(a.nome)}</b><small>${num(a.comprimento_mm, 0)} × ${num(a.altura_mm, 0)} × ${num(a.profundidade_mm, 0)} mm · ${a.portas} porta(s) ${esc(TIPO_PORTA[a.tipo_porta] || '')}${a.gavetas ? ` · ${a.gavetas} gaveta(s)` : ''} · ${a.porta_branca ? 'porta branca' : esc(a.cor_porta || 'cor a definir')}${a.quantidade > 1 ? ` · ${a.quantidade} iguais` : ''}</small></div></div>`).join('')}` : `<div class="ia-sub">Materiais sugeridos <small>(desmarque o que não usar e ajuste a quantidade)</small></div>`}
        ${(r.armarios.length ? [] : r.materiais).map((m, i) => `<div class="ia-mat ${m.usar ? '' : 'off'}">
          <label class="check" style="min-height:44px"><input type="checkbox" data-iamat="${i}" data-k="usar" ${m.usar ? 'checked' : ''}></label>
          <div class="ia-mat-info"><b>${esc(m.nome)}</b><small>${catPreco(m)}${m.motivo ? ' · ' + esc(m.motivo) : ''}</small></div>
          <div class="sufixo ia-qtd"><input class="inp num" type="text" inputmode="decimal" data-iamat="${i}" data-k="quantidade" value="${esc(numCampo(Math.round(parseNum(m.quantidade) * 100) / 100))}"><i>${esc(m.unidade)}</i></div>
        </div>`).join('')}
        ${r.pecas.length ? `<div class="ia-duvidas" style="background:var(--areia)"><b>Lista de peças:</b> ${num(r.pecas.reduce((s2, x) => s2 + (parseNum(x.quantidade) || 1), 0))} peças em ${new Set(r.pecas.map((x) => x.movel)).size} móvel(is)${r.ferragens.length ? ` + ${r.ferragens.length} ferragens` : ''}. Ao usar, elas vão para "Lista de peças e ferragens" para você conferir.</div>` : ''}
        <label class="campo" style="margin-top:10px"><span>Dias de mão de obra sugeridos</span>${campoNum('id="ia-dias"', r.dias_trabalho)}</label>
        ${r.duvidas.length ? `<div class="ia-duvidas"><b>Confira antes de mandar:</b><ul>${r.duvidas.map((x) => `<li>${esc(x)}</li>`).join('')}</ul></div>` : ''}
        <button class="btn verde bloco" data-act="ia-usar" style="margin-top:10px">${r.armarios.length ? '↻ Aplicar de novo no orçamento' : '✓ Está certo — usar no orçamento'}</button>
        <button class="btn contorno bloco" data-act="ia-limpar" style="margin-top:8px">Descartar análise</button>
      </div>` : `<p class="dica" style="margin:10px 0 0">Mande a foto ou o projeto: a IA identifica os armários e o app monta sozinho as peças (caixa branca, frentes na cor), as ferragens, o material e o preço pela categoria do cliente. Depois é só conferir e corrigir. Usando: <b>${nomeIA()}</b>. Precisa de internet${(S.iaProv || 'claude') === 'gemini' ? ' (plano grátis do Google tem limite por dia)' : ' e custa alguns centavos na sua conta da Anthropic'}.</p>`}`;
}

/* ---------- configuração (aba Preços) ---------- */
function iaConfigHTML() {
  const prov = S.iaProv || 'claude';
  const temC = !!S.iaChave, temG = !!S.iaGChave;
  return `<div class="card">
    <h3>Leitura de foto com IA</h3>
    <p class="dica" style="margin-top:0">A IA lê fotos e projetos no orçamento detalhado e monta descrição, materiais e lista de peças. As chaves ficam <b>só neste celular</b> e não vão no backup.</p>
    <div class="seg">
      <button data-act="ia-prov" data-v="gemini" class="${prov === 'gemini' ? 'ativo' : ''}">Google Gemini (grátis)</button>
      <button data-act="ia-prov" data-v="claude" class="${prov === 'claude' ? 'ativo' : ''}">Claude (pago)</button>
    </div>
    ${prov === 'gemini' ? `
      <p class="dica">Crie a chave grátis em <b>aistudio.google.com</b> → "Get API key". O plano grátis tem limite de pedidos por dia, e o Google pode usar o que é enviado no plano grátis para melhorar os produtos dele.</p>
      ${temG ? `<div class="dica" style="margin-bottom:8px">Chave salva: <b>…${esc(S.iaGChave.slice(-4))}</b></div>` : ''}
      <label class="campo"><span>${temG ? 'Trocar chave do Google' : 'Chave do Google (AI Studio)'}</span><input class="inp" id="ia-gchave" type="password" autocomplete="off" placeholder="AIza…"></label>
      <label class="campo"><span>Modelo</span><input class="inp" id="ia-gmodelo" value="${esc(S.iaGModelo || GEMINI_PADRAO)}" autocomplete="off" autocapitalize="off"></label>
      <div class="btns b2"><button class="btn primario" data-act="ia-gchave-salvar">Salvar</button><button class="btn contorno" data-act="ia-chave-testar" ${temG ? '' : 'disabled style="opacity:.5"'}>Testar</button></div>
      ${temG ? '<button class="btn perigo bloco" style="margin-top:8px" data-act="ia-gchave-apagar">Remover chave do Google</button>' : ''}` : `
      <p class="dica">Crie a chave em console.anthropic.com → API Keys (pago por uso, alguns centavos por análise).</p>
      ${temC ? `<div class="dica" style="margin-bottom:8px">Chave salva: <b>…${esc(S.iaChave.slice(-4))}</b></div>` : ''}
      <label class="campo"><span>${temC ? 'Trocar chave' : 'Chave de API'}</span><input class="inp" id="ia-chave" type="password" autocomplete="off" placeholder="sk-ant-…"></label>
      <div class="btns b2"><button class="btn primario" data-act="ia-chave-salvar">Salvar chave</button><button class="btn contorno" data-act="ia-chave-testar" ${temC ? '' : 'disabled style="opacity:.5"'}>Testar</button></div>
      ${temC ? '<button class="btn perigo bloco" style="margin-top:8px" data-act="ia-chave-apagar">Remover chave deste celular</button>' : ''}`}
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
    case 'ia-prov': S.iaProv = el.dataset.v; await DB.set('iaProv', S.iaProv); renderPrecos(); setTimeout(() => $('#ia-gchave, #ia-chave')?.scrollIntoView({ block: 'center' }), 30); break;
    case 'ia-gchave-salvar': {
      const v = $('#ia-gchave').value.trim(), m = $('#ia-gmodelo').value.trim() || GEMINI_PADRAO;
      if (v && !/^AIza/.test(v)) { toast('A chave do Google começa com AIza'); break; }
      if (!v && !S.iaGChave) { toast('Cole a chave no campo'); break; }
      if (v) { S.iaGChave = v; await DB.set('iaGChave', v); }
      S.iaGModelo = m; await DB.set('iaGModelo', m); renderPrecos(); toast('Salvo neste celular'); break;
    }
    case 'ia-gchave-apagar':
      if (await confirmar('Remover a chave do Google deste celular?', { ok: 'Remover' })) { S.iaGChave = ''; await DB.set('iaGChave', ''); renderPrecos(); toast('Chave removida'); }
      break;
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
