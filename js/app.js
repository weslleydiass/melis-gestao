/* Melis Gestão — app da Melis Móveis Planejados
   Tudo salvo no próprio aparelho (IndexedDB), funciona sem internet. */
'use strict';

/* ======================= utilidades ======================= */
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => Array.from(el.querySelectorAll(s));
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const norm = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();

/** Converte texto digitado (aceita vírgula e ponto de milhar) em número. */
function parseNum(v) {
  if (typeof v === 'number') return isFinite(v) ? v : 0;
  let s = String(v ?? '').trim().replace(/R\$|\s|%/g, '');
  if (!s) return 0;
  if (s.includes(',')) s = s.replace(/\./g, '').replace(',', '.');
  else if (/^-?\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, '');
  const n = parseFloat(s);
  return isFinite(n) ? n : 0;
}
const fmtBRL0 = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
const brl = (n) => fmtBRL0.format(Math.round((n || 0) * 100) / 100).replace(/ /g, ' ');
const num = (n, max = 2) => new Intl.NumberFormat('pt-BR', { maximumFractionDigits: max }).format(n || 0);
/** Número para exibir dentro de um campo (sem milhar, com vírgula). */
const numCampo = (n) => (n === '' || n == null) ? '' : (typeof n === 'string' ? n : String(Math.round(n * 10000) / 10000).replace('.', ','));
/** Preço para campo: sempre com 2 casas (245,50). */
const precoCampo = (n) => (Math.round(parseNum(n) * 100) / 100).toFixed(2).replace('.', ',');
const pct = (n) => parseNum(n) / 100;
const hoje = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const dataBR = (iso) => { if (!iso) return ''; const [y, m, d] = iso.slice(0, 10).split('-'); return `${d}/${m}/${y}`; };
const numOrc = (n) => String(n || 0).padStart(4, '0');

/* ======================= armazenamento ======================= */
const DB = {
  db: null,
  open() {
    return new Promise((res) => {
      try {
        const r = indexedDB.open('melis-gestao', 1);
        r.onupgradeneeded = () => r.result.createObjectStore('kv');
        r.onsuccess = () => { this.db = r.result; this.db.onversionchange = () => this.db.close(); res(); };
        r.onerror = () => res();
      } catch (e) { res(); }
    });
  },
  get(k) {
    if (!this.db) { try { return Promise.resolve(JSON.parse(localStorage.getItem('melis:' + k))); } catch (e) { return Promise.resolve(null); } }
    return new Promise((res) => {
      const t = this.db.transaction('kv').objectStore('kv').get(k);
      t.onsuccess = () => res(t.result ?? null);
      t.onerror = () => res(null);
    });
  },
  set(k, v) {
    const copia = JSON.parse(JSON.stringify(v));
    if (!this.db) { try { localStorage.setItem('melis:' + k, JSON.stringify(copia)); } catch (e) {} return Promise.resolve(); }
    return new Promise((res) => {
      const tx = this.db.transaction('kv', 'readwrite');
      tx.objectStore('kv').put(copia, k);
      tx.oncomplete = () => res();
      tx.onerror = () => { toast('Erro ao salvar no aparelho'); res(); };
    });
  },
};

const CHAVES = ['config', 'tipos', 'materiais', 'clientes', 'orcamentos', 'producao', 'financeiro', 'meta'];

const PADRAO = {
  config: { margem: 30, taxa: 10, desconto: 8, imposto: 0, dia: 350, parcelas: 10, chapaL: 2750, chapaA: 1840, aproveitamento: 80, validade: 15 },
  tipos: [
    { id: 't1', nome: 'Cozinha – armário superior', desc: 'Com fundo', unidade: 'm', preco: 1085, altura: 900, prof: 350 },
    { id: 't2', nome: 'Cozinha – armário inferior só com portas', desc: 'Sem fundo', unidade: 'm', preco: 1411, altura: 750, prof: 550 },
    { id: 't3', nome: 'Inferior com gaveteiro / gabinete de pia', desc: '', unidade: 'm', preco: 1583, altura: 750, prof: 550 },
  ],
  materiais: [
    { id: 'm1', nome: 'MDF 15 mm branco – interno', unidade: 'chapa', preco: 230, obs: '' },
    { id: 'm2', nome: 'MDF 15 mm cor/amadeirado – portas e tamponamento de cozinha', unidade: 'chapa', preco: 450, obs: '' },
    { id: 'm3', nome: 'MDF 18 mm cor – portas de guarda-roupa', unidade: 'chapa', preco: 600, obs: '' },
    { id: 'm4', nome: 'MDF 6 mm – fundo', unidade: 'chapa', preco: 200, obs: '' },
    { id: 'm5', nome: 'Fita de borda', unidade: 'm', preco: 2, obs: 'Rolo de 20 m = R$ 40' },
    { id: 'm6', nome: 'Corrediça telescópica', unidade: 'un', preco: 20, obs: '' },
    { id: 'm7', nome: 'Dobradiça com amortecimento', unidade: 'un', preco: 3, obs: '' },
    { id: 'm8', nome: 'Puxador', unidade: 'un', preco: 25, obs: 'Um por porta e um por frente de gaveta' },
    { id: 'm9', nome: 'Parafusos, cola, cavilhas', unidade: 'kit', preco: 50, obs: '' },
  ],
  clientes: [],
  orcamentos: [],
  producao: [],
  financeiro: [],
  meta: { seq: 0 },
};

/** Materiais comuns de marcenaria que podem ser adicionados à lista (preço a preencher). */
const SUGESTOES = [
  ['MDF 18 mm branco – estrutura de guarda-roupa', 'chapa', ''],
  ['MDF 25 mm – tampos e prateleiras reforçadas', 'chapa', ''],
  ['MDF/HDF 3 mm – fundo de gaveta', 'chapa', ''],
  ['Fita de borda colorida/amadeirada', 'm', 'Para portas e frentes coloridas'],
  ['Dobradiça comum (sem amortecimento)', 'un', ''],
  ['Corrediça oculta com amortecimento', 'par', ''],
  ['Pistão a gás – porta basculante', 'un', 'Armário superior com porta que abre para cima'],
  ['Perfil puxador de alumínio', 'm', 'Substitui o puxador comum'],
  ['Kit porta de correr (trilho + roldanas)', 'kit', 'Guarda-roupa de correr'],
  ['Tubo cabideiro + suportes', 'm', ''],
  ['Pé regulável / sapata', 'un', 'Base de armário inferior'],
  ['Suporte de prateleira (pino)', 'un', '4 por prateleira'],
  ['Suporte para armário aéreo', 'un', 'Fixação na parede'],
  ['Minifix / cavilha de montagem', 'un', ''],
  ['Fita LED + fonte', 'm', ''],
  ['Espelho', 'm²', ''],
  ['Vidro', 'm²', ''],
  ['Serviço de corte e fita (terceirizado)', 'chapa', 'Se cortar na loja/fornecedor'],
  ['Cola de contato, silicone, fita dupla face', 'kit', ''],
  ['Acessórios (aramado, sapateira, lixeira)', 'un', ''],
];

const S = { ui: { aba: 'orcar', orcVista: 'editor', orcFiltro: 'todos', busca: '', mes: hoje().slice(0, 7) } };
const salvar = (k) => DB.set(k, S[k]);

async function carregar() {
  await DB.open();
  for (const k of CHAVES) {
    const v = await DB.get(k);
    S[k] = v ?? JSON.parse(JSON.stringify(PADRAO[k]));
  }
  S.config = { ...PADRAO.config, ...S.config };
  migrarTipos();
  S.iaChave = (await DB.get('iaChave')) || '';
  S.draft = (await DB.get('rascunho')) || novoDraft();
  (S.draft.itens || []).forEach((it) => {
    if (it.unidade === 'm' && it.altBase == null) { const t = S.tipos.find((x) => x.id === it.tipoId); if (t) Object.assign(it, dimsTipo(t)); }
  });
}

function migrarTipos() {
  const antigos = { t1: ['900 alt × 350 prof, com fundo', 'Com fundo', 900, 350], t2: ['750 alt × 550 prof, sem fundo', 'Sem fundo', 750, 550], t3: ['', '', 750, 550] };
  let mudou = false;
  (S.tipos || []).forEach((t) => {
    const a = antigos[t.id];
    if (a && t.altura == null && t.prof == null) { t.altura = a[2]; t.prof = a[3]; if (t.desc === a[0]) t.desc = a[1]; mudou = true; }
  });
  if (mudou) salvar('tipos');
}

/* ======================= constantes ======================= */
const ETAPAS = ['Projeto', 'Compra de material', 'Corte e fita', 'Montagem na oficina', 'Instalação', 'Entregue'];
const CATEGORIAS = ['Cliente', 'Material (MDF)', 'Ferragens', 'Combustível', 'Ferramentas', 'Impostos/DAS', 'Outros'];
const ORIGENS = ['Instagram', 'Indicação', 'WhatsApp', 'Google', 'Passou na loja/obra', 'Cliente antigo', 'Outro'];
const UNID = { m: 'm (metro linear)', m2: 'm² (área)', un: 'unidade' };
const UNID_CURTA = { m: 'm', m2: 'm²', un: 'un' };
const CONTATO = { whats: '(16) 92000-5771', insta: '@melisplanejados_', cidade: 'Ribeirão Preto/SP', frase: 'Seu projeto, do seu jeito!' };
const STATUS = { enviado: 'Enviado', aprovado: 'Aprovado', perdido: 'Perdido' };

/* ======================= ícones ======================= */
const IC = {
  whats: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2zm0 18.2a8.2 8.2 0 0 1-4.2-1.1l-.3-.2-3 .8.8-2.9-.2-.3A8.2 8.2 0 1 1 12 20.2zm4.5-6.1c-.2-.1-1.5-.7-1.7-.8-.2-.1-.4-.1-.6.1l-.8 1c-.1.2-.3.2-.5.1a6.7 6.7 0 0 1-3.3-2.9c-.3-.4.3-.4.7-1.4.1-.2 0-.3 0-.4l-.8-1.8c-.2-.5-.4-.4-.6-.4h-.5a1 1 0 0 0-.7.3 3 3 0 0 0-.9 2.2 5.2 5.2 0 0 0 1.1 2.7 11.8 11.8 0 0 0 4.5 4c1.7.7 2.3.8 3.2.6.5-.1 1.5-.6 1.7-1.2.2-.6.2-1.1.1-1.2l-.5-.2z"/></svg>',
  copiar: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><rect x="9" y="9" width="12" height="12" rx="2"/><path d="M5 15V5a2 2 0 0 1 2-2h10"/></svg>',
  pdf: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6M9 15h6M9 18h4"/></svg>',
  salvar: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z"/><path d="M17 21v-8H7v8M7 3v5h8"/></svg>',
  novo: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg>',
  busca: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>',
  esq: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="m15 18-6-6 6-6"/></svg>',
  dir: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="m9 18 6-6-6-6"/></svg>',
  lixo: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6"/></svg>',
  editar: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/></svg>',
  ok: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6 9 17l-5-5"/></svg>',
  baixar: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M7 10l5 5 5-5M12 15V3"/></svg>',
  subir: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M17 8l-5-5-5 5M12 3v12"/></svg>',
  compart: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><path d="m8.6 13.5 6.8 4M15.4 6.5l-6.8 4"/></svg>',
};

/* ======================= campos (HTML) ======================= */
function campoNum(attrs, valor, { pre = '', suf = '', ph = '0' } = {}) {
  const inp = `<input class="inp num" type="text" inputmode="decimal" autocomplete="off" placeholder="${ph}" value="${esc(numCampo(valor))}" ${attrs}>`;
  if (pre) return `<div class="prefixo"><i>${pre}</i>${inp}</div>`;
  if (suf) return `<div class="sufixo">${inp}<i>${suf}</i></div>`;
  return inp;
}
const campoRS = (attrs, v, ph = '0,00') => campoNum(attrs, v, { pre: 'R$', ph });

