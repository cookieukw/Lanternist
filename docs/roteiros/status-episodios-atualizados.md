# Status dos episódios — fonte de verdade

**Atualizado em:** 18 de novembro de 2026  
**Substitui para consulta operacional:** `revisao-humanizer-10-novos.md`  
**Regra:** este arquivo separa a temporada nova dos episódios antigos já
publicados. Antes de gerar TTS, mini ou master, conferir esta tabela.

**Checagem factual detalhada:** `docs/roteiros/checagem-factual-episodios-novos.md`.

**Checagem dos roteiros adicionais recentes:**
`docs/roteiros/checagem-factual-roteiros-adicionais.md`.

> Importante: o arquivo de roteiros adicionais contém drafts/leads fora da
> temporada oficial. A fila oficial continua sendo somente a tabela dos dez
> episódios abaixo; não somar os dois conjuntos.

## Temporada nova — dez pautas

| # | Episódio | Humanizer | Factual | Visual | TTS/master | Mini Kokoro | Próxima ação |
|---:|---|---|---|---|---|---|---|
| 01 | Ashgabat | concluído | pendente | concluído | master técnico existente; publicação bloqueada | pendente | gerar mini de revisão se a pauta continuar na fila |
| 02 | Estrada com postes | concluído | corrigido, ainda exige conferência documental | rough cut corrigido | TTS/master anteriores desatualizados | pendente | gerar novo mini Kokoro a partir do roteiro e rough cut atuais |
| 03 | Cemitério | concluído | **bloqueado** | bloqueado | bloqueado | não gerar | escolher cemitério, cidade, endereço e documentos |
| 04 | Amsterdam | concluído | pendente de fontes históricas/licenças | **master técnico existente** | master técnico existente; publicação bloqueada | pendente, se ainda for necessário para a revisão | não tratar como visual pendente |
| 05 | Kuwait / Madinat al-Hareer | concluído | **bloqueado até fechar status atual** | bloqueado | bloqueado | não gerar | confirmar status oficial datado |
| 06 | Masdar City | concluído | pendente de números com ano/definição/fonte | pendente | pendente | não gerar ainda | fechar números e fontes primárias |
| 07 | Lavasa | concluído | pendente de processo, tribunal e status atual | pendente | pendente | não gerar ainda | fechar documentação jurídica e factual |
| 08 | Copenhague / autoestradas | concluído | **bloqueado** | bloqueado | bloqueado | não gerar | identificar plano, mapa e cronologia documental |
| 09 | Minneapolis skyways | concluído | pendente de datas, extensão e efeitos | pendente | pendente | não gerar ainda | fechar fontes municipais/arquivos |
| 10 | Utrecht | concluído | mais avançado; ajustar cronologia e custos | pendente | pendente | não gerar ainda | finalizar visual e fontes |

### Fila atual de mini

Não iniciar automaticamente a fila inteira. Os minis só podem ser feitos depois
de factual, roteiro humanizado, rough cut, merchan e revisão visual.

Fila operacional conhecida:

1. **Ashgabat** — pode ser preparado como mini de revisão, mas continua com
   publicação bloqueada pela checagem factual.
2. **Estrada com postes** — precisa do mini novo porque o TTS/master anterior
   ficou desatualizado depois da correção do caso para Hyderabad, Sindh,
   Paquistão.
3. **Amsterdam** — já possui master técnico; não marcar como “visual pendente”.
   Só gerar mini se a revisão manual ainda for necessária para esta rodada.

## Episódios antigos — já publicados

Estes não entram na fila de minis novos e não devem ser regenerados por engano:

- `01-whittier-cidade-de-um-predio`
- `02-osaka-rodovia-dentro-do-predio`
- `03-londres-predio-que-derrete-carros`
- `04-rjukan-cidade-que-comprou-o-sol`
- `05-jacarta-capital-que-afunda`
- `06-ordos-cidade-pronta-e-vazia`
- `07-seul-cidade-que-devolveu-o-rio`
- `08-brasilia-plano-perfeito`
- `09-chongqing-casa-que-nao-saiu`
- `10-gravina-ponte-para-lugar-nenhum`

Os arquivos em `video/out/tts-review/` pertencem a essa leva antiga. Eles são
revisões com voz, não minis da temporada nova.

## Fora da fila dos dez novos

- `escada-para-o-nada`: piloto/projeto separado, com checkpoints iniciais
  aprovados; não misturar com a tabela da temporada nova.

## Contrato de geração

- Kokoro local (`pm_alex`) somente para o mini.
- WAVs Kokoro ficam isolados em `audio/kokoro-mini/` e nunca substituem WAVs
  Gemini em `audio/tts/`.
- Whisper alinha a voz do mini e fornece o timing das legendas.
- O texto das legendas deve vir do roteiro aprovado; o Whisper fornece timing,
  não deve introduzir erros de reconhecimento na tela.
- Mini sai em proxy 640×360, com voz e legenda queimadas.
- Nenhum Gemini final, master ou publicação antes da aprovação manual do mini.
- Antes de qualquer lote, usar esta tabela e passar os slugs explicitamente; não
  inferir a fila olhando apenas para `video/out/tts-review/`.

## Fontes de status

- `docs/roteiros/revisao-humanizer-10-novos.md`
- `docs/roteiros/auditoria-factual-10-novos.md`
- `docs/roteiros/pipeline-temporada-nova.md`
- `video/episodios/*/production.json`
