# Auditoria técnica e editorial — Lanternist

**Data:** 22/12/2026  
**Escopo:** aplicativo desktop em PySide6 (`lanternist/`), bancada web em React/Express (`web/`), scripts de produção (`scripts/`), contrato de TTS/sincronização (`video/TTS.md`), landing (`landing/`) e documentação.  
**Método:** leitura de código e documentação, varredura de segredos, checagem de permissões locais, inspeção de lockfile/dependências, build/typecheck, testes Python, teste de fumaça do cliente desktop e captura da interface web com dados fictícios.

> Esta auditoria não testou upload real ao YouTube, cobrança de APIs, render completo de master, nem execução em dispositivo Android/Termux. Nenhuma conta, vídeo ou dado real foi alterado.

## Resumo executivo

O projeto tem uma base funcional e uma separação conceitual boa entre pesquisa, roteiro, produção, revisão e publicação. Os maiores riscos não são de vazamento de segredo no repositório — a varredura não encontrou nenhum —, mas de **reprodutibilidade e manutenção**: não há repositório Git, a autenticação do GitHub está inválida, a documentação estava defasada em relação à bancada web, a suíte de testes estava parcialmente desatualizada, a UI web é desktop-only e alguns estados da interface não refletem o que o backend realmente usa.

Nesta rodada, corrigi os desvios de menor risco e documentei o restante. Achados abertos relevantes estão listados abaixo.

## Evidências coletadas

| Verificação | Resultado |
|---|---|
| Arquivos `.env` ou `*.env` no projeto | nenhum encontrado |
| Valores reais dos segredos locais procurados nos arquivos do projeto | nenhuma ocorrência (6 valores candidatos) |
| `.gitignore` | cobre `.env`, `.env.*`, `.lanternist/`, `video/out/`, áudio dos episódios, `node_modules`, `.venv`, `build/` |
| Permissões de segredos locais | `~/.lanternist` é `700`; `secrets.json` já era `600`; `client_secret.json` e `settings.json` eram `664` e foram alterados para `600` |
| Git | diretório sem `.git`; `gh auth status` retorna HTTP 401 (token inválido) |
| Testes Python | 4 falhas e 51 aprovações no início; **55 aprovados** após correções |
| Typecheck web | aprovado (`tsc -b --pretty`) |
| Build web | aprovado; Vite 6.4.6, saída em `web/dist` |
| Auditoria npm (antes) | 7 vulnerabilidades: 2 críticas, 5 moderadas |
| Auditoria npm (depois de `npm audit fix`) | 5 moderadas, todas transitivas via `googleapis` (`glob` / `minimatch`) |
| Cliente desktop | importa e instancia 9 páginas em `QT_QPA_PLATFORM=offscreen` |
| Tela web em 390 × 844 | `scrollWidth` de 900 px para 390 px de viewport; rolagem horizontal |
| Workspace | ~4,9 GB sem `.venv`, `node_modules` e `video/out`; `video/out` tem ~71 GB; `assets/` tem ~165 MB |
| Licença | nenhum arquivo `LICENSE` encontrado |

## Achados corrigidos nesta rodada

1. **Próxima ação fora de ordem no Workspace.** O cartão “Próxima ação” testava `sync` antes de `assets`/`roughcut`/`tts`; um episódio sem assets podia mostrar “Finalizar sincronização”. `nextAction` agora segue a ordem do checklist: roteiro → fontes → assets → rough cut → narração → sincronização → master. O screenshot `docs/screenshots/workspace.png` foi refeito e mostra “Completar assets”.
2. **Termos de duas letras descartados no detector de tendências.** O teste esperava o termo “ai”, mas o código exigia `len(word) > 2`. Ajustei para `>= 2`, ampliei a lista de stopwords e preservei a ordem de inserção para desempate determinístico. A suíte agora passa de forma reprodutível.
3. **Testes defasados.** `test_series_pipeline` não criava os hashes exigidos pelo contrato atual de `narration_ready`/`plans_ready`; testes da biblioteca de skills ainda esperavam o contrato antigo (“40 a 60 segundos”, humanizer citado no texto do prompt). Atualizei os fixtures/expectativas para o contrato vigente.
4. **Caminho de Python não portátil.** `web/server/config.ts` usava `/mnt/devhd/Lanternist/.venv/bin/python` e `/mnt/devhd/Lanternist` como padrão. Agora calcula a raiz do projeto a partir do próprio módulo; as variáveis `LANTERNIST_PYTHON` e `LANTERNIST_PYTHONPATH` continuam tendo prioridade. Isso não elimina caminhos hardcoded em outros pontos (ver achados abertos).
5. **Dependências com vulnerabilidades críticas.** `npm audit fix` atualizou `vite` para 6.4.6 e `cross-spawn` para 7.1.2 no lockfile instalado, sem alterar `package.json`. As 5 vulnerabilidades moderadas restantes vêm da árvore transitiva do `googleapis` (`glob`/`minimatch`); não as corrigi à força para não quebrar a dependência.
6. **Permissões locais excessivas.** Ajuste de `664` para `600` em `~/.lanternist/client_secret.json` e `~/.lanternist/settings.json`. O diretório pai já era `700`, então não havia exposição simples por outros usuários, mas a higiene melhora.
7. **README desatualizado.** O README raiz descrevia só o cliente PySide; a bancada web, as dez/onze abas, Groq, WhisperX, Gemini Batch, alternativas e limitações não estavam documentados. Foi reescrito em português com tradução em inglês (`README.en.md`) e capturas com dados fictícios.