/* ======================= modal / toast ======================= */
let toastTimer;
function toast(msg) {
  let t = $('.toast');
  if (!t) { t = document.createElement('div'); t.className = 'toast'; document.body.appendChild(t); }
  t.textContent = msg; t.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.remove(), 2600);
}
function abrirModal(html, aoMontar) {
  fecharModal();
  const f = document.createElement('div');
  f.className = 'modal-fundo';
  f.innerHTML = `<div class="modal" role="dialog" aria-modal="true">${html}</div>`;
  f.addEventListener('click', (e) => { if (e.target === f) fecharModal(); });
  document.body.appendChild(f);
  aoMontar && aoMontar($('.modal', f));
  return f;
}
function fecharModal() { $$('.modal-fundo').forEach((m) => m.remove()); }
/** Confirmação obrigatória antes de apagar. */
function confirmar(msg, { ok = 'Apagar', perigo = true, titulo = 'Tem certeza?' } = {}) {
  return new Promise((res) => {
    abrirModal(`<h3>${esc(titulo)}</h3><p class="msg">${msg}</p>
      <div class="btns b2"><button class="btn contorno" data-r="0">Cancelar</button>
      <button class="btn ${perigo ? 'perigo' : 'primario'}" data-r="1">${esc(ok)}</button></div>`, (m) => {
      m.addEventListener('click', (e) => {
        const b = e.target.closest('[data-r]');
        if (b) { fecharModal(); res(b.dataset.r === '1'); }
      });
    });
    $('.modal-fundo').addEventListener('click', (e) => { if (e.target.classList.contains('modal-fundo')) res(false); });
  });
}

/* ======================= navegação ======================= */
function irPara(aba) {
  S.ui.aba = aba;
  $$('.abas button').forEach((b) => b.classList.toggle('ativo', b.dataset.aba === aba));
  $$('.tela').forEach((t) => { t.hidden = t.id !== 'tela-' + aba; });
  render();
  window.scrollTo(0, 0);
}
function render() {
  ({ orcar: renderOrcar, clientes: renderClientes, producao: renderProducao, financeiro: renderFinanceiro, precos: renderPrecos })[S.ui.aba]();
}

/* =====================================================================
   ORÇAR
   ===================================================================== */
function novoDraft(cliente) {
  return {
    id: null, numero: null, modo: 'rapido',
    cliente: cliente?.nome || '', clienteId: cliente?.id || null,
    itens: [itemRapido()], frete: '',
    descricao: '', mats: [], dias: '', desloc: '', despesas: '',
    prazo: '', validade: '', obs: '', status: 'enviado', sujo: false,
  };
}
function itemRapido(tipo) {
  const t = tipo || S.tipos?.[0] || { id: '', nome: '', unidade: 'm', preco: 0, desc: '' };
  return { tipoId: t.id, nome: t.nome, desc: t.desc || '', unidade: t.unidade, preco: t.preco, medida: '', medida2: '', qtd: '1', ...dimsTipo(t) };
}
/** Altura/profundidade padrão do tipo (base do preço) já preenchidas no item. */
function dimsTipo(t) {
  const a = parseNum(t.altura), p = parseNum(t.prof);
  return { altBase: a, profBase: p, altura: a ? String(a) : '', prof: p ? String(p) : '' };
}
let rascTimer;
function salvarRascunho() { S.draft.sujo = true; clearTimeout(rascTimer); rascTimer = setTimeout(() => DB.set('rascunho', S.draft), 400); }

/** Todos os cálculos do orçamento. */
function calc(o, cfg = o.cfg || S.config) {
  const d = pct(cfg.desconto), parc = Math.max(1, parseNum(cfg.parcelas) || 10);
  const r = { modo: o.modo, parcelas: parc, descontoPct: parseNum(cfg.desconto) };
  if (o.modo === 'rapido') {
    r.linhas = (o.itens || []).map((it) => {
      const q = parseNum(it.qtd), preco = parseNum(it.preco);
      let fator = 1, medida = '', ajuste = 1, dims = '';
      if (it.unidade === 'm') {
        const mm = parseNum(it.medida); fator = mm / 1000; medida = mm ? `${num(mm, 0)} mm = ${num(fator, 3)} m` : '';
        const ab = parseNum(it.altBase), pb = parseNum(it.profBase);
        const alt = parseNum(it.altura) || ab, prof = parseNum(it.prof) || pb;
        if (ab && pb && alt && prof) ajuste = (alt + prof) / (ab + pb);
        if (alt && prof) dims = `alt. ${num(alt, 0)} × prof. ${num(prof, 0)} mm`;
      }
      else if (it.unidade === 'm2') { const a = parseNum(it.medida), b = parseNum(it.medida2); fator = (a / 1000) * (b / 1000); medida = a && b ? `${num(a, 0)} × ${num(b, 0)} mm = ${num(fator, 3)} m²` : ''; }
      const precoAj = preco * ajuste;
      return { nome: it.nome, desc: it.desc, unidade: it.unidade, preco, precoAj, ajuste, dims, qtd: q, fator, medida, total: precoAj * fator * q };
    });
    r.subtotal = r.linhas.reduce((s, l) => s + l.total, 0);
    r.frete = parseNum(o.frete);
    r.cartao = r.subtotal + r.frete;
  } else {
    r.material = (o.mats || []).reduce((s, m) => s + parseNum(m.qtd) * parseNum(m.preco), 0);
    r.dias = parseNum(o.dias);
    r.maoObra = r.dias * parseNum(cfg.dia);
    r.desloc = parseNum(o.desloc);
    r.despesas = parseNum(o.despesas);
    r.custo = r.material + r.maoObra + r.desloc + r.despesas;
    const taxa = pct(cfg.taxa), imp = pct(cfg.imposto), margem = pct(cfg.margem);
    const div = 1 - taxa - imp;
    r.divisorInvalido = div <= 0;
    r.cartao = div > 0 ? (r.custo * (1 + margem)) / div : 0;
    r.taxaValor = r.cartao * taxa;
    r.impostoValor = r.cartao * imp;
    r.lucroCartao = r.cartao * (1 - taxa - imp) - r.custo;
  }
  r.vista = r.cartao * (1 - d);
  r.parcela = r.cartao / parc;
  if (o.modo !== 'rapido') {
    const imp = pct(cfg.imposto);
    r.lucroVista = r.vista * (1 - imp) - r.custo;
    r.recebeVista = r.lucroVista + r.maoObra;
    r.antigo = r.material * 3;
    r.difAntigo = r.vista - r.antigo;
  }
  return r;
}

function renderOrcar() {
  const n = S.orcamentos.length;
  $('#tela-orcar').innerHTML = `
    <div class="seg escuro">
      <button data-act="orc-vista" data-v="editor" class="${S.ui.orcVista === 'editor' ? 'ativo' : ''}">Orçamento</button>
      <button data-act="orc-vista" data-v="salvos" class="${S.ui.orcVista === 'salvos' ? 'ativo' : ''}">Salvos (${n})</button>
    </div>
    <div id="orc-corpo"></div>`;
  S.ui.orcVista === 'editor' ? renderEditor() : renderSalvos();
}

function renderEditor() {
  const o = S.draft;
  const titulo = o.id ? `Orçamento nº ${numOrc(o.numero)}` : 'Novo orçamento';
  const cli = S.clientes.find((c) => c.id === o.clienteId);
  $('#orc-corpo').innerHTML = `
    <div class="card">
      <div class="card-cab"><h3>${titulo}</h3>${o.id ? `<span class="selo ${o.status}">${STATUS[o.status] || ''}</span>` : ''}</div>
      <label class="campo"><span>Cliente</span>
        <input class="inp" list="lista-clientes" data-f="cliente" value="${esc(o.cliente)}" placeholder="Nome do cliente" autocomplete="off">
        <datalist id="lista-clientes">${S.clientes.map((c) => `<option value="${esc(c.nome)}">`).join('')}</datalist>
      </label>
      <div class="dica" id="cli-info">${cli ? `Cliente cadastrado${cli.whats ? ' · ' + esc(cli.whats) : ''}${cli.bairro ? ' · ' + esc(cli.bairro) : ''}` : (o.cliente ? 'Cliente novo — será cadastrado ao salvar.' : '')}</div>
    </div>

    <div class="seg">
      <button data-act="modo" data-v="rapido" class="${o.modo === 'rapido' ? 'ativo' : ''}">Rápido (por medida)</button>
      <button data-act="modo" data-v="detalhado" class="${o.modo === 'detalhado' ? 'ativo' : ''}">Detalhado</button>
    </div>

    ${o.modo === 'rapido' ? editorRapido(o) : editorDetalhado(o)}

    <div class="destaque" id="destaque"></div>
    ${o.modo === 'detalhado' ? '<div class="card" id="resumo-det"></div>' : ''}

    <div class="card">
      <h3>Proposta</h3>
      <div class="grade g2">
        <label class="campo"><span>Prazo de entrega</span><input class="inp" data-f="prazo" value="${esc(o.prazo)}" placeholder="Ex.: 30 dias úteis"></label>
        <label class="campo"><span>Validade (dias)</span>${campoNum('data-f="validade"', o.validade, { ph: String(S.config.validade || 15) })}</label>
      </div>
      <label class="campo" style="margin-top:10px"><span>Observações</span><textarea class="inp" data-f="obs" placeholder="Ex.: Inclui instalação. Não inclui pedra/granito nem pontos elétricos.">${esc(o.obs)}</textarea></label>
    </div>

    <div class="btns">
      <button class="btn primario bloco" data-act="orc-salvar">${IC.salvar} Salvar orçamento</button>
      <div class="btns b2">
        <button class="btn verde" data-act="orc-whats">${IC.whats} WhatsApp</button>
        <button class="btn escuro" data-act="orc-pdf">${IC.pdf} Gerar PDF</button>
      </div>
      <button class="btn contorno bloco" data-act="orc-novo">${IC.novo} Novo orçamento</button>
    </div>`;
  atualizarTotais();
  if (o.modo === 'detalhado') renderIA();
}

function editorRapido(o) {
  const opts = (sel) => S.tipos.map((t) => `<option value="${t.id}" ${t.id === sel ? 'selected' : ''}>${esc(t.nome)}</option>`).join('');
  return `
    <div class="card">
      <h3>Móveis</h3>
      ${o.itens.map((it, i) => `
        <div class="item">
          <div class="item-topo">
            <label class="campo" style="margin:0;flex:1"><span>Tipo de móvel</span>
              <select class="inp" data-act-change="item-tipo" data-i="${i}">
                ${opts(it.tipoId)}
                ${S.tipos.some((t) => t.id === it.tipoId) ? '' : `<option value="${esc(it.tipoId)}" selected>${esc(it.nome)}</option>`}
              </select>
            </label>
          </div>
          ${it.desc ? `<div class="dica" style="margin:-2px 0 8px">${esc(it.desc)}</div>` : ''}
          <div class="grade ${it.unidade === 'm2' ? 'g2' : 'g2'}">
            ${it.unidade === 'm' ? `<label class="campo"><span>Comprimento (mm)</span>${campoNum(`data-i="${i}" data-k="medida"`, it.medida, { suf: 'mm', ph: 'Ex.: 2400' })}</label>
              <label class="campo"><span>Altura (mm)</span>${campoNum(`data-i="${i}" data-k="altura"`, it.altura, { suf: 'mm', ph: it.altBase ? String(it.altBase) : 'Ex.: 900' })}</label>
              <label class="campo"><span>Profundidade (mm)</span>${campoNum(`data-i="${i}" data-k="prof"`, it.prof, { suf: 'mm', ph: it.profBase ? String(it.profBase) : 'Ex.: 350' })}</label>` : ''}
            ${it.unidade === 'm2' ? `<label class="campo"><span>Largura (mm)</span>${campoNum(`data-i="${i}" data-k="medida"`, it.medida, { suf: 'mm' })}</label>
              <label class="campo"><span>Altura (mm)</span>${campoNum(`data-i="${i}" data-k="medida2"`, it.medida2, { suf: 'mm' })}</label>` : ''}
            <label class="campo"><span>Quantidade</span>${campoNum(`data-i="${i}" data-k="qtd"`, it.qtd, { ph: '1' })}</label>
            <label class="campo"><span>Preço tabela (R$/${UNID_CURTA[it.unidade]})</span>${campoRS(`data-i="${i}" data-k="preco"`, it.preco)}</label>
          </div>
          ${it.unidade === 'm' ? `<div class="dica" id="it-aj-${i}" style="margin-top:6px"></div>` : ''}
          <div class="item-total"><span id="it-med-${i}"></span><b id="it-tot-${i}"></b></div>
          <button class="btn peq perigo" style="margin-top:8px;width:100%" data-act="item-del" data-i="${i}">${IC.lixo} Remover este móvel</button>
        </div>`).join('')}
      <button class="btn contorno bloco" data-act="item-add">${IC.novo} Adicionar móvel</button>
      <label class="campo" style="margin:12px 0 0"><span>Deslocamento / frete</span>${campoRS('data-f="frete"', o.frete)}</label>
    </div>`;
}

