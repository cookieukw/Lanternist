# Lanternist Web

**Uma bancada local-first para pesquisar, escrever, produzir, revisar e publicar vídeos no YouTube.**

Lanternist Web é a versão web do Lanternist: frontend em **React + Vite** com backend **Express/TypeScript**, mantendo OAuth, cota e tarefas do YouTube fora do navegador. A interface usa o redesenho Material 3, em **inglês por padrão**, e organiza o trabalho em 11 áreas: Workspace, Research, References, Scripts, Production, Audio editor, Publishing, Results, Storage, General AI e Preferences.

Não é um editor de vídeo e não compra mídia, créditos de API ou licenças por você. O app lê e grava os dados no workspace local escolhido pelo usuário.

[Português](README.md) · [English](README.en.md) · [Capturas e dados fictícios](docs/screenshots/README.md) · [Documentação](docs/)

> **Sobre as capturas:** todas as imagens desta página foram feitas em 22/12/2026 com um perfil isolado, canais fictícios e respostas simuladas de Research/Analytics, usando a interface web em inglês. Nenhum dado real de canal aparece nelas. Veja a metodologia em [`docs/screenshots/`](docs/screenshots/README.md).

## Índice

- [Como funciona](#como-funciona)
- [Capturas da interface](#capturas-da-interface)
- [O processo de criação do vídeo](#o-processo-de-criação-do-vídeo)
- [Instalação](#instalação)
- [YouTube: API key, OAuth, Analytics e upload](#youtube-api-key-oauth-analytics-e-upload)
- [Outras integrações](#outras-integrações)
- [Dados locais e privacidade](#dados-locais-e-privacidade)
- [Estrutura do projeto](#estrutura-do-projeto)
- [Limitações conhecidas](#limitações-conhecidas)

## Como funciona

O fluxo de alto nível:

```mermaid
flowchart LR
  Q[Topic or question] --> R[Research<br/>YouTube Data API + outlier]
  R --> REF[Saved references]
  REF --> S[Script<br/>editor + fact-check]
  S --> A[Sources and assets<br/>licenses + credits]
  A --> RC[Visual rough cut]
  RC --> TTS[Narration<br/>Kokoro mini → Gemini Batch]
  TTS --> SYN[Synchronization<br/>Whisper / Groq / WhisperX]
  SYN --> MASTER[Rendered master]
  MASTER --> APPROVE{Human approval}
  APPROVE -->|approved master| PUB[Publishing / scheduling]
  APPROVE -->|revise| MASTER
  PUB --> RES[Results<br/>YouTube Analytics]
```

- **Local-first:** o frontend e o fluxo principal não dependem de um servidor do Lanternist. O backend escuta apenas em `127.0.0.1:8787` e o Vite em `127.0.0.1:5173`; as APIs externas são chamadas pelo backend, não pelo navegador.
- **Custo explícito:** cada integração externa tem custos, cotas e políticas próprias. O Lanternist não contorna limites gratuitos nem limites de plano dos provedores.
- **Aprovação humana:** renderizações podem rodar em segundo plano, mas o gate `master` nunca é marcado apenas porque o arquivo existe; a aprovação e o envio ao YouTube são ações explícitas.

### O que fica local e o que vai para a nuvem

- **Local:** arquivos do workspace, referências, roteiros, planos, thumbnails, áudio, logs e chaves no perfil local (`~/.lanternist-web` e `~/.lanternist`).
- **Remoto (quando configurado):** YouTube Data API, YouTube Analytics, upload/thumbnail, Gemini Batch TTS, provedores de texto, Groq, WhisperX e endpoints de IA.

## Capturas da interface

As capturas abaixo são da **interface web, em inglês**, com o redesenho Material 3. Os dados de canais e episódios são fictícios; os títulos dos episódios continuam em português porque representam o conteúdo do canal.

### 1. Workspace — o painel de entrada

![Workspace do Lanternist com seis episódios, estágios de produção e canais fictícios](docs/screenshots/workspace.png)

Mostra o total de episódios, quantos pedem atenção, o que está em produção, os masters aprovados, o fluxo Investigate → Write → Produce → Publish, o episódio em andamento com a próxima ação e os canais conectados.

### 2. Research — pesquisa e sinais de desempenho

![Research: cota local, busca de vídeos e abas de comparador de canais e checagem de fatos](docs/screenshots/radar.png)

A tela **Research** consulta a YouTube Data API usando uma conta conectada, aplica filtros (duração, porte do canal, período, idioma, região, ordenação) e calcula um outlier comparando os vídeos entre si. A busca pode ser interpretada por IA antes: você revisa a query e os filtros sugeridos e só depois gasta cota.

![Research com resultados fictícios, outlier e botões de salvar referência](docs/screenshots/radar-resultados.png)

O outlier é uma **comparação exploratória**, não uma previsão de retenção, CTR ou receita:

```text
outlier ≈ [0,45 · percentil(views relativas)
         + 0,35 · percentil(velocidade)
         + 0,20 · percentil(views / inscritos)]
         × (0,5 + 0,5 · min(1, amostra / 5))
```

- “views relativas” = views do vídeo ÷ mediana de views dos outros vídeos do mesmo canal que apareceram na busca;
- “velocidade” = views por dia desde a publicação;
- “amostra” = número de vídeos do mesmo canal encontrados naquela busca;
- quando os inscritos são ocultos, o peso de inscritos é tratado de forma conservadora; o resultado nunca é garantia de desempenho;
- o valor depende dos pares da busca: comparar o mesmo vídeo em consultas diferentes pode mudar o score.

A tela também tem um comparador de canais (outliers, ritmo, dias e horários de postagem) e uma checagem factual que recebe afirmações + URLs de fontes. O dossiê só classifica o que estiver apoiado nas URLs fornecidas.

### 3. References — o que merece voltar depois

![Lista de referências salvas com opções de thumbnail, frame e roteiro](docs/screenshots/referencias.png)

A tela **References** guarda título, canal, data, duração, views, inscritos, thumbnail e score. Daqui é possível baixar a thumbnail, extrair um frame em um segundo específico (via `yt-dlp`/FFmpeg quando instalados) e usar a referência como base para um roteiro.

### 4. Scripts — texto, fatos e versões

![Editor de roteiro com contagem de palavras e ações editoriais](docs/screenshots/roteiros.png)

O editor tem ações explícitas: checar e corrigir o roteiro, gerar nova versão, inserir merchan, revisar apenas um trecho selecionado, aprovar e salvar. O fluxo visível na tela é **check facts → apply and save → TTS preview → Production → generate narration**.

A aba de embalagem (título, descrição e tags) é opcional e não altera o vídeo; a prévia TTS mostra exatamente o texto que será falado, sem notas técnicas.

### 5. Production — estágio, gates e inspetor

![Production em execução com episódios por estágio e inspetor de episódio](docs/screenshots/producao.png)

A lista agrupa episódios em **In production**, **In review** e **Completed**. O inspetor mostra o checklist de sete gates, a etapa atual e as ações disponíveis para aquele episódio; qualquer ação longa tem progresso, log e motivo de falha.

![Episódio em revisão: master já renderizado aguardando aprovação humana](docs/screenshots/producao-revisao.png)

Quando existe um MP4 de master mas o gate `master` ainda não foi aprovado, o episódio aparece em **In review**. O Lanternist nunca marca esse gate pelo simples fato de o arquivo existir.

### 6. Publishing — agendamento e auditoria de créditos

![Publishing com masters aprovados, estimativa de cota e auditoria de descrições](docs/screenshots/publicacao.png)

Só entram como candidatos os episódios com master existente, gate `master` aprovado e entrada em `video/publication.json`. O envio é uma ação explícita, com escolha de canal, datas em `America/Sao_Paulo`, intervalo entre vídeos e estimativa de cota. Master e créditos não são alterados pelo agendamento.

### 7. Results — o que o YouTube informa

![Results com visualizações públicas, Analytics processado, gráfico diário e tabela](docs/screenshots/resultados.png)

A tela combina dados do **YouTube Analytics** (métricas privadas do canal autorizado, como visualizações processadas e tempo assistido) com contadores públicos da Data API. Os dados podem atrasar; o gráfico usa o Analytics processado, não o contador instantâneo.

### 8. Audio editor — limpeza de timeline Kdenlive

![Audio editor: importar, revisar cortes e exportar](docs/screenshots/editar-audio.png)

A ferramenta importa um arquivo `.otio` exportado do Kdenlive, analisa pausas e gera uma **cópia** editável com vídeo e áudio deslocados juntos. O original fica intacto. O uso é opcional e o resultado deve ser revisado antes de entrar no pipeline.

### 9. Storage — inventário e limpeza assistida

![Storage listando masters protegidos, previews e rough cuts](docs/screenshots/armazenamento.png)

Lista o que está em `video/out/` em uma lista virtualizada, diferencia masters protegidos de previews, rough cuts e minis, oferece **Select all removable** e só remove os itens selecionados. Masters ficam protegidos e nada fora de `video/out/` é tocado.

### 10. General AI — consultor de arquivos em modo leitura

![General AI com arquivos do workspace e campo de pergunta](docs/screenshots/ia-geral.png)

A **General AI** é separada das automações de produção e pode usar outra chave/provedor. Ela lê somente os arquivos de texto selecionados no workspace e responde/propõe um plano; a primeira versão **não altera arquivos**. O contexto é limitado aos arquivos escolhidos.

### 11. Preferences — conexões, voz e transcrição

![Preferences: aba Project com workspace ativo e local dos dados](docs/screenshots/preferencias.png)

![Preferences: Gemini, WhisperX remoto e Groq](docs/screenshots/preferencias-ia.png)

![Preferences: Groq, Production AI, General AI e campos de cota](docs/screenshots/preferencias-ia-2.png)

As abas de **Preferences** cobrem workspace, contas YouTube conectadas, opções de privacidade para apresentação de resultados e inteligência artificial: chave Gemini para TTS, endpoint/chave do WhisperX remoto, chave/modelo do Groq, provedor de IA de produção e provedor da IA geral. Campos de chave nunca exibem o valor salvo.

## O processo de criação do vídeo

Os nomes de arquivos seguem o workspace (`video/episodios/<slug>/`). A ordem de gates no backend é **roteiro → fontes → assets → rough cut → TTS → sincronização → master**.

### 0. Workspace

O app web guarda o caminho escolhido em `~/.lanternist-web/settings.json`; a variável `LANTERNIST_WORKSPACE` fixa o workspace. A pasta precisa conter `video/episodios/`.

### 1. Investigar: Research e fontes

- A busca usa a YouTube Data API com filtros e calcula o outlier descrito acima.
- Referências salvas podem virar ponto de partida de roteiro.
- A checagem factual só classifica o que estiver apoiado nas URLs fornecidas; sem fonte, o resultado fica inconclusivo.

### 2. Escrever: roteiro, fato e voz

- O roteiro fica em `docs/roteiros/` do workspace e é editado na área **Scripts**.
- A checagem de fatos gera uma proposta separada, que só substitui o texto depois de aprovação e salvamento.
- A prévia TTS usa o texto da narração sem as notas técnicas.

### 3. Preparar assets e créditos

- O checklist de gates cobre fontes, licenças e assets.
- O painel de assets importa arquivos do Wikimedia Commons e registra autor, licença e fonte em `production.json`.
- A thumbnails é salva em `assets/thumbnails/` do workspace e normalizada para PNG 1280×720.

### 4. Montar o rough cut visual

- O plano em `episodio-roughcut.json` define planos, assets, duração e movimento.
- O rough cut é renderizado em segundo plano para `video/out/`.
- Gates anteriores precisam estar completos antes de renderizar o master.

### 5. Gerar a narração

- **Kokoro local** pode gerar um mini/rough cut com voz para revisão.
- **Gemini Batch TTS** gera a narração final em lotes; o progresso fica registrado e pode ser retomado.
- O gate `tts` só é marcado depois de revisão e aprovação humanas.

### 6. Sincronizar e legendar

- O alinhamento pode usar `faster-whisper` local, **Groq** (transcrição/timestamps) ou **WhisperX** remoto em GPU.
- O pipeline compara a transcrição com o roteiro e pede revisão quando há divergência.
- As legendas podem ser montadas e conferidas na área de Production.

### 7. Renderizar o master

- O render do master roda em segundo plano e só aparece em `video/out/` quando termina com sucesso.
- A aprovação do master exige os checkpoints anteriores e revisão explícita.

### 8. Aprovar e publicar

- O envio ao YouTube é uma ação explícita em **Publishing**.
- O agendamento usa `video/publication.json`, aceita horários em `America/Sao_Paulo` e intervalo entre vídeos.
- Upload e thumbnail usam a conta OAuth conectada; erros de thumbnail ficam registrados no job.

### 9. Depois de publicar

- A tela **Results** combina Analytics privado e contadores públicos da Data API.
- Opções de privacidade permitem desfocar imagens e ocultar títulos na apresentação em tela.

---

## Instalação

### Requisitos

- **Node.js 20+** e npm.
- **Python 3** com os módulos usados pelos scripts de TTS/render do workspace e **FFmpeg/FFprobe** para renderização e análise de áudio.
- Para recursos de transcrição local: `faster-whisper` e dependências em `requirements.txt`.
- Para o mini Kokoro: runtime separado em `~/kokoro-tts` (ou `KOKORO_HOME`) com `kokoro-v1.0.onnx` e `voices-v1.0.bin`.
- **Sistema:** Linux, macOS ou Windows, com atenção às ferramentas externas; o backend web escuta apenas em `127.0.0.1`.

### Rodar localmente

```bash
npm install
npm run dev
```

Abra `http://127.0.0.1:5173`. O `npm run dev` sobe a API Express em `127.0.0.1:8787` e o Vite em `127.0.0.1:5173`. Para rodar só a API, use `npm run dev:api`.

Variáveis úteis:

```bash
export LANTERNIST_PYTHON="/caminho/para/venv/bin/python"
export LANTERNIST_PYTHONPATH="/caminho/para/o/workspace"
export LANTERNIST_WORKSPACE="/caminho/do/seu/workspace"  # opcional; fixa o workspace
```

Outras variáveis: `LANTERNIST_PORT` (padrão `8787`), `LANTERNIST_OAUTH_CLIENT` (caminho do `client_secret.json`). O perfil local da web fica em `~/.lanternist-web` e lê o perfil compartilhado `~/.lanternist`.

### Build

```bash
npm run typecheck
npm run build
```

O build gera `dist/`; para uso local, o fluxo documentado é `npm run dev` (o build não inclui um servidor de produção). Para validar novos screenshots/docs, veja [`docs/screenshots/README.md`](docs/screenshots/README.md).

## YouTube: API key, OAuth, Analytics e upload

### 1. Chave da YouTube Data API v3

1. No Google Cloud Console, ative a **YouTube Data API v3**.
2. Crie uma API key e restrinja-a à YouTube Data API v3.
3. Salve a chave em **Preferences → Artificial intelligence → Production AI → YouTube Data API key** (ou em `~/.lanternist/settings.json`, via backend).

O contador de cota exibido na tela é uma estimativa local; o limite final é o do Google. Cada busca consome unidades conforme os métodos da API e o número de páginas.

### 2. OAuth: conta Google, Analytics e upload

1. No projeto do Google Cloud, configure a tela de consentimento OAuth.
2. Crie um cliente OAuth e baixe o JSON como `~/.lanternist/client_secret.json` (ou aponte `LANTERNIST_OAUTH_CLIENT`).
3. Conecte o canal em **Preferences → YouTube** ou pelo botão de conta no app. A conta é autorizada no navegador e os tokens ficam em `~/.lanternist-web/tokens/`, com permissão restrita.
4. OAuth de upload exige os escopos do YouTube; revogue o acesso na conta Google se um token vazar.

### 3. YouTube Analytics

A tela **Results** consulta `reports.query` com as métricas `views` e `estimatedMinutesWatched`, agrupadas por dia, para o período escolhido. Também busca contadores públicos (views, vídeos, inscritos) via Data API. Os números podem atrasar até cerca de 72 h; a tela avisa quando o último dia disponível está atrasado.

### 4. Upload e agendamento

- O vídeo precisa estar com `master` aprovado, arquivo existente e metadados em `video/publication.json`.
- O upload pode ser imediato ou agendado com `publishAt` em `America/Sao_Paulo`, respeitando o intervalo configurado.
- A thumbnail é enviada automaticamente após o processamento do vídeo; falhas de thumbnail ficam registradas no job para revisão.

## Outras integrações

- **Gemini Batch TTS:** chave separada em **Preferences → Artificial intelligence → Google Gemini · TTS voice**. Usada na narração final; o teste de voz é opcional.
- **Groq:** transcrição/timestamps por API remota; configure modelo e chave em **Preferences → Artificial intelligence → Groq**.
- **WhisperX remoto:** endpoint e `X-API-Key` opcionais para alinhamento em GPU em outra máquina.
- **faster-whisper local:** alinhamento local quando instalado no Python do workspace.
- **Kokoro local:** voz de revisão para mini/rough cut; não substitui a narração final.
- **Provedores de texto:** produção e IA geral podem usar provedores e chaves diferentes (`gemini`, `openai`, `deepseek`, `claude`, `opencode`).
- **Fact-check:** recebe afirmações + URLs de fontes; só classifica com base nas URLs.
- **Mídia e ferramentas locais:** `yt-dlp` para baixar vídeos/frames de referência, FFmpeg/FFprobe para mídia e Kdenlive `.otio` para o Audio editor.

## Dados locais e privacidade

- `~/.lanternist-web/settings.json` — workspace escolhido e configurações da web.
- `~/.lanternist-web/tokens/` — tokens OAuth das contas conectadas.
- `~/.lanternist-web/references.json` e `research-presets.json` — referências e presets locais.
- `~/.lanternist/settings.json` e `~/.lanternist/secrets.json` — chaves e provedores locais.
- O `.gitignore` ignora `.env`, `.env.*`, `.lanternist/`, `.lanternist-web/`, `client_secret*.json`, `youtube-grant-*.json`, `node_modules/`, `dist/`, `*.tsbuildinfo` e arquivos temporários.
- Nunca faça commit de chaves, tokens, `.env` ou `client_secret.json`; confira `git status` antes de enviar.

## Estrutura do projeto

```text
.
├── index.html
├── package.json
├── vite.config.ts
├── tsconfig*.json
├── public/fonts/              # Roboto + Material Design Icons
├── server/                    # API Express/TypeScript (porta 8787)
│   ├── routes/                # workspace, research, scripts, production, publishing, settings…
│   ├── services/              # AI, TTS, sincronização, publicação, fact-check
│   └── storage/               # perfil local, canais, referências, publicação
├── src/                       # frontend React/Vite
│   ├── shell/                 # App, Sidebar, Topbar
│   ├── features/              # Workspace, Research, References, Scripts, Production…
│   ├── api/                   # cliente HTTP tipado
│   └── lib/                   # display, privacidade, utilitários
├── docs/                      # documentação e capturas
│   └── screenshots/           # 15 capturas + mock-data + README
└── README.md / README.en.md
```

## Limitações conhecidas

- A interface é **desktop-first**; o shell se adapta a telas estreitas (testado em 390 × 844 sem rolagem horizontal da página, com a sidebar virando drawer), mas não há app mobile nativo.
- Research e Results dependem de conta Google conectada, cotas e APIs externas; as capturas da documentação usam respostas simuladas.
- O campo **Daily quota limit** é exibido e salvo, mas o backend ainda usa o limite fixo de 10.000 unidades.
- Masters são protegidos contra exclusão pela tela de Storage; a retenção de arquivos derivados ainda exige decisão humana.
- O app não faz upload nem render sem ação explícita; a aprovação de master continua manual.
- A UI está em inglês; o conteúdo dos canais (roteiros, títulos e narração) pode permanecer em português.

## Créditos e licenças

- Fontes Roboto e Material Design Icons são distribuídas nos termos de suas licenças em `public/fonts/`.
- As licenças de React, Vite, Express, googleapis, FFmpeg e demais dependências seguem os projetos originais; FFmpeg pode ser distribuído sob LGPL/GPL conforme a build usada.
- Os dados de canais, episódios, métricas e respostas de API nas capturas são **fictícios**; os JSONs estão em [`docs/screenshots/mock-data/`](docs/screenshots/mock-data/).

---

_Documentação da versão web atualizada em 22/12/2026. English translation: [`README.en.md`](README.en.md)._