## Achados abertos

### Alta prioridade

- **Publicação externa bloqueada na criação do repositório.** Não há repositório Git nem remoto no projeto. O token do `gh` está inválido (HTTP 401) e a sessão web do GitHub não pôde ser reutilizada com segurança. A chave SSH local autentica como `cookieukw`, mas o GitHub não cria repositórios por SSH: as consultas aos nomes candidatos (inclusive privados, via `git ls-remote`) não encontraram repositório. O exemplo do lower third está pronto em `examples/lower-third-quemdesenhouisso/` e há um commit local em `/mnt/devhd/Lanternist-publish/lower-third-quemdesenhouisso/`, mas ainda não foi publicado. Também não criei um repositório público com todo o fonte: a landing vende acesso (R$ 800) e não há licença definida, então publicar o código inteiro precisa de decisão explícita.
- **Preferências de IA de produção não carregam o provedor salvo.** Em `web/src/features/settings/SettingsPage.tsx`, o seletor de provedor inicia em `gemini` e não consulta o provedor persistido em `config/keys`. Abrir Preferências com DeepSeek salvo mostra Gemini; o campo de chave fica vazio. É um problema de feedback enganoso, não de geração de vídeo.
- **Limite de quota exibido no web não é aplicado.** A UI envia `quota_limit`, mas `web/server/youtube-data.ts` usa `DAILY_LIMIT = 10_000` fixo. O limite local editável só vale no cliente desktop (`LANTERNIST_QUOTA_LIMIT`).
- **Tela web não é responsiva.** Teste em 390 × 844 mostrou layout de 900 px com rolagem horizontal. A promessa “Android + Termux” da landing é operacional (rodar o stack local), não uma experiência mobile adaptada.
- **Landing ainda aponta para checkout fictício.** `landing/script.js` mantém `KIWIFY_CHECKOUT_URL = "https://pay.kiwify.com.br/COLE-SEU-LINK-AQUI"`. A página não está pronta para tráfego real de vendas.

### Média prioridade

- **Dois clientes, duas implementações.** O desktop PySide e a bancada web têm fluxos sobrepostos (Radar, roteiros, publicação, resultados) com diferenças de nomenclatura e estágio. O README agora explica os dois, mas a manutenção duplicada pode gerar divergência; o contrato de `video/TTS.md` e a ordem visual das abas do inspetor web já não são idênticos (checklist/roteiro de stages prioriza rough cut antes de TTS; abas visuais mostram “3. Narração” antes de “4. Rough cut”).
- **Arquivo temporário sem rastro de uso.** `web/server/.tmp-align-whisperx-remote.ts` contém caminho hardcoded e nomes de episódios; não é importado por nenhum módulo. É candidato a remoção após confirmação do autor.
- **Caminhos pessoais remanescentes.** `lanternist/integrations/zinekit_adapter.py` usa `/home/cookie/Documents/tools/zinekit` como padrão; há outros scripts assumindo `$HOME` e `~/.lanternist`. São aceitáveis para uso local, mas precisam de documentação ou parametrização para distribuição.
- **Ordem visual das etapas x ordem de gates.** O backend e `video/TTS.md` tratam o rough cut antes do TTS final; a navegação do inspetor web exibe as abas “3. Narração” e “4. Rough cut” nessa ordem, embora o seletor automático de etapa priorize o rough cut. A lógica de produção está no caminho correto, mas o rótulo pode confundir quem segue a ordem visual das abas.
- **O `npm run build` não produz um servidor de produção documentado.** O build gera `web/dist` (Vite) e o backend é iniciado por `tsx`; não há script `start` nem `npm run preview` documentado que una os dois de forma estável. Para uso local, a via documentada continua sendo `npm run dev`.