function editorDetalhado(o) {
  const optMat = S.materiais.map((m) => `<option value="${m.id}">${esc(m.nome)} — ${brl(m.preco)}/${esc(m.unidade)}</option>`).join('');
  return `${iaCardHTML()}
    <div class="card">
      <label class="campo"><span>Descrição do serviço (aparece na proposta)</span>
        <textarea class="inp" data-f="descricao" style="min-height:64px" placeholder="Ex.: Guarda-roupa casal 2,40 m com 3 portas de correr e 4 gavetas">${esc(o.descricao)}</textarea>
      </label>
    </div>
    <div class="card">
      <h3>Materiais</h3>
      ${o.mats.length ? '' : '<div class="dica" style="margin-bottom:10px">Adicione os materiais da sua lista de preços. A quantidade aceita fração (ex.: 0,2 chapa).</div>'}
      ${o.mats.map((m, i) => `
        <div class="mat-linha">
          <div class="item-topo" style="margin-bottom:8px">
            <input class="inp" data-m="${i}" data-k="nome" value="${esc(m.nome)}" placeholder="Material">
            <button class="btn-x" data-act="mat-del" data-i="${i}" aria-label="Remover">×</button>
          </div>
          <div class="grade">
            <label class="campo"><span>Qtd (${esc(m.unidade || 'un')})</span>${campoNum(`data-m="${i}" data-k="qtd"`, m.qtd, { ph: '1' })}</label>
            <label class="campo"><span>Preço unitário</span>${campoRS(`data-m="${i}" data-k="preco"`, m.preco)}</label>
          </div>
          <div class="item-total"><span>Subtotal</span><b id="mat-tot-${i}"></b></div>
        </div>`).join('')}
      <select class="inp" data-act-change="mat-add" style="margin-bottom:8px">
        <option value="">＋ Adicionar material da lista…</option>${optMat}
      </select>
      <button class="btn contorno bloco" data-act="mat-avulso">${IC.novo} Item avulso</button>
      <details class="recolhe" style="margin-top:10px">
        <summary>Calculadora de chapas</summary>
        ${calcChapasHTML('det')}
      </details>
    </div>
    <div class="card">
      <h3>Mão de obra e despesas</h3>
      <div class="grade g2">
        <label class="campo"><span>Dias de trabalho</span>${campoNum('data-f="dias"', o.dias, { ph: '0' })}</label>
        <div class="campo"><span class="sub" style="font-weight:700;font-size:13px">Valor do seu dia</span><div style="min-height:46px;display:flex;align-items:center;font-weight:800">${brl(S.config.dia)}</div></div>
        <label class="campo"><span>Deslocamento</span>${campoRS('data-f="desloc"', o.desloc)}</label>
        <label class="campo"><span>Outras despesas</span>${campoRS('data-f="despesas"', o.despesas)}</label>
      </div>
    </div>`;
}

function atualizarTotais() {
  const o = S.draft; const r = calc(o, S.config);
  if (o.modo === 'rapido') {
    r.linhas.forEach((l, i) => {
      const a = $('#it-med-' + i), b = $('#it-tot-' + i);
      if (a) a.textContent = l.unidade === 'un' ? `${num(l.qtd)} un` : (l.medida ? `${l.medida}${l.qtd !== 1 ? ` × ${num(l.qtd)}` : ''}` : 'Digite a medida');
      if (b) b.textContent = brl(l.total);
      const aj = $('#it-aj-' + i), it = o.itens[i];
      if (aj) {
        if (!(parseNum(it.altBase) && parseNum(it.profBase))) aj.textContent = 'Este tipo não tem altura/profundidade padrão cadastrada (aba Preços), então o preço não é ajustado pelo tamanho.';
        else if (Math.abs(l.ajuste - 1) < 0.0005) aj.textContent = `Medida padrão (${num(it.altBase, 0)} × ${num(it.profBase, 0)} mm): ${brl(l.preco)}/m`;
        else aj.innerHTML = `Ajustado pelo tamanho: ${brl(l.preco)} × ${num(l.ajuste, 3)} = <b>${brl(l.precoAj)}/m</b> (padrão ${num(it.altBase, 0)} × ${num(it.profBase, 0)} mm)`;
      }
    });
  } else {
    o.mats.forEach((m, i) => { const b = $('#mat-tot-' + i); if (b) b.textContent = brl(parseNum(m.qtd) * parseNum(m.preco)); });
  }
  const dest = $('#destaque');
  if (dest) dest.innerHTML = `
    <div class="lbl">No cartão · ${r.parcelas}x sem juros</div>
    <div class="parcela">${r.parcelas}x ${brl(r.parcela)}</div>
    <div class="tot">Total no cartão: ${brl(r.cartao)}</div>
    <div class="vista">
      <div class="lbl">À vista · PIX ou dinheiro</div>
      <div class="lin"><div class="v">${brl(r.vista)}</div><div class="tot">${num(r.descontoPct)}% de desconto</div></div>
    </div>`;
  const res = $('#resumo-det');
  if (res) {
    const L = (a, b, cls = '') => `<div class="resumo-lin ${cls}"><span>${a}</span><b>${b}</b></div>`;
    res.innerHTML = `<h3>Composição</h3>
      ${L('Material', brl(r.material))}
      ${L(`Mão de obra (${num(r.dias)} dia${r.dias === 1 ? '' : 's'} × ${brl(S.config.dia)})`, brl(r.maoObra))}
      ${L('Deslocamento', brl(r.desloc))}
      ${L('Outras despesas', brl(r.despesas))}
      ${L('Custo total', brl(r.custo), 'forte')}
      ${L(`Margem ${num(S.config.margem)}% + taxa ${num(S.config.taxa)}%${parseNum(S.config.imposto) ? ` + imposto ${num(S.config.imposto)}%` : ''}`, brl(r.cartao - r.custo))}
      ${L('Preço no cartão', brl(r.cartao), 'forte')}
      ${L('Lucro se pagar à vista', `<span class="${r.lucroVista >= 0 ? 'pos' : 'neg'}">${brl(r.lucroVista)}</span>`, 'forte')}
      ${L('Lucro se pagar no cartão', brl(r.lucroCartao))}
      ${L('Você recebe à vista (seus dias + lucro)', brl(r.recebeVista))}
      ${r.divisorInvalido ? '<div class="dica" style="color:var(--vermelho)">Taxa + imposto chegam a 100% — ajuste na aba Preços.</div>' : ''}
      <div class="comparativo">
        <b>Comparação com o método antigo (material × 3)</b><br>
        Material × 3 = <b>${brl(r.antigo)}</b><br>
        Novo preço à vista = <b>${brl(r.vista)}</b><br>
        ${r.material > 0 ? (r.difAntigo >= 0 ? `O novo cálculo fica <b>${brl(r.difAntigo)} acima</b> do método antigo.` : `O novo cálculo fica <b>${brl(-r.difAntigo)} abaixo</b> do método antigo.`) : 'Adicione materiais para comparar.'}
      </div>`;
  }
  const info = $('#cli-info');
  if (info) {
    const cli = S.clientes.find((c) => c.id === o.clienteId);
    info.textContent = cli ? `Cliente cadastrado${cli.whats ? ' · ' + cli.whats : ''}${cli.bairro ? ' · ' + cli.bairro : ''}` : (o.cliente.trim() ? 'Cliente novo — será cadastrado ao salvar.' : '');
  }
}

/* calculadora de chapas */
function calcChapasHTML(ctx) {
  const c = S.config;
  const area = (parseNum(c.chapaL) / 1000) * (parseNum(c.chapaA) / 1000);
  const util = area * pct(c.aproveitamento);
  const chapas = S.materiais.filter((m) => m.unidade === 'chapa');
  return `<div class="dica" style="margin-bottom:8px">Chapa ${num(c.chapaL, 0)} × ${num(c.chapaA, 0)} mm = ${num(area)} m² · aproveitamento ${num(c.aproveitamento)}% = <b>${num(util)} m² úteis</b></div>
    <label class="campo"><span>Área das peças (m²)</span>${campoNum(`data-calc="${ctx}"`, '', { suf: 'm²', ph: 'Ex.: 7,5' })}</label>
    <div class="calc-res" id="calc-res-${ctx}">Digite a área para saber quantas chapas.</div>
    ${ctx === 'det' && chapas.length ? `<div class="grade" style="grid-template-columns:1fr auto;margin-top:10px;align-items:end">
      <label class="campo"><span>Material</span><select class="inp" id="calc-mat">${chapas.map((m) => `<option value="${m.id}">${esc(m.nome)}</option>`).join('')}</select></label>
      <button class="btn primario" data-act="calc-add">Adicionar</button></div>` : ''}`;
}
function calcularChapas(ctx, valor) {
  const c = S.config;
  const util = (parseNum(c.chapaL) / 1000) * (parseNum(c.chapaA) / 1000) * pct(c.aproveitamento);
  const area = parseNum(valor);
  const out = $('#calc-res-' + ctx);
  if (!out) return 0;
  if (!area || !util) { out.innerHTML = 'Digite a área para saber quantas chapas.'; return 0; }
  const ch = area / util;
  out.innerHTML = `<b>${num(ch)} chapas</b><br>Para comprar: <b>${Math.ceil(ch - 1e-9)} chapa${Math.ceil(ch - 1e-9) > 1 ? 's' : ''}</b>`;
  return Math.round(ch * 100) / 100;
}

