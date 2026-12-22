# Roteiros — Quem Desenhou Isso?

Dez episódios escritos no formato do canal: uma pergunta, um caso, uma virada e uma conta. Todos com tabela de planos, fontes e notas de produção.

**Pesquisa que originou a lista:** `docs/10-ideias-quem-desenhou-isso.md`
**Skill da pipeline:** `.agents/skills/ensaio-urbano-video/SKILL.md`

---

## Os 10 episódios

| # | Episódio | Arquivo | Duração | Evidência |
|---|---|---|---|---|
| 01 | A cidade onde todo mundo mora no mesmo prédio | `01-whittier-cidade-de-um-predio.md` | 8 min | Forte |
| 02 | A rodovia que passa dentro do prédio | `02-osaka-rodovia-dentro-do-predio.md` | 8 min | Média |
| 03 | O prédio que derrete carros | `03-londres-predio-que-derrete-carros.md` | 8 min | Forte |
| 04 | A cidade que comprou o sol | `04-rjukan-cidade-que-comprou-o-sol.md` | 8 min | Média |
| 05 | A capital que está afundando | `05-jacarta-capital-que-afunda.md` | 9 min | Média |
| 06 | A cidade pronta e vazia | `06-ordos-cidade-pronta-e-vazia.md` | 9 min | Forte |
| 07 | A cidade que devolveu o rio | `07-seul-cidade-que-devolveu-o-rio.md` | 9 min | Forte |
| 08 | Brasília: o plano perfeito no chão errado | `08-brasilia-plano-perfeito.md` | 9 min | Média |
| 09 | A casa que se recusou a sair | `09-chongqing-casa-que-nao-saiu.md` | 8 min | Fraca |
| 10 | A ponte que não liga nada | `10-gravina-ponte-para-lugar-nenhum.md` | 8 min | Média |

**Ordem de produção sugerida:** 01 → 03 → 02 → 06 → 07. Os três primeiros são os mais baratos e visuais. O 09 só entra depois que o canal tiver tração, porque a evidência de demanda é fraca.

---

## Corrente de ganchos

Cada episódio termina puxando o próximo. Se a ordem mudar, ajuste a última fala.

```
01 Whittier      → 02 Osaka         (rodovia dentro do prédio)
02 Osaka         → 03 Londres       (prédio que derrete carro)
03 Londres       → 04 Rjukan        (cidade que comprou o sol)
04 Rjukan        → 05 Jacarta       (capital que afunda)
05 Jacarta       → 06 Ordos         (cidade pronta e vazia)
06 Ordos         → 07 Seul          (cidade que demoliu a rodovia)
07 Seul          → 08 Brasília      (cidade desenhada do zero)
08 Brasília      → 09 Chongqing     (casa no meio da obra)
09 Chongqing     → 10 Gravina       (ponte que não existe)
10 Gravina       → 01 Whittier      (fecha a temporada)
```

---

## O que cada roteiro tem

1. **Cold open** com a imagem que resolve o título.
2. **A pergunta** e a resposta óbvia, que quase sempre está errada.
3. **Três atos** com a virada no meio.
4. **Merchan do ebook** entre 45% e 60% do vídeo, ligado ao assunto e com 25–35 segundos.
5. **Síntese** que responde "quem desenhou isso".
6. **Fechamento** com o gancho do próximo.
7. **Tabela de planos** com tempo, imagem e função.
8. **Fontes e checagem**, com o que ainda precisa ser confirmado.
9. **Títulos para testar**, ideia de thumbnail e riscos.

---

## Voz

O que vale para todos:

- primeira pessoa, fala de gente, frase curta no meio de frase longa;
- no máximo um aforismo por episódio;
- opinião de verdade: "eu quase cortei esse caso", "isso me incomoda", "não sei";
- nada de "é importante ressaltar", "nesse cenário", "é fundamental";
- o narrador não sabe tudo: ele pesquisa, erra e admite.

Se uma frase não passar no teste de ler em voz alta, reescreve.

## Merchan do ebook

- o produto é sempre *O Erro Está no Chão*;
- a entrada ocupa o fim do ato central, depois de uma entrega real do episódio;
- a fala muda de um roteiro para outro e termina devolvendo o espectador à história;
- um CTA só: "o link está na descrição";
- preço não entra na narração;
- o livro tem doze casos; não resumir como quatro nem sugerir que o episódio atual é capítulo se isso não estiver no sumário;
- Seul e Chongqing não são capítulos do ebook, e os roteiros dizem isso;
- capa, páginas internas e mapa entram em três ou quatro planos, sem jingle;
- revisão obrigatória pelo `humanizer-pt-br`, com nota mínima de 45/50.

---

## O que ainda falta antes de gravar

- **Checar os números marcados com "checar antes de gravar"** em cada arquivo. Principalmente: população de Kangbashi, custo da restauração de Seul, data do desfecho da casa de Chongqing e valor gasto na estrada de Gravina.
- **Escolher a voz.** Os roteiros foram escritos para fala, entre 140 e 150 palavras por minuto. Com áudio pronto, o próximo passo é alinhar os planos às palavras e re-renderizar.
- **Fechar a licença das imagens.** Wikimedia Commons exige crédito; foto de imprensa exige autorização. Onde não houver, usar satélite, Street View ou diagrama.
- **Definir a ordem final.** A corrente de ganchos assume a ordem acima.

---

## Como virar episódio renderizado

Cada roteiro pode virar um `episodio.json` no molde de `video/episodios/escada-para-o-nada/episodio.json` e rodar com:

```bash
python3 scripts/render_episodio.py video/episodios/<slug>/episodio.json
```

O schema, os movimentos e as regras de grade estão na skill `ensaio-urbano-video`.
