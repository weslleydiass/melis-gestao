# Melis Gestão

App de gestão da **Melis Móveis Planejados** (Ribeirão Preto/SP): orçamentos, clientes, produção, financeiro e tabela de preços.

- Instalável no Android pelo Chrome (PWA) e **funciona sem internet**.
- Os dados ficam **no próprio celular** (IndexedDB). Use **Preços → Fazer backup** com frequência.
- Não precisa de servidor nem de build: são arquivos estáticos (HTML, CSS e JS).

Endereço (depois de ativar o GitHub Pages): **https://weslleydiass.github.io/melis-gestao/**

## Instalar no Android

1. Abra o link acima no **Google Chrome** do celular (com internet, só na primeira vez).
2. Toque no botão **"Instalar app"** no topo do app **ou** no menu **⋮** (três pontinhos) → **"Instalar app"** / **"Adicionar à tela inicial"** → **Instalar**.
3. O ícone **"Melis Gestão"** (M cobre no fundo preto) aparece na tela inicial. Abra por ele: o app abre em tela cheia, sem barra do navegador.
4. Pronto: a partir daí funciona mesmo sem internet.

### Trocar de celular sem perder nada
1. No celular antigo: **Preços → Fazer backup** → baixe ou envie o arquivo `melis-backup-AAAA-MM-DD.json` (Drive, WhatsApp, e-mail).
2. No celular novo: instale o app, vá em **Preços → Restaurar backup** e escolha o arquivo.

> Atenção: se você limpar os dados do Chrome ou desinstalar o app, os dados do aparelho são apagados. Mantenha um backup recente.

## Publicar no GitHub Pages (uma vez só)

1. No GitHub, abra o repositório → **Settings** → **Pages**.
2. Em **Build and deployment → Source**, escolha **Deploy from a branch**.
3. Em **Branch**, escolha **main** e a pasta **/ (root)** → **Save**.
4. Em 1–2 minutos o endereço `https://weslleydiass.github.io/melis-gestao/` fica no ar.

## Proposta em PDF (modelo Melis)

O PDF da proposta segue o modelo da Melis: logo no topo, fontes DejaVu Sans/Serif, um móvel por linha com foto, descrição, medidas e valor, resumo por móvel, condições de pagamento e definições para a contratação.

- **Rápido:** cada móvel tem "Foto, cor e descrição na proposta".
- **Detalhado:** em "Móveis da proposta" você cadastra cada móvel (foto, medidas, cor, descrição, valor estimado opcional). A análise da IA já cria o móvel com a foto.
- **Valor final fechado (opcional):** se preencher, o app divide esse valor entre os móveis na proporção dos valores estimados (ou igualmente) e arredonda para dezenas.
- **Pagamento:** "Cartão / à vista" (10x e desconto à vista) ou "Parcelas" personalizadas (ex.: 60% entrada, 20% na entrega, 20% na finalização). Ao aprovar, as parcelas podem ser lançadas como "a receber" no Financeiro.

## Lista de peças e ferragens (orçamento detalhado)

Em **"Lista de peças e ferragens"** você lista cada peça de cada móvel (comprimento × largura em mm, quantidade, chapa, cor e fita de borda) e as ferragens. O app soma a área por material e cor, calcula as chapas (com o aproveitamento configurado), a fita (+10% de perda) e as ferragens, e mostra o total em R$. Botões:
- **Usar no orçamento:** troca os materiais do orçamento pelos calculados da lista.
- **PDF da lista para conferir:** lista por móvel e resumo de material, para uso interno ou para a oficina.

A leitura com IA também monta essa lista a partir da foto ou do projeto.

## Leitura de foto ou projeto com IA (orçamento detalhado)

No orçamento **Detalhado**, abra **"📷 Ler foto ou projeto com IA"**, envie até 4 fotos ou PDFs e toque em **Analisar com IA**. A IA (Claude, da Anthropic) descreve o móvel, estima as medidas, sugere os materiais da sua lista com quantidades e os dias de mão de obra, e lista as dúvidas. Você corrige o que estiver errado (ou pede uma nova análise com as correções) e toca em **"Está certo — usar no orçamento"**.

- Precisa de **internet** e de uma chave de API, cadastrada em **Preços → Leitura de foto com IA**:
  - **Google Gemini (grátis, com limite diário):** chave criada em aistudio.google.com → "Get API key". O modelo padrão é `gemini-3.5-flash` e pode ser trocado na mesma tela.
  - **Claude (pago por uso):** chave criada em console.anthropic.com → API Keys.
- A chave fica só no celular (não vai no backup). Cada análise custa alguns centavos de dólar.
- O resto do app continua funcionando sem internet.

## Categoria do cliente (orçamento detalhado)

- **Classe A** (cliente que paga mais): material × 3,2 + 10% (padrão).
- **Classe B** (cliente mais sensível a preço): material × 3 (padrão, o método de sempre).
- **Custo + margem:** a fórmula com dias de trabalho, margem e taxa da maquininha.

O acréscimo % é a margem para dar desconto ou pagar o RT do arquiteto. Os padrões ficam em **Preços → Categorias de cliente**, e cada orçamento pode mudar o multiplicador e o acréscimo. A categoria fica no cadastro do cliente e é puxada para o orçamento. O orçamento salvo guarda o material, o multiplicador e o acréscimo usados.

## Cálculos

- **Rápido:** preço da tabela × medida (mm ÷ 1000 = m; m² = largura × altura) × quantidade + frete. Esse total é o preço no cartão.
- **Detalhado:**
  - Custo = material + (dias × valor do dia) + deslocamento + despesas
  - Cartão = custo × (1 + margem%) ÷ (1 − taxa maquininha% − imposto%)
  - À vista = cartão × (1 − desconto à vista%)
  - Lucro à vista = à vista × (1 − imposto%) − custo; comparação com material × 3
- Parcela = cartão ÷ nº de parcelas (padrão 10x sem juros).
- Rápido: o preço vale para a altura e profundidade padrão do tipo; se mudar, preço/m × (altura + profundidade) ÷ (altura padrão + profundidade padrão).
- Calculadora de chapas: área ÷ (2,75 × 1,84 m × 80%) = chapas.

## Estrutura

```
index.html           tela principal
css/app.css          visual (cores da marca, fonte Manrope)
js/app.js            toda a lógica do app
js/proposta.js       proposta: valores por móvel, pagamento, WhatsApp e PDF
js/pecas.js          lista de peças, chapas, fita e ferragens
js/ia.js             leitura de foto/projeto com IA (Gemini ou Claude)
js/anthropic-sdk.min.js  biblioteca oficial da Anthropic (empacotada para o navegador)
js/jspdf.umd.min.js  gerador de PDF (funciona offline)
fonts/               Manrope (app) e fonts/pdf/ DejaVu (PDF, licença em fonts/pdf/LICENSE-DejaVu.txt)
icons/               ícones 192/512 (normal e maskable)
manifest.json        dados de instalação (nome, ícones, cores)
sw.js                service worker (modo offline)
docs/prints/         prints das telas em 360 e 412 px
```

Ao alterar arquivos, aumente o número da versão em `sw.js` (`CACHE`) para os celulares receberem a atualização.