/* lista de salvos */
function renderSalvos() {
  const f = S.ui.orcFiltro;
  const lista = S.orcamentos.filter((o) => f === 'todos' || o.status === f).sort((a, b) => (b.atualizado || '').localeCompare(a.atualizado || ''));
  const cont = (s) => S.orcamentos.filter((o) => s === 'todos' || o.status === s).length;
  $('#orc-corpo').innerHTML = `
    <div class="seg" style="overflow-x:auto">
      ${['todos', 'enviado', 'aprovado', 'perdido'].map((s) => `<button data-act="orc-filtro" data-v="${s}" class="${f === s ? 'ativo' : ''}">${s === 'todos' ? 'Todos' : STATUS[s]} (${cont(s)})</button>`).join('')}
    </div>
    ${lista.length ? lista.map((o) => {
      const r = calc(o);
      return `<div class="reg">
        <div class="reg-cab">
          <div><div class="nome">${esc(o.cliente || 'Sem cliente')}</div>
            <div class="meta">nº ${numOrc(o.numero)} · ${dataBR(o.data)} · ${o.modo === 'rapido' ? 'Rápido' : 'Detalhado'}</div></div>
          <div style="text-align:right"><div class="valor">${brl(r.vista)}</div><div class="meta">à vista</div></div>
        </div>
        <div class="meta" style="margin-top:6px">${esc(resumoOrc(o))}</div>
        <div class="meta">Cartão: ${r.parcelas}x ${brl(r.parcela)} (${brl(r.cartao)})</div>
        <div class="status-seg">
          ${Object.keys(STATUS).map((s) => `<button class="${s} ${o.status === s ? 'on' : ''}" data-act="orc-status" data-id="${o.id}" data-v="${s}">${STATUS[s]}</button>`).join('')}
        </div>
        <div class="linha-btns">
          <button class="btn peq" data-act="orc-abrir" data-id="${o.id}">${IC.editar} Abrir</button>
          <button class="btn peq" data-act="orc-pdf-id" data-id="${o.id}">${IC.pdf} PDF</button>
          <button class="btn peq" data-act="orc-whats-id" data-id="${o.id}">${IC.copiar} Texto</button>
          <button class="btn peq perigo icone" data-act="orc-del" data-id="${o.id}" aria-label="Apagar">${IC.lixo}</button>
        </div>
      </div>`;
    }).join('') : `<div class="lista-vazia">Nenhum orçamento ${f === 'todos' ? 'salvo ainda' : 'com essa situação'}.</div>`}`;
}
function resumoOrc(o) {
  if (o.modo === 'detalhado') return o.descricao || 'Projeto sob medida';
  return (o.itens || []).map((it) => it.nome).filter(Boolean).join(' + ') || 'Móveis planejados';
}

/* salvar orçamento */
async function salvarOrcamento() {
  const o = S.draft;
  const vazio = o.modo === 'rapido' ? calc(o, S.config).cartao <= 0 : calc(o, S.config).custo <= 0;
  if (vazio) { toast('Preencha as medidas ou materiais antes de salvar'); return null; }
  // cliente: vincula ou cadastra
  if (!o.clienteId && o.cliente.trim()) {
    const ex = S.clientes.find((c) => norm(c.nome) === norm(o.cliente));
    if (ex) o.clienteId = ex.id;
    else {
      const c = { id: uid(), nome: o.cliente.trim(), whats: '', bairro: '', endereco: '', origem: '', obs: '', criado: new Date().toISOString() };
      S.clientes.push(c); o.clienteId = c.id; await salvar('clientes');
    }
  }
  if (!o.id) { o.id = uid(); S.meta.seq = (S.meta.seq || 0) + 1; o.numero = S.meta.seq; o.data = hoje(); await salvar('meta'); }
  const cfg = { margem: S.config.margem, taxa: S.config.taxa, desconto: S.config.desconto, imposto: S.config.imposto, dia: S.config.dia, parcelas: S.config.parcelas };
  const copia = JSON.parse(JSON.stringify({ ...o, cfg, sujo: undefined, atualizado: new Date().toISOString() }));
  const r = calc(copia);
  copia.totais = { cartao: r.cartao, vista: r.vista, parcela: r.parcela };
  const i = S.orcamentos.findIndex((x) => x.id === o.id);
  if (i >= 0) S.orcamentos[i] = { ...S.orcamentos[i], ...copia }; else S.orcamentos.push(copia);
  await salvar('orcamentos');
  o.sujo = false; await DB.set('rascunho', o);
  // mantém produção sincronizada se já aprovado
  const p = S.producao.find((x) => x.orcId === o.id);
  if (p) { p.cliente = o.cliente; p.titulo = resumoOrc(o); p.valor = r.vista; await salvar('producao'); }
  toast(`Orçamento nº ${numOrc(o.numero)} salvo`);
  renderOrcar();
  return copia;
}

async function mudarStatus(id, st) {
  const o = S.orcamentos.find((x) => x.id === id);
  if (!o || o.status === st) return;
  o.status = st; o.atualizado = new Date().toISOString();
  if (S.draft.id === id) { S.draft.status = st; DB.set('rascunho', S.draft); }
  await salvar('orcamentos');
  if (st === 'aprovado') await aprovar(o);
  renderOrcar();
}
async function aprovar(o) {
  const r = calc(o);
  if (!S.producao.some((p) => p.orcId === o.id)) {
    S.producao.push({ id: uid(), orcId: o.id, numero: o.numero, titulo: resumoOrc(o), cliente: o.cliente, clienteId: o.clienteId, etapa: 0, entrega: '', nota: '', valor: r.vista, criado: new Date().toISOString() });
    await salvar('producao');
    toast('Aprovado! Enviado para a Produção');
  }
  // oferece lançar o valor a receber
  if (S.financeiro.some((f) => f.orcId === o.id)) return;
  abrirModal(`<h3>Lançar no Financeiro?</h3>
    <p class="msg">Registrar o valor do orçamento nº ${numOrc(o.numero)} (${esc(o.cliente || 'sem cliente')}) como <b>a receber</b>:</p>
    <div class="btns">
      <button class="btn primario" data-v="vista">À vista: ${brl(r.vista)}</button>
      <button class="btn escuro" data-v="cartao">Cartão: ${brl(r.cartao)}</button>
      <button class="btn contorno" data-v="">Agora não</button>
    </div>`, (m) => m.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-v]'); if (!b) return;
    fecharModal();
    if (!b.dataset.v) return;
    S.financeiro.push({ id: uid(), tipo: 'entrada', desc: `Orçamento nº ${numOrc(o.numero)} – ${o.cliente || 'Cliente'}`, valor: Math.round((b.dataset.v === 'vista' ? r.vista : r.cartao) * 100) / 100, data: hoje(), categoria: 'Cliente', pago: false, orcId: o.id });
    await salvar('financeiro');
    toast('Lançado como a receber');
  }));
}

/* texto para WhatsApp */
function textoWhats(o) {
  const r = calc(o);
  const L = [];
  L.push('*Melis Móveis Planejados*');
  L.push(`Orçamento${o.numero ? ' nº ' + numOrc(o.numero) : ''}${o.cliente ? ' – ' + o.cliente : ''}`);
  L.push('');
  if (o.modo === 'rapido') {
    r.linhas.forEach((l) => {
      const med = l.unidade === 'm' ? `${num(l.fator, 2)} m` : l.unidade === 'm2' ? `${num(l.fator, 2)} m²` : '';
      L.push(`• ${l.nome}${med ? ` – ${med}` : ''}${l.dims ? ` (${l.dims})` : ''}${l.qtd !== 1 ? ` (x${num(l.qtd)})` : ''}: ${brl(l.total)}`);
    });
    if (r.frete) L.push(`• Frete/deslocamento: ${brl(r.frete)}`);
  } else {
    L.push(`• ${o.descricao || 'Projeto de móveis planejados sob medida'}`);
  }
  L.push('');
  L.push(`💳 *Cartão:* ${r.parcelas}x de ${brl(r.parcela)} sem juros (total ${brl(r.cartao)})`);
  L.push(`💰 *À vista (PIX/dinheiro):* ${brl(r.vista)} (${num(r.descontoPct)}% de desconto)`);
  L.push('');
  if (o.prazo) L.push(`Prazo de entrega: ${o.prazo}`);
  L.push(`Validade da proposta: ${parseNum(o.validade) || S.config.validade || 15} dias`);
  if (o.obs) L.push(`Obs.: ${o.obs}`);
  L.push('');
  L.push(`✨ ${CONTATO.frase}`);
  L.push(`Instagram: ${CONTATO.insta}`);
  return L.join('\n');
}
async function copiarTexto(t) {
  try { await navigator.clipboard.writeText(t); }
  catch (e) {
    const ta = document.createElement('textarea'); ta.value = t; ta.style.position = 'fixed'; ta.style.opacity = '0';
    document.body.appendChild(ta); ta.select(); try { document.execCommand('copy'); } catch (e2) {} ta.remove();
  }
  toast('Texto copiado! Cole no WhatsApp');
}