### Baixa prioridade

- **Segredos locais em texto claro.** `~/.lanternist/secrets.json` usa `chmod 600`, mas não há keyring do sistema; um processo do mesmo usuário consegue ler. O comentário em `core/secrets.py` já assume que um keyring poderia substituir a implementação.
- **Sem `LICENSE`.** O repositório não define licença de código. Antes de qualquer publicação pública de fonte, licenciamento precisa ser decidido.
- **Workspace grande.** `video/out/` tem ~71 GB e o workspace sem caches tem ~4,9 GB. `StoragePage` ajuda na limpeza de `video/out`, mas não há política de retenção automática (ver auditoria de armazenamento anterior).
- **Sem testes de UI.** O único teste web é typecheck/build; os defeitos de `nextAction` e do provedor em Preferências passaram por não haver teste de comportamento da UI.
- **`quota_limit` e chaves provider-specific:** o `.gitignore` cobre `.env`, mas o app não carrega `.env` automaticamente; a documentação precisa deixar isso explícito. O README novo diz que as variáveis devem ser exportadas pelo shell.

## Verificação de segredos — detalhamento

- Nenhum `.env`, `.env.*`, `.pem`, `*.key`, `credentials*.json`, `client_secret*.json` ou `token*.json` dentro do projeto (fora de `~/.lanternist` e `~/.lanternist-web`, que são perfis locais ignorados).
- Nenhum dos 6 valores sensíveis dos arquivos locais (`settings.json`, `secrets.json`, `client_secret.json`) foi encontrado em texto nos arquivos do projeto.
- O projeto contém nomes de variáveis e referências a caminhos de token, mas não valores.
- Permissões revisadas: `~/.lanternist` e `~/.lanternist-web` são `700`; tokens web e `secrets.json` são `600`. O ajuste de `client_secret.json` e `settings.json` para `600` foi aplicado localmente, sem versionar os arquivos.

## Testes executados

```text
python -m pytest -q
55 passed

cd web && npm run typecheck
tsc -b --pretty   (sem erros)

cd web && npm run build
vite 6.4.6 → web/dist

npm audit
5 moderate (gaxios → rimraf → glob/minimatch), após npm audit fix
```

O `pytest` precisou ser instalado em `.venv` para a execução; ele já está listado em `requirements.txt`. O teste de fumaça do cliente desktop instanciou `MainWindow` em modo offscreen e confirmou 9 páginas, sem interação real de display.

## Limites da auditoria

- Não houve teste de upload, thumbnail, edição de descrição ou agendamento no YouTube real.
- Não houve chamada paga a Gemini Batch, teste de cota real do YouTube ou uso de Groq/WhisperX contra contas reais nesta rodada; apenas leitura pública do canal pelo YouTube Data API.
- Não houve verificação jurídica das licenças de imagens, músicas ou trechos de terceiros.
- Não houve auditoria de segurança ofensiva, teste de penetração ou revisão linha a linha de todos os scripts de render.
- O teste mobile foi feito em Chrome com viewport de 390 × 844, não em Android/Termux real.

## Próximos passos recomendados

1. Autenticar `gh` em uma conta autorizada e decidir se o GitHub público será apenas o exemplo do lower third ou também a documentação/fonte. Se for o projeto inteiro, definir licença e revisar dados pessoais/caminhos antes do push.
2. Corrigir o carregamento do provedor em Preferências e usar o `quota_limit` persistido no backend web; adicionar testes de UI para ambos.
3. Adicionar uma política de retenção/limpeza assistida para `video/out/` e migrar segredos para keyring quando disponível.
4. Unificar o contrato de stages entre `video/TTS.md`, abas do inspetor e `production.json`.
5. Antes de tráfego real, substituir a URL de checkout da landing pela URL oficial da Kiwify.
6. Se o uso em celular for prioridade de produto, criar layout responsivo (ou uma versão simplificada) em vez de depender de rolagem horizontal.