/* PDF da proposta */
let jspdfPromise;
function carregarJsPDF() {
  if (window.jspdf) return Promise.resolve();
  jspdfPromise = jspdfPromise || new Promise((res, rej) => {
    const s = document.createElement('script'); s.src = 'js/jspdf.umd.min.js'; s.onload = res; s.onerror = rej; document.head.appendChild(s);
  });
  return jspdfPromise;
}
async function gerarPDF(o) {
  try { await carregarJsPDF(); } catch (e) { toast('Não foi possível carregar o gerador de PDF'); return; }
  const { jsPDF } = window.jspdf;
  const r = calc(o);
  const doc = new jsPDF({ unit: 'mm', format: 'a4' });
  const W = 210, M = 15, PRETO = [20, 18, 17], COBRE = [184, 115, 82], ROSE = [217, 162, 138], AREIA = [236, 224, 210], CINZA = [110, 98, 90];
  const cor = (c) => doc.setTextColor(...c);
  const fonte = (estilo, tam) => { doc.setFont('helvetica', estilo); doc.setFontSize(tam); };
  const cli = S.clientes.find((c) => c.id === o.clienteId);

  // cabeçalho
  doc.setFillColor(...PRETO); doc.rect(0, 0, W, 40, 'F');
  doc.setFillColor(36, 31, 28); doc.roundedRect(M, 10, 20, 20, 3, 3, 'F');
  fonte('bold', 20); cor(COBRE); doc.text('M', M + 10, 23.5, { align: 'center' });
  fonte('bold', 20); cor([255, 255, 255]); doc.text('Melis', M + 26, 20);
  fonte('bold', 8.5); cor(ROSE); doc.text('MÓVEIS PLANEJADOS', M + 26, 27, { charSpace: 0.8 });
  fonte('bold', 8); doc.text('PROPOSTA COMERCIAL', W - M, 16, { align: 'right', charSpace: 0.5 });
  fonte('bold', 14); cor([255, 255, 255]); doc.text(o.numero ? `Nº ${numOrc(o.numero)}` : 'Orçamento', W - M, 23.5, { align: 'right' });
  fonte('normal', 9); cor([210, 200, 192]); doc.text(dataBR(o.data || hoje()), W - M, 30, { align: 'right' });

  let y = 52;
  fonte('bold', 8); cor(COBRE); doc.text('CLIENTE', M, y, { charSpace: 0.5 });
  y += 6; fonte('bold', 13); cor(PRETO); doc.text(o.cliente || '—', M, y);
  const metaCli = [cli?.endereco, cli?.bairro, cli?.whats ? 'WhatsApp ' + cli.whats : ''].filter(Boolean).join('  ·  ');
  if (metaCli) { y += 5.5; fonte('normal', 9.5); cor(CINZA); doc.text(doc.splitTextToSize(metaCli, W - 2 * M), M, y); }
  y += 10;

  // tabela de itens
  const cols = { desc: M + 3, med: 120, qtd: 157, val: W - M - 3 };
  const novaPagina = () => { doc.addPage(); y = 20; };
  doc.setFillColor(...AREIA); doc.rect(M, y, W - 2 * M, 9, 'F');
  fonte('bold', 8.5); cor([91, 58, 41]);
  doc.text('DESCRIÇÃO', cols.desc, y + 6); doc.text('MEDIDA', cols.med, y + 6); doc.text('QTD', cols.qtd, y + 6, { align: 'center' }); doc.text('VALOR', cols.val, y + 6, { align: 'right' });
  y += 9;
  const linhaTab = (titulo, sub, med, qtd, val) => {
    fonte('bold', 10);
    const t = doc.splitTextToSize(titulo, 98);
    fonte('normal', 8.5);
    const s = sub ? doc.splitTextToSize(sub, 98) : [];
    const h = Math.max(10, 5 + t.length * 4.6 + s.length * 3.8 + 2);
    if (y + h > 250) novaPagina();
    fonte('bold', 10); cor(PRETO); doc.text(t, cols.desc, y + 6);
    if (s.length) { fonte('normal', 8.5); cor(CINZA); doc.text(s, cols.desc, y + 6 + t.length * 4.6); }
    fonte('normal', 9.5); cor(PRETO);
    if (med) doc.text(med, cols.med, y + 6);
    if (qtd) doc.text(qtd, cols.qtd, y + 6, { align: 'center' });
    fonte('bold', 10); doc.text(val, cols.val, y + 6, { align: 'right' });
    y += h;
    doc.setDrawColor(...AREIA); doc.setLineWidth(0.3); doc.line(M, y, W - M, y);
  };
  if (o.modo === 'rapido') {
    r.linhas.forEach((l) => {
      const med = l.unidade === 'm' ? `${num(l.fator, 3)} m` : l.unidade === 'm2' ? `${num(l.fator, 3)} m²` : '-';
      linhaTab(l.nome || 'Móvel', [l.dims, l.desc].filter(Boolean).join(' · '), med, num(l.qtd), brl(l.total));
    });
    if (r.frete) linhaTab('Frete / deslocamento', '', '', '', brl(r.frete));
  } else {
    linhaTab(o.descricao || 'Projeto de móveis planejados sob medida', 'Material, fabricação e instalação', '-', '1', brl(r.cartao));
  }
  y += 8;

  // caixas de pagamento
  if (y + 32 > 250) novaPagina();
  const bw = (W - 2 * M - 5) / 2;
  doc.setFillColor(...PRETO); doc.roundedRect(M, y, bw, 28, 3, 3, 'F');
  fonte('bold', 7.5); cor(ROSE); doc.text(`NO CARTÃO · ${r.parcelas}X SEM JUROS`, M + 5, y + 7, { charSpace: 0.4 });
  fonte('bold', 16); cor([255, 255, 255]); doc.text(`${r.parcelas}x ${brl(r.parcela)}`, M + 5, y + 16);
  fonte('normal', 8.5); cor([210, 200, 192]); doc.text(`Total ${brl(r.cartao)}`, M + 5, y + 23);
  doc.setFillColor(...COBRE); doc.roundedRect(M + bw + 5, y, bw, 28, 3, 3, 'F');
  fonte('bold', 7.5); cor([255, 255, 255]); doc.text('À VISTA · PIX OU DINHEIRO', M + bw + 10, y + 7, { charSpace: 0.4 });
  fonte('bold', 16); doc.text(brl(r.vista), M + bw + 10, y + 16);
  fonte('normal', 8.5); doc.text(`${num(r.descontoPct)}% de desconto`, M + bw + 10, y + 23);
  y += 38;

  const secao = (tit, linhas) => {
    fonte('normal', 9.5);
    const txt = doc.splitTextToSize(linhas.join('\n'), W - 2 * M);
    if (y + 8 + txt.length * 4.6 > 252) novaPagina();
    fonte('bold', 8); cor(COBRE); doc.text(tit, M, y, { charSpace: 0.5 });
    y += 5.5; fonte('normal', 9.5); cor(PRETO); doc.text(txt, M, y);
    y += txt.length * 4.4 + 6;
  };
  secao('FORMAS DE PAGAMENTO', [
    `- Cartão de crédito: em até ${r.parcelas}x de ${brl(r.parcela)} sem juros (total ${brl(r.cartao)}).`,
    `- À vista no PIX ou dinheiro: ${brl(r.vista)}, com ${num(r.descontoPct)}% de desconto.`,
  ]);
  const validade = parseNum(o.validade) || S.config.validade || 15;
  secao('PRAZO E VALIDADE', [
    o.prazo ? `Prazo de entrega: ${o.prazo}.` : 'Prazo de entrega: a combinar na aprovação do projeto.',
    `Proposta válida por ${validade} dias a partir de ${dataBR(o.data || hoje())}.`,
  ]);
  if (o.obs) secao('OBSERVAÇÕES', [o.obs]);

  // rodapé em todas as páginas
  const total = doc.getNumberOfPages();
  for (let p = 1; p <= total; p++) {
    doc.setPage(p);
    doc.setFillColor(...PRETO); doc.rect(0, 270, W, 27, 'F');
    doc.setFillColor(...COBRE); doc.rect(0, 270, W, 1.2, 'F');
    fonte('bolditalic', 13); cor(COBRE); doc.text(CONTATO.frase, W / 2, 280, { align: 'center' });
    fonte('normal', 9); cor([235, 228, 222]);
    doc.text(`WhatsApp ${CONTATO.whats}   ·   Instagram ${CONTATO.insta}   ·   ${CONTATO.cidade}`, W / 2, 288, { align: 'center' });
    fonte('bold', 8); cor(ROSE); doc.text('Melis Móveis Planejados', W / 2, 293.5, { align: 'center' });
  }

  const nomeArq = `Proposta-Melis-${o.numero ? numOrc(o.numero) : 'rascunho'}${o.cliente ? '-' + norm(o.cliente).replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') : ''}.pdf`;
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
function baixarBlob(blob, nome) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a'); a.href = url; a.download = nome; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

/* =====================================================================
   CLIENTES
   ===================================================================== */
function renderClientes() {
  $('#tela-clientes').innerHTML = `
    <div class="card-cab"><h2 class="titulo" style="margin:0">Clientes</h2>
      <button class="btn primario peq" data-act="cli-novo">${IC.novo} Novo</button></div>
    <div class="busca">${IC.busca}<input class="inp" id="cli-busca" type="search" placeholder="Buscar nome, bairro, WhatsApp…" value="${esc(S.ui.busca)}"></div>
    <div id="cli-lista"></div>`;
  renderClientesLista();
}
function linkWhats(w) {
  let d = String(w || '').replace(/\D/g, '');
  if (!d) return '';
  if (!(d.startsWith('55') && d.length >= 12)) d = '55' + d;
  return 'https://wa.me/' + d;
}
function renderClientesLista() {
  const q = norm(S.ui.busca);
  const lista = S.clientes
    .filter((c) => !q || norm([c.nome, c.bairro, c.whats, c.endereco, c.obs, c.origem].join(' ')).includes(q) || String(c.whats || '').replace(/\D/g, '').includes(q.replace(/\D/g, '') || '§'))
    .sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
  $('#cli-lista').innerHTML = lista.length ? lista.map((c) => {
    const n = S.orcamentos.filter((o) => o.clienteId === c.id).length;
    const wa = linkWhats(c.whats);
    return `<div class="reg">
      <div class="reg-cab">
        <div style="min-width:0"><div class="nome">${esc(c.nome)}</div>
          <div class="meta">${[c.whats, c.bairro].filter(Boolean).map(esc).join(' · ') || 'Sem contato'}</div>
          ${c.endereco ? `<div class="meta">${esc(c.endereco)}</div>` : ''}
          ${c.origem || c.obs ? `<div class="meta">${c.origem ? `<span class="selo cobre">${esc(c.origem)}</span> ` : ''}${esc(c.obs || '')}</div>` : ''}
        </div>
        <span class="selo">${n} orçamento${n === 1 ? '' : 's'}</span>
      </div>
      <div class="linha-btns">
        ${wa ? `<a class="btn peq verde" href="${wa}" target="_blank" rel="noopener">${IC.whats} WhatsApp</a>` : ''}
        <button class="btn peq primario" data-act="cli-orcar" data-id="${c.id}">${IC.novo} Orçar</button>
        <button class="btn peq icone" data-act="cli-editar" data-id="${c.id}" aria-label="Editar">${IC.editar}</button>
        <button class="btn peq perigo icone" data-act="cli-del" data-id="${c.id}" aria-label="Apagar">${IC.lixo}</button>
      </div>
    </div>`;
  }).join('') : `<div class="lista-vazia">${S.clientes.length ? 'Nenhum cliente encontrado.' : 'Nenhum cliente cadastrado ainda.<br>Toque em <b>Novo</b> para adicionar.'}</div>`;
}
function formCliente(c) {
  const novo = !c; c = c || {};
  abrirModal(`<h3>${novo ? 'Novo cliente' : 'Editar cliente'}</h3>
    <label class="campo"><span>Nome *</span><input class="inp" name="nome" value="${esc(c.nome)}" autocomplete="off"></label>
    <label class="campo"><span>WhatsApp</span><input class="inp" name="whats" type="tel" inputmode="tel" placeholder="(16) 99999-9999" value="${esc(c.whats)}"></label>
    <div class="grade g2">
      <label class="campo"><span>Bairro</span><input class="inp" name="bairro" value="${esc(c.bairro)}"></label>
      <label class="campo"><span>Como chegou</span><select class="inp" name="origem"><option value="">—</option>${ORIGENS.map((x) => `<option ${c.origem === x ? 'selected' : ''}>${x}</option>`).join('')}</select></label>
    </div>
    <label class="campo" style="margin-top:10px"><span>Endereço</span><input class="inp" name="endereco" value="${esc(c.endereco)}"></label>
    <label class="campo"><span>Observação</span><textarea class="inp" name="obs" placeholder="Ex.: indicação da Maria, quer cozinha em L">${esc(c.obs)}</textarea></label>
    <div class="btns b2"><button class="btn contorno" data-x="cancelar">Cancelar</button><button class="btn primario" data-x="ok">Salvar</button></div>`, (m) => {
    m.addEventListener('click', async (e) => {
      const b = e.target.closest('[data-x]'); if (!b) return;
      if (b.dataset.x === 'cancelar') return fecharModal();
      const v = Object.fromEntries($$('[name]', m).map((i) => [i.name, i.value.trim()]));
      if (!v.nome) { toast('Digite o nome do cliente'); return; }
      if (novo) S.clientes.push({ id: uid(), ...v, criado: new Date().toISOString() });
      else Object.assign(c, v);
      await salvar('clientes');
      if (!novo) { // atualiza nome em orçamentos
        S.orcamentos.forEach((o) => { if (o.clienteId === c.id) o.cliente = c.nome; });
        S.producao.forEach((p) => { if (p.clienteId === c.id) p.cliente = c.nome; });
        if (S.draft.clienteId === c.id) S.draft.cliente = c.nome;
        await salvar('orcamentos'); await salvar('producao');
      }
      fecharModal(); toast('Cliente salvo'); render();
    });
    setTimeout(() => $('[name=nome]', m).focus(), 50);
  });
}

/* =====================================================================
   PRODUÇÃO
   ===================================================================== */
function renderProducao() {
  const lista = [...S.producao].sort((a, b) => {
    const ea = a.etapa >= 5, eb = b.etapa >= 5;
    if (ea !== eb) return ea ? 1 : -1;
    if (!a.entrega !== !b.entrega) return a.entrega ? -1 : 1;
    return (a.entrega || '').localeCompare(b.entrega || '') || (a.criado || '').localeCompare(b.criado || '');
  });
  const ativos = S.producao.filter((p) => p.etapa < 5).length;
  $('#tela-producao').innerHTML = `
    <div class="card-cab"><div><h2 class="titulo" style="margin:0">Produção</h2><div class="sub">${ativos} serviço${ativos === 1 ? '' : 's'} em andamento</div></div>
      <button class="btn primario peq" data-act="prod-novo">${IC.novo} Serviço</button></div>
    ${lista.length ? lista.map((p) => {
      const entregue = p.etapa >= 5;
      const atrasado = !entregue && p.entrega && p.entrega < hoje();
      return `<div class="reg ${entregue ? 'entregue' : ''}">
        <div class="reg-cab">
          <div style="min-width:0"><div class="nome">${esc(p.cliente || 'Sem cliente')}</div>
            <div class="meta">${esc(p.titulo || '')}${p.numero ? ` · nº ${numOrc(p.numero)}` : ''}</div></div>
          ${p.valor ? `<div class="valor">${brl(p.valor)}</div>` : ''}
        </div>
        <div class="etapas">${ETAPAS.map((_, i) => `<span class="${i < p.etapa ? 'feito' : i === p.etapa ? 'atual' : ''}"></span>`).join('')}</div>
        <div class="etapa-nome">${entregue ? '✓ Entregue' : `Etapa ${p.etapa + 1} de 6 · ${ETAPAS[p.etapa]}`}</div>
        ${!entregue ? `<div class="meta">Próxima: ${ETAPAS[p.etapa + 1]}</div>` : ''}
        <label class="campo" style="margin-top:12px"><span>Entrega / montagem ${atrasado ? '<span class="atrasado">· atrasado</span>' : ''}</span>
          <input class="inp" type="date" data-prod="${p.id}" data-k="entrega" value="${esc(p.entrega)}"></label>
        <label class="campo"><span>Anotação</span><textarea class="inp" data-prod="${p.id}" data-k="nota" style="min-height:56px" placeholder="Ex.: falta comprar puxador; cliente pediu mudar cor">${esc(p.nota)}</textarea></label>
        <div class="linha-btns" style="margin-top:0">
          <button class="btn peq" data-act="prod-voltar" data-id="${p.id}" ${p.etapa <= 0 ? 'disabled style="opacity:.4"' : ''}>${IC.esq} Voltar etapa</button>
          <button class="btn peq primario" data-act="prod-avancar" data-id="${p.id}" ${entregue ? 'disabled style="opacity:.4"' : ''}>Avançar ${IC.dir}</button>
          <button class="btn peq perigo icone" data-act="prod-del" data-id="${p.id}" aria-label="Apagar">${IC.lixo}</button>
        </div>
      </div>`;
    }).join('') : '<div class="lista-vazia">Nenhum serviço em produção.<br>Ao marcar um orçamento como <b>Aprovado</b>, ele aparece aqui automaticamente.</div>'}`;
}
function formProducao() {
  abrirModal(`<h3>Novo serviço</h3>
    <label class="campo"><span>Cliente</span><input class="inp" name="cliente" list="lista-cli-prod" autocomplete="off">
      <datalist id="lista-cli-prod">${S.clientes.map((c) => `<option value="${esc(c.nome)}">`).join('')}</datalist></label>
    <label class="campo"><span>Serviço</span><input class="inp" name="titulo" placeholder="Ex.: Cozinha completa"></label>
    <div class="grade g2">
      <label class="campo"><span>Valor</span>${campoRS('name="valor"', '')}</label>
      <label class="campo"><span>Entrega</span><input class="inp" type="date" name="entrega"></label>
    </div>
    <div class="btns b2" style="margin-top:12px"><button class="btn contorno" data-x="0">Cancelar</button><button class="btn primario" data-x="1">Adicionar</button></div>`, (m) => {
    m.addEventListener('click', async (e) => {
      const b = e.target.closest('[data-x]'); if (!b) return;
      if (b.dataset.x === '0') return fecharModal();
      const v = Object.fromEntries($$('[name]', m).map((i) => [i.name, i.value.trim()]));
      if (!v.cliente && !v.titulo) { toast('Preencha o cliente ou o serviço'); return; }
      const cli = S.clientes.find((c) => norm(c.nome) === norm(v.cliente));
      S.producao.push({ id: uid(), orcId: null, titulo: v.titulo, cliente: v.cliente, clienteId: cli?.id || null, etapa: 0, entrega: v.entrega, nota: '', valor: parseNum(v.valor), criado: new Date().toISOString() });
      await salvar('producao'); fecharModal(); renderProducao();
    });
  });
}

/* =====================================================================
   FINANCEIRO
   ===================================================================== */
function renderFinanceiro() {
  const mes = S.ui.mes;
  const [y, m] = mes.split('-').map(Number);
  let nomeMes = new Date(y, m - 1, 1).toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' });
  nomeMes = nomeMes.charAt(0).toUpperCase() + nomeMes.slice(1);
  const lanc = S.financeiro.map((f, i) => [f, i]).filter(([f]) => (f.data || '').startsWith(mes)).sort((a, b) => (b[0].data || '').localeCompare(a[0].data || '') || b[1] - a[1]).map(([f]) => f);
  const soma = (fn) => lanc.filter(fn).reduce((s, f) => s + parseNum(f.valor), 0);
  const recebido = soma((f) => f.tipo === 'entrada' && f.pago);
  const pago = soma((f) => f.tipo === 'saida' && f.pago);
  const aReceber = soma((f) => f.tipo === 'entrada' && !f.pago);
  const aPagar = soma((f) => f.tipo === 'saida' && !f.pago);
  const saldo = recebido - pago;
  $('#tela-financeiro').innerHTML = `
    <div class="card-cab"><h2 class="titulo" style="margin:0">Financeiro</h2>
      <button class="btn primario peq" data-act="fin-novo">${IC.novo} Lançamento</button></div>
    <div class="mes-nav">
      <button class="btn icone" data-act="fin-mes" data-v="-1" aria-label="Mês anterior">${IC.esq}</button>
      <div class="mes">${esc(nomeMes)}</div>
      <button class="btn icone" data-act="fin-mes" data-v="1" aria-label="Próximo mês">${IC.dir}</button>
    </div>
    <div class="resumo-fin">
      <div class="kpi saldo"><div class="k">Saldo do mês (recebido − pago)</div><div class="v ${saldo >= 0 ? 'entrada' : 'saida'}">${brl(saldo)}</div></div>
      <div class="kpi"><div class="k">Recebido</div><div class="v entrada">${brl(recebido)}</div></div>
      <div class="kpi"><div class="k">Pago</div><div class="v saida">${brl(pago)}</div></div>
      <div class="kpi"><div class="k">A receber</div><div class="v">${brl(aReceber)}</div></div>
      <div class="kpi"><div class="k">A pagar</div><div class="v">${brl(aPagar)}</div></div>
    </div>
    ${lanc.length ? lanc.map((f) => {
      const ent = f.tipo === 'entrada';
      const sit = ent ? (f.pago ? 'Recebido' : 'A receber') : (f.pago ? 'Pago' : 'A pagar');
      return `<div class="reg lanc">
        <div class="reg-cab">
          <div style="min-width:0"><div class="nome">${esc(f.desc || (ent ? 'Entrada' : 'Saída'))}</div>
            <div class="meta">${esc(f.categoria || '')} · ${dataBR(f.data)}</div></div>
          <div style="text-align:right"><div class="valor ${ent ? 'entrada' : 'saida'}">${ent ? '+' : '−'} ${brl(f.valor)}</div>
            <span class="selo ${f.pago ? 'aprovado' : 'cobre'}">${sit}</span></div>
        </div>
        <div class="linha-btns">
          ${f.pago ? `<button class="btn peq contorno" data-act="fin-pago" data-id="${f.id}">Desfazer</button>`
                   : `<button class="btn peq verde" data-act="fin-pago" data-id="${f.id}">${IC.ok} Marcar ${ent ? 'recebido' : 'pago'}</button>`}
          <button class="btn peq icone" data-act="fin-editar" data-id="${f.id}" aria-label="Editar">${IC.editar}</button>
          <button class="btn peq perigo icone" data-act="fin-del" data-id="${f.id}" aria-label="Apagar">${IC.lixo}</button>
        </div>
      </div>`;
    }).join('') : '<div class="lista-vazia">Nenhum lançamento neste mês.</div>'}`;
}
function formFinanceiro(f) {
  const novo = !f;
  f = f || { tipo: 'entrada', desc: '', valor: '', data: S.ui.mes === hoje().slice(0, 7) ? hoje() : S.ui.mes + '-01', categoria: 'Cliente', pago: false };
  let tipo = f.tipo;
  abrirModal(`<h3>${novo ? 'Novo lançamento' : 'Editar lançamento'}</h3>
    <div class="seg escuro" id="fin-tipo">
      <button data-t="entrada" class="${tipo === 'entrada' ? 'ativo' : ''}">Entrada</button>
      <button data-t="saida" class="${tipo === 'saida' ? 'ativo' : ''}">Saída</button>
    </div>
    <label class="campo"><span>Descrição</span><input class="inp" name="desc" value="${esc(f.desc)}" placeholder="Ex.: Sinal cozinha Ana / Compra MDF Leo Madeiras"></label>
    <div class="grade g2">
      <label class="campo"><span>Valor</span>${campoRS('name="valor"', f.valor)}</label>
      <label class="campo"><span>Data</span><input class="inp" type="date" name="data" value="${esc(f.data)}"></label>
    </div>
    <label class="campo" style="margin-top:10px"><span>Categoria</span><select class="inp" name="categoria">${CATEGORIAS.map((c) => `<option ${f.categoria === c ? 'selected' : ''}>${c}</option>`).join('')}</select></label>
    <label class="check"><input type="checkbox" name="pago" ${f.pago ? 'checked' : ''}> <span id="lbl-pago">${tipo === 'entrada' ? 'Já recebido' : 'Já pago'}</span></label>
    <div class="btns b2" style="margin-top:8px"><button class="btn contorno" data-x="0">Cancelar</button><button class="btn primario" data-x="1">Salvar</button></div>`, (m) => {
    m.addEventListener('click', async (e) => {
      const t = e.target.closest('[data-t]');
      if (t) {
        tipo = t.dataset.t;
        $$('#fin-tipo button', m).forEach((b) => b.classList.toggle('ativo', b === t));
        $('#lbl-pago', m).textContent = tipo === 'entrada' ? 'Já recebido' : 'Já pago';
        const cat = $('[name=categoria]', m);
        if (tipo === 'saida' && cat.value === 'Cliente') cat.value = 'Material (MDF)';
        if (tipo === 'entrada' && cat.value !== 'Cliente') cat.value = 'Cliente';
        return;
      }
      const b = e.target.closest('[data-x]'); if (!b) return;
      if (b.dataset.x === '0') return fecharModal();
      const valor = parseNum($('[name=valor]', m).value);
      if (!valor) { toast('Digite o valor'); return; }
      const dados = { tipo, desc: $('[name=desc]', m).value.trim(), valor, data: $('[name=data]', m).value || hoje(), categoria: $('[name=categoria]', m).value, pago: $('[name=pago]', m).checked };
      if (novo) S.financeiro.push({ id: uid(), ...dados }); else Object.assign(f, dados);
      await salvar('financeiro');
      S.ui.mes = dados.data.slice(0, 7);
      fecharModal(); toast('Lançamento salvo'); renderFinanceiro();
    });
  });
}

/* =====================================================================
   PREÇOS
   ===================================================================== */
function renderPrecos() {
  const c = S.config;
  const cfgCampo = (k, rotulo, opt) => `<label class="campo"><span>${rotulo}</span>${campoNum(`data-cfg="${k}"`, c[k], opt)}</label>`;
  $('#tela-precos').innerHTML = `
    <h2 class="titulo">Preços e regras</h2>
    <div class="card">
      <h3>Regras de cálculo</h3>
      <div class="grade g2">
        ${cfgCampo('margem', 'Margem de lucro', { suf: '%' })}
        ${cfgCampo('taxa', `Taxa maquininha ${num(c.parcelas)}x`, { suf: '%' })}
        ${cfgCampo('desconto', 'Desconto à vista', { suf: '%' })}
        ${cfgCampo('imposto', 'Imposto', { suf: '%' })}
        ${cfgCampo('dia', 'Valor do seu dia', { pre: 'R$' })}
        ${cfgCampo('parcelas', 'Parcelas sem juros', { suf: 'x' })}
        ${cfgCampo('validade', 'Validade da proposta', { suf: 'dias' })}
      </div>
      <div class="dica" style="margin-top:8px">MEI: imposto 0% (o DAS fixo entra no Financeiro). Cartão = custo × (1 + margem) ÷ (1 − taxa − imposto). À vista = cartão × (1 − desconto).</div>
    </div>

    <div class="card">
      <div class="card-cab"><h3>Preço por medida (orçamento rápido)</h3></div>
      <div class="dica" style="margin:-4px 0 10px">Adicione guarda-roupa, closet, painel etc. com unidade m, m² ou unidade.</div>
      ${S.tipos.map((t) => `
        <div class="edit-linha">
          <div class="topo-linha">
            <input class="inp" data-tipo="${t.id}" data-k="nome" value="${esc(t.nome)}" placeholder="Nome do móvel">
            <button class="btn-x" data-act="tipo-del" data-id="${t.id}" aria-label="Apagar">×</button>
          </div>
          <input class="inp" data-tipo="${t.id}" data-k="desc" value="${esc(t.desc)}" placeholder="Detalhes (ex.: 900 alt × 350 prof)" style="margin-bottom:8px;font-size:14px;min-height:44px">
          <div class="grade">
            <label class="campo"><span>Unidade</span><select class="inp" data-tipo="${t.id}" data-k="unidade">${Object.keys(UNID).map((u) => `<option value="${u}" ${t.unidade === u ? 'selected' : ''}>${UNID[u]}</option>`).join('')}</select></label>
            <label class="campo"><span>Preço (R$/${UNID_CURTA[t.unidade]})</span>${campoRS(`data-tipo="${t.id}" data-k="preco"`, t.preco)}</label>
            ${t.unidade === 'm' ? `<label class="campo"><span>Altura padrão</span>${campoNum(`data-tipo="${t.id}" data-k="altura"`, t.altura ?? '', { suf: 'mm', ph: 'Ex.: 900' })}</label>
            <label class="campo"><span>Profundidade padrão</span>${campoNum(`data-tipo="${t.id}" data-k="prof"`, t.prof ?? '', { suf: 'mm', ph: 'Ex.: 350' })}</label>` : ''}
          </div>
        </div>`).join('')}
      <div class="dica" style="margin-bottom:10px">O preço vale para a altura e a profundidade padrão. No orçamento, se mudar o tamanho, o preço por metro muda na proporção de (altura + profundidade). Ex.: superior de 700 × 350 = (700+350) ÷ (900+350) = 0,84 × R$ 1.085 = R$ 911,40/m.</div>
      <button class="btn contorno bloco" data-act="tipo-add">${IC.novo} Adicionar tipo de móvel</button>
    </div>

    <div class="card">
      <h3>Materiais (orçamento detalhado)</h3>
      <div class="dica" style="margin:-4px 0 8px">Altere o preço direto na frente de cada item. Toque no nome para editar ou apagar.</div>
      <div class="mat-lista">
      ${S.materiais.map((m) => `
        <div class="mat-item">
          <button class="mat-info" data-act="matp-editar" data-id="${m.id}">
            <span class="mat-nome">${esc(m.nome)}</span>
            <span class="mat-sub">por ${esc(m.unidade || 'un')}${m.obs ? ' · ' + esc(m.obs) : ''}</span>
          </button>
          <div class="prefixo mat-preco"><i>R$</i><input class="inp num ${parseNum(m.preco) ? '' : 'vazio'}" type="text" inputmode="decimal" autocomplete="off" placeholder="0,00" value="${esc(parseNum(m.preco) ? precoCampo(m.preco) : '')}" data-matp="${m.id}" data-k="preco" aria-label="Preço de ${esc(m.nome)}"></div>
        </div>`).join('')}
      </div>
      <button class="btn contorno bloco" data-act="matp-add" style="margin-top:10px">${IC.novo} Adicionar material</button>
      ${(() => { const falta = SUGESTOES.filter(([n]) => !S.materiais.some((m) => norm(m.nome) === norm(n))); return falta.length ? `
      <details class="recolhe" style="margin-top:8px">
        <summary>Sugestões de materiais (${falta.length})</summary>
        <div class="dica" style="margin-bottom:8px">Materiais comuns em marcenaria que não estão na sua lista. Toque para adicionar e depois digite o preço.</div>
        <div class="sugestoes">${falta.map(([n, u]) => `<button class="sug" data-act="sug-add" data-n="${esc(n)}">＋ ${esc(n)} <small>/${esc(u)}</small></button>`).join('')}</div>
      </details>` : ''; })()}
    </div>

    <div class="card">
      <h3>Chapa padrão e calculadora</h3>
      <div class="grade g3">
        ${cfgCampo('chapaL', 'Comprimento', { suf: 'mm' })}
        ${cfgCampo('chapaA', 'Largura', { suf: 'mm' })}
        ${cfgCampo('aproveitamento', 'Aproveit.', { suf: '%' })}
      </div>
      <div style="margin-top:10px" id="calc-precos">${calcChapasHTML('precos')}</div>
    </div>

    ${iaConfigHTML()}

    <div class="card escuro">
      <h3 style="color:var(--rose)">Backup dos dados</h3>
      <p style="margin:0 0 12px;color:#d8cbc2;font-size:14px">Seus dados ficam só neste aparelho. Faça backup com frequência e guarde o arquivo (Google Drive, WhatsApp, e-mail) para não perder nada se trocar de celular.</p>
      <div class="btns">
        <button class="btn primario" data-act="backup">${IC.baixar} Fazer backup</button>
        <button class="btn contorno" style="color:#fff;border-color:#4a403a" data-act="restaurar">${IC.subir} Restaurar backup</button>
      </div>
      <div class="dica" style="color:#a8998f;margin-top:10px">${S.meta.ultimoBackup ? 'Último backup: ' + dataBR(S.meta.ultimoBackup) : 'Nenhum backup feito ainda.'}</div>
    </div>
    <div class="dica" style="text-align:center;margin:8px 0 4px">Melis Gestão · v${VERSAO}</div>`;
}

function formMaterial(m) {
  const novo = !m; m = m || { nome: '', unidade: 'un', preco: '', obs: '' };
  abrirModal(`<h3>${novo ? 'Novo material' : 'Editar material'}</h3>
    <label class="campo"><span>Nome</span><input class="inp" name="nome" value="${esc(m.nome)}" placeholder="Ex.: MDF 18 mm branco"></label>
    <div class="grade g2">
      <label class="campo"><span>Unidade</span><input class="inp" name="unidade" list="lista-unid" value="${esc(m.unidade)}" placeholder="chapa, m, un">
        <datalist id="lista-unid"><option value="chapa"><option value="m"><option value="m²"><option value="un"><option value="par"><option value="kit"></datalist></label>
      <label class="campo"><span>Preço</span>${campoRS('name="preco"', parseNum(m.preco) ? m.preco : '')}</label>
    </div>
    <label class="campo" style="margin-top:10px"><span>Observação</span><input class="inp" name="obs" value="${esc(m.obs)}" placeholder="Ex.: rolo de 20 m = R$ 40"></label>
    <div class="btns b2" style="margin-top:6px"><button class="btn contorno" data-x="0">Cancelar</button><button class="btn primario" data-x="1">Salvar</button></div>
    ${novo ? '' : `<button class="btn perigo bloco" style="margin-top:10px" data-act="matp-del" data-id="${m.id}">${IC.lixo} Apagar material</button>`}`, (md) => {
    md.addEventListener('click', async (e) => {
      const b = e.target.closest('[data-x]'); if (!b) return;
      if (b.dataset.x === '0') return fecharModal();
      const v = { nome: $('[name=nome]', md).value.trim(), unidade: $('[name=unidade]', md).value.trim() || 'un', preco: parseNum($('[name=preco]', md).value), obs: $('[name=obs]', md).value.trim() };
      if (!v.nome) { toast('Digite o nome do material'); return; }
      if (novo) S.materiais.push({ id: uid(), ...v }); else Object.assign(m, v);
      await salvar('materiais'); fecharModal(); toast('Material salvo'); renderPrecos();
    });
    if (novo) setTimeout(() => $('[name=nome]', md).focus(), 50);
  });
}

/* backup */
async function fazerBackup() {
  S.meta.ultimoBackup = hoje(); await salvar('meta');
  const dados = {}; CHAVES.forEach((k) => { dados[k] = S[k]; });
  const json = JSON.stringify({ app: 'melis-gestao', versao: 1, exportado: new Date().toISOString(), dados }, null, 2);
  const nome = `melis-backup-${hoje()}.json`;
  const blob = new Blob([json], { type: 'application/json' });
  const arq = new File([blob], nome, { type: 'application/json' });
  if (navigator.canShare && navigator.canShare({ files: [arq] })) {
    abrirModal(`<h3>Backup pronto</h3><p class="msg">${esc(nome)}</p>
      <div class="btns"><button class="btn primario" data-b="baixar">${IC.baixar} Baixar no celular</button>
      <button class="btn verde" data-b="share">${IC.compart} Enviar (Drive, WhatsApp, e-mail)</button>
      <button class="btn contorno" data-b="x">Fechar</button></div>`, (m) => m.addEventListener('click', async (e) => {
      const b = e.target.closest('[data-b]'); if (!b) return;
      if (b.dataset.b === 'baixar') baixarBlob(blob, nome);
      if (b.dataset.b === 'share') { try { await navigator.share({ files: [arq], title: 'Backup Melis Gestão' }); } catch (err) {} }
      fecharModal(); renderPrecos();
    }));
  } else { baixarBlob(blob, nome); toast('Backup baixado'); renderPrecos(); }
}
async function restaurarBackup(arquivo) {
  let obj;
  try { obj = JSON.parse(await arquivo.text()); } catch (e) { toast('Arquivo inválido'); return; }
  if (!obj || obj.app !== 'melis-gestao' || !obj.dados) { toast('Esse arquivo não é um backup do Melis Gestão'); return; }
  const d = obj.dados;
  const ok = await confirmar(`Restaurar o backup de <b>${dataBR((obj.exportado || '').slice(0, 10))}</b>?<br><br>Ele tem ${d.clientes?.length || 0} clientes, ${d.orcamentos?.length || 0} orçamentos, ${d.producao?.length || 0} serviços e ${d.financeiro?.length || 0} lançamentos.<br><br><b>Os dados atuais deste aparelho serão substituídos.</b>`, { ok: 'Restaurar', titulo: 'Restaurar backup' });
  if (!ok) return;
  for (const k of CHAVES) { S[k] = d[k] ?? JSON.parse(JSON.stringify(PADRAO[k])); await salvar(k); }
  S.config = { ...PADRAO.config, ...S.config };
  toast('Backup restaurado!'); render();
}

/* =====================================================================
   EVENTOS
   ===================================================================== */
document.addEventListener('click', async (e) => {
  const aba = e.target.closest('.abas button');
  if (aba) return irPara(aba.dataset.aba);
  const el = e.target.closest('[data-act]');
  if (!el || el.disabled) return;
  const { act, id, v } = el.dataset;
  const i = Number(el.dataset.i);
  const d = S.draft;
  switch (act) {
    /* orçar */
    case 'orc-vista': S.ui.orcVista = v; renderOrcar(); break;
    case 'orc-filtro': S.ui.orcFiltro = v; renderSalvos(); break;
    case 'modo': d.modo = v; salvarRascunho(); renderEditor(); break;
    case 'item-add': d.itens.push(itemRapido()); salvarRascunho(); renderEditor(); break;
    case 'item-del':
      if (await confirmar(`Remover <b>${esc(d.itens[i].nome)}</b> do orçamento?`, { ok: 'Remover' })) { d.itens.splice(i, 1); if (!d.itens.length) d.itens.push(itemRapido()); salvarRascunho(); renderEditor(); }
      break;
    case 'mat-avulso': d.mats.push({ nome: '', unidade: 'un', qtd: '1', preco: '' }); salvarRascunho(); renderEditor(); setTimeout(() => { const ins = $$('[data-m][data-k="nome"]'); ins[ins.length - 1]?.focus(); }, 30); break;
    case 'mat-del':
      if (await confirmar(`Remover <b>${esc(d.mats[i].nome || 'este item')}</b>?`, { ok: 'Remover' })) { d.mats.splice(i, 1); salvarRascunho(); renderEditor(); }
      break;
    case 'calc-add': {
      const area = $('[data-calc="det"]')?.value;
      const ch = calcularChapas('det', area);
      if (!ch) { toast('Digite a área em m²'); break; }
      const m = S.materiais.find((x) => x.id === $('#calc-mat').value);
      d.mats.push({ matId: m.id, nome: m.nome, unidade: m.unidade, qtd: numCampo(ch), preco: m.preco });
      salvarRascunho(); renderEditor(); toast(`${num(ch)} chapa(s) adicionada(s)`);
      break;
    }
    case 'orc-salvar': await salvarOrcamento(); break;
    case 'orc-whats': copiarTexto(textoWhats({ ...d, data: d.data || hoje() })); break;
    case 'orc-pdf': gerarPDF({ ...d, data: d.data || hoje() }); break;
    case 'orc-novo':
      if (d.sujo && !(await confirmar('O orçamento atual tem alterações não salvas. Descartar e começar um novo?', { ok: 'Descartar' }))) break;
      S.draft = novoDraft(); DB.set('rascunho', S.draft); renderOrcar(); window.scrollTo(0, 0); break;
    case 'orc-status': await mudarStatus(id, v); break;
    case 'orc-abrir': {
      if (d.sujo && d.id !== id && !(await confirmar('O orçamento atual tem alterações não salvas. Descartar e abrir outro?', { ok: 'Descartar' }))) break;
      const o = S.orcamentos.find((x) => x.id === id);
      S.draft = JSON.parse(JSON.stringify(o)); delete S.draft.cfg; delete S.draft.totais; S.draft.sujo = false;
      S.draft.mats = S.draft.mats || []; S.draft.itens = S.draft.itens?.length ? S.draft.itens : [itemRapido()];
      DB.set('rascunho', S.draft); S.ui.orcVista = 'editor'; renderOrcar(); window.scrollTo(0, 0); break;
    }
    case 'orc-pdf-id': gerarPDF(S.orcamentos.find((x) => x.id === id)); break;
    case 'orc-whats-id': copiarTexto(textoWhats(S.orcamentos.find((x) => x.id === id))); break;
    case 'orc-del': {
      const o = S.orcamentos.find((x) => x.id === id);
      if (await confirmar(`Apagar o orçamento nº ${numOrc(o.numero)} de <b>${esc(o.cliente || 'sem cliente')}</b>? Isso não pode ser desfeito.`)) {
        S.orcamentos = S.orcamentos.filter((x) => x.id !== id); await salvar('orcamentos');
        if (S.draft.id === id) { S.draft = novoDraft(); DB.set('rascunho', S.draft); }
        toast('Orçamento apagado'); renderOrcar();
      }
      break;
    }
    /* clientes */
    case 'cli-novo': formCliente(); break;
    case 'cli-editar': formCliente(S.clientes.find((c) => c.id === id)); break;
    case 'cli-orcar': {
      const c = S.clientes.find((x) => x.id === id);
      if (d.sujo && !(await confirmar('O orçamento atual tem alterações não salvas. Descartar e começar um novo?', { ok: 'Descartar' }))) break;
      S.draft = novoDraft(c); DB.set('rascunho', S.draft); S.ui.orcVista = 'editor'; irPara('orcar'); break;
    }
    case 'cli-del': {
      const c = S.clientes.find((x) => x.id === id);
      const n = S.orcamentos.filter((o) => o.clienteId === id).length;
      if (await confirmar(`Apagar o cliente <b>${esc(c.nome)}</b>?${n ? `<br><br>Os ${n} orçamento(s) dele continuam salvos.` : ''}`)) {
        S.clientes = S.clientes.filter((x) => x.id !== id);
        S.orcamentos.forEach((o) => { if (o.clienteId === id) o.clienteId = null; });
        await salvar('clientes'); await salvar('orcamentos'); toast('Cliente apagado'); renderClientes();
      }
      break;
    }
    /* produção */
    case 'prod-novo': formProducao(); break;
    case 'prod-avancar': case 'prod-voltar': {
      const p = S.producao.find((x) => x.id === id);
      p.etapa = Math.max(0, Math.min(5, p.etapa + (act === 'prod-avancar' ? 1 : -1)));
      await salvar('producao'); renderProducao();
      toast(p.etapa >= 5 ? 'Serviço entregue! 🎉' : `Etapa: ${ETAPAS[p.etapa]}`);
      break;
    }
    case 'prod-del': {
      const p = S.producao.find((x) => x.id === id);
      if (await confirmar(`Apagar o serviço de <b>${esc(p.cliente || p.titulo)}</b> da produção?`)) { S.producao = S.producao.filter((x) => x.id !== id); await salvar('producao'); renderProducao(); }
      break;
    }
    /* financeiro */
    case 'fin-novo': formFinanceiro(); break;
    case 'fin-editar': formFinanceiro(S.financeiro.find((f) => f.id === id)); break;
    case 'fin-mes': {
      const [y, m] = S.ui.mes.split('-').map(Number); const dt = new Date(y, m - 1 + Number(v), 1);
      S.ui.mes = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}`; renderFinanceiro(); break;
    }
    case 'fin-pago': { const f = S.financeiro.find((x) => x.id === id); f.pago = !f.pago; await salvar('financeiro'); renderFinanceiro(); break; }
    case 'fin-del': {
      const f = S.financeiro.find((x) => x.id === id);
      if (await confirmar(`Apagar o lançamento <b>${esc(f.desc || '')}</b> de ${brl(f.valor)}?`)) { S.financeiro = S.financeiro.filter((x) => x.id !== id); await salvar('financeiro'); renderFinanceiro(); }
      break;
    }
    /* preços */
    case 'tipo-add': S.tipos.push({ id: uid(), nome: 'Novo tipo', desc: '', unidade: 'm', preco: 0 }); await salvar('tipos'); renderPrecos(); setTimeout(() => { const ins = $$('[data-tipo][data-k="nome"]'); const u = ins[ins.length - 1]; u?.focus(); u?.select(); }, 30); break;
    case 'tipo-del': {
      const t = S.tipos.find((x) => x.id === id);
      if (await confirmar(`Apagar o tipo <b>${esc(t.nome)}</b> da tabela?`)) { S.tipos = S.tipos.filter((x) => x.id !== id); await salvar('tipos'); renderPrecos(); }
      break;
    }
    case 'matp-add': formMaterial(); break;
    case 'matp-editar': formMaterial(S.materiais.find((x) => x.id === id)); break;
    case 'sug-add': {
      const sg = SUGESTOES.find(([n]) => n === el.dataset.n); if (!sg) break;
      const novo = { id: uid(), nome: sg[0], unidade: sg[1], preco: 0, obs: sg[2] };
      S.materiais.push(novo); await salvar('materiais');
      const aberto = !!$('details.recolhe[open]', $('#tela-precos'));
      renderPrecos();
      if (aberto) { const det = $$('#tela-precos details.recolhe').pop(); if (det && det.querySelector('.sugestoes')) det.open = true; }
      const inp = $(`[data-matp="${novo.id}"][data-k="preco"]`); inp?.scrollIntoView({ block: 'center' }); inp?.focus();
      toast(`${sg[0]} adicionado — digite o preço`);
      break;
    }
    case 'matp-del': {
      const m = S.materiais.find((x) => x.id === id);
      if (await confirmar(`Apagar <b>${esc(m.nome)}</b> da lista de materiais?`)) { S.materiais = S.materiais.filter((x) => x.id !== id); await salvar('materiais'); renderPrecos(); toast('Material apagado'); }
      break;
    }
    case 'backup': fazerBackup(); break;
    case 'restaurar': $('#arquivoBackup').value = ''; $('#arquivoBackup').click(); break;
  }
});

document.addEventListener('input', (e) => {
  const t = e.target, ds = t.dataset, d = S.draft;
  if (t.id === 'cli-busca') { S.ui.busca = t.value; renderClientesLista(); return; }
  if (ds.calc) { calcularChapas(ds.calc, t.value); return; }
  if (t.closest('#tela-orcar')) {
    if (ds.f) {
      d[ds.f] = t.value;
      if (ds.f === 'cliente') { const c = S.clientes.find((x) => norm(x.nome) === norm(t.value)); d.clienteId = c ? c.id : null; }
    } else if (ds.i != null && ds.k) d.itens[+ds.i][ds.k] = t.value;
    else if (ds.m != null && ds.k) d.mats[+ds.m][ds.k] = t.value;
    else return;
    salvarRascunho(); atualizarTotais();
  }
});

document.addEventListener('change', async (e) => {
  const t = e.target, ds = t.dataset, d = S.draft;
  if (ds.actChange === 'item-tipo') {
    const tp = S.tipos.find((x) => x.id === t.value);
    if (tp) { const it = d.itens[+ds.i]; Object.assign(it, { tipoId: tp.id, nome: tp.nome, desc: tp.desc || '', unidade: tp.unidade, preco: tp.preco, ...dimsTipo(tp) }); }
    salvarRascunho(); renderEditor(); return;
  }
  if (ds.actChange === 'mat-add') {
    const m = S.materiais.find((x) => x.id === t.value);
    if (m) { d.mats.push({ matId: m.id, nome: m.nome, unidade: m.unidade, qtd: '1', preco: m.preco }); salvarRascunho(); renderEditor(); toast(`${m.nome} adicionado`); }
    return;
  }
  if (ds.cfg) {
    S.config[ds.cfg] = parseNum(t.value); await salvar('config');
    t.value = numCampo(S.config[ds.cfg]);
    if (['chapaL', 'chapaA', 'aproveitamento'].includes(ds.cfg)) { const v = $('[data-calc="precos"]').value; $('#calc-precos').innerHTML = calcChapasHTML('precos'); const n = $('[data-calc="precos"]'); n.value = v; calcularChapas('precos', v); }
    if (ds.cfg === 'parcelas') renderPrecos();
    toast('Salvo'); return;
  }
  if (ds.tipo) {
    const tp = S.tipos.find((x) => x.id === ds.tipo);
    tp[ds.k] = ['preco', 'altura', 'prof'].includes(ds.k) ? (t.value.trim() === '' && ds.k !== 'preco' ? null : parseNum(t.value)) : t.value.trim();
    await salvar('tipos'); if (ds.k === 'unidade') renderPrecos(); toast('Salvo'); return;
  }
  if (ds.matp) {
    const m = S.materiais.find((x) => x.id === ds.matp);
    m[ds.k] = ds.k === 'preco' ? parseNum(t.value) : t.value.trim();
    if (ds.k === 'preco') { t.value = m.preco ? precoCampo(m.preco) : ''; t.classList.toggle('vazio', !m.preco); }
    await salvar('materiais'); toast('Preço salvo'); return;
  }
  if (ds.prod) {
    const p = S.producao.find((x) => x.id === ds.prod);
    p[ds.k] = t.value; await salvar('producao');
    if (ds.k === 'entrega') renderProducao(); else toast('Anotação salva');
    return;
  }
  if (t.id === 'arquivoBackup' && t.files[0]) restaurarBackup(t.files[0]);
});

/* instalação (Chrome Android) */
let promptInstalar = null;
window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); promptInstalar = e; $('#btnInstalar').hidden = false; });
window.addEventListener('appinstalled', () => { $('#btnInstalar').hidden = true; toast('App instalado!'); });
$('#btnInstalar').addEventListener('click', async () => {
  if (!promptInstalar) return;
  promptInstalar.prompt(); await promptInstalar.userChoice; promptInstalar = null; $('#btnInstalar').hidden = true;
});

/* ======================= início ======================= */
const VERSAO = '1.2.0';
(async function iniciar() {
  await carregar();
  irPara('orcar');
  if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
  if ('serviceWorker' in navigator && location.protocol !== 'file:') {
    navigator.serviceWorker.register('sw.js').catch(() => {});
  }
})();
