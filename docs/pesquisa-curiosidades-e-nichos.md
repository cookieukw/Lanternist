# Curiosidade aleatória: 10 ideias de vídeo e 15 nichos de canal

**Data da coleta:** 5 de novembro de 2026
**Fonte:** YouTube Data API v3 via módulo `Researcher` do Lanternist
**Universo analisado:** 30 buscas em português (BR), formato longo, janela de 2 anos, até 2 páginas por busca, 1.062 resultados brutos e 1.022 vídeos únicos
**Filtro de leitura:** canais abaixo de 400 mil inscritos, ordenados por views/inscritos

---

## Como ler os scores

O motor do Lanternist calcula o outlier assim:

```
score = (0.45 × relativo + 0.35 × velocidade + 0.20 × proporção por inscrito) × fator de amostra
```

- **relativo**: views do vídeo contra a mediana do próprio canal
- **velocidade**: views por dia desde a publicação
- **proporção por inscrito**: views ÷ inscritos do canal
- **fator de amostra**: confiança, sobe conforme o canal tem mais vídeos na amostra

Para as ideias de vídeo abaixo eu recalculei com a mesma lógica, mas usando percentil dentro do conjunto de 10 candidatos. Isso deixa os scores comparáveis entre si, não com o resto do YouTube.

Para os nichos, o score é composto:

```
score do nicho = 0.40 × prova de outlier
              + 0.25 × demanda
              + 0.20 × espaço livre (saturação invertida)
              + 0.15 × facilidade de produção
```

**Ratio** = views do melhor vídeo ÷ inscritos do canal no momento da coleta. É o número mais honesto pra dizer "esse canal furou a bolha".

---

## Parte 1 — 10 ideias de vídeo sobre curiosidade aleatória

Formato: pergunta única, resposta em 8 a 12 minutos, sem lista numerada, sem "top 10".

| # | Score | Views | Subs do canal | Ratio | Velocidade | Canal de referência | Ideia |
|---|---|---|---|---|---|---|---|
| 1 | **96** | 3.504.536 | 19.500 | 179,7× | 47.359/dia | BAD | **Como o amendoim nasce?** |
| 2 | **86** | 5.631.659 | 73.000 | 77,1× | 46.161/dia | Larissa Navarro | **Por que a cigarra faz esse barulho?** |
| 3 | **68** | 7.503.291 | 128.000 | 58,6× | 15.697/dia | Minuto Aéreo | **Por que companhias aéreas jogam aviões no mar?** |
| 4 | **59** | 2.447.768 | 67.700 | 36,2× | 18.544/dia | Kairus | **Por que o mapa de 1587 não deveria existir?** |
| 5 | **46** | 2.429.896 | 69.900 | 34,8× | 5.436/dia | Curism | **Como o micro-ondas esquenta sem fogo?** |
| 6 | **46** | 31.809 | 207 | 153,7× | 57/dia | Curiosidade curiosa | **O que a Última Ceia esconde?** |
| 7 | **45** | 2.126.359 | 131.000 | 16,2× | 23.892/dia | Med de Bolso | **O que acontece quando você estala os dedos?** |
| 8 | **42** | 153.190 | 2.500 | 61,3× | 226/dia | Outros Tempos | **Por que ninguém sorria nas fotos antigas?** |
| 9 | **32** | 3.034.410 | 4.320.000 | 0,7× | 5.057/dia | Aviões e Músicas | **Pra que serve o furinho na janela do avião?** |
| 10 | **30** | 881.194 | 53.400 | 16,5× | 3.882/dia | Wolf Explorador | **Por que a barata sobrevive a tudo?** |

### O que cada uma tem de aproveitável

**1. Como o amendoim nasce?** — o outlier mais forte de todos: um canal de 19,5 mil inscritos fez 3,5 milhões. O gancho é visual e absurdo pra quem nunca viu: o amendoim não nasce pendurado, ele enterra a flor. Funciona porque a resposta é inacreditável e cabe em 30 segundos de explicação.

**2. Por que a cigarra faz esse barulho?** — o exemplo que você deu já tem prova de demanda. O detalhe que segura o vídeo não é o som, é o corpo: a cigarra tem órgão só pra fazer barulho, e o som pode passar de 100 decibéis. Tem gente que usa "cigarra explode de tanto cantar" como gancho.

**3. Por que companhias aéreas jogam aviões no mar?** — 7,5 milhões. Parece ilegal, é procedimento. O título vende uma contradição e o vídeo entrega burocracia, o que é ainda melhor.

**4. Por que o mapa de 1587 não deveria existir?** — 2,4 milhões num canal de 67 mil. Formato mistério + mapa antigo + uma anomalia específica. É o mesmo motor do canais de referência, só que com cartografia.

**5. Como o micro-ondas esquenta sem fogo?** — dois canais diferentes furaram com o mesmo tema (2,4M e 2,0M). O tema é universal, o objeto está na casa de todo mundo e quase ninguém sabe explicar. Um dos vídeos fez 2 milhões em 14 dias.

**6. O que a Última Ceia esconde?** — 153× o tamanho do canal, com 31 mil views. Prova de que o nicho de pintura funciona até com canal de 207 inscritos. É a ponte direta pro canais de referência.

**7. O que acontece quando você estala os dedos?** — 2,1 milhões. Curiosidade de corpo, resposta curta, todo mundo já fez. O nicho "Med de Bolso" vive disso.

**8. Por que ninguém sorria nas fotos antigas?** — três canais pequenos atacaram o mesmo tema na mesma semana, sinal de pauta quente. A resposta certa (tempo de exposição, não tristeza) contraria o senso comum, e contradizer o senso comum é o que gera comentário.

**9. Pra que serve o furinho na janela do avião?** — 3 milhões num canal grande. Ratio baixo, mas mostra que a pergunta funciona em qualquer escala. Serve como vídeo de entrada pra canal novo porque a resposta é simples e visual.

**10. Por que a barata sobrevive a tudo?** — 881 mil. Curiosidade "nojenta", que é uma categoria inteira: aranha, barata, mosquito, parasita. O asco faz clique e a explicação faz o vídeo ser compartilhado.

### Padrão de título que aparece em todos

- começa com **"Por que"**, **"Como"** ou **"O que"**
- cita um objeto ou bicho concreto, nunca um conceito
- promete uma contradição: "não deveria existir", "sem fogo", "sobrevive a tudo"
- não usa número, não usa "top", não usa "você não sabia"

---

## Parte 2 — 15 nichos de canal

Critério: um assunto estreito, visual, com perguntas infinitas e pelo menos um canal pequeno que furou a bolha em português.

| # | Score | Nicho | Canal-referência | Subs | Melhor vídeo | Views | Ratio | Formato que está ganhando |
|---|---|---|---|---|---|---|---|---|
| 1 | **84** | Segredos em pinturas | canais de referência | 3.390 | Como ninguém percebeu isso por 130 anos? | 239.164 | 70,5× | "Como alguém pintou isso?" + anomalia escondida |
| 2 | **83** | Aves domésticas (calopsita) | canais de referência | 270 | 7 erros de iniciante que deixam sua calopsita brava | 36.433 | 134,9× | erro/sinal + promessa de solução |
| 3 | **83** | Animais bizarros e híbridos | Professor Capivara | 1.620 | Cada animal híbrido mais estranho explicado em 12 min | 234.548 | 144,8× | "Cada X explicado em N minutos" |
| 4 | **82,5** | Animais extintos | Bio Alfa | 4.830 | Cada predador extinto explicado em 9 min | 603.912 | 125,0× | catálogo comentado |
| 5 | **82** | Plantas carnívoras e botânica bizarra | ExplícameYA! | 3.320 | Cada planta carnívora famosa explicada em 9 min | 792.469 | 238,7× | catálogo + "armadilha" |
| 6 | **81,5** | Insetos e artrópodes | The Survives | 8.080 | Cada tipo de mosca e suas doenças em 15 min | 782.504 | 96,8× | catálogo + perigo |
| 7 | **81** | Mapas antigos e fronteiras | Kairus | 67.700 | O mapa de 1587 que não deveria existir | 2.447.768 | 36,2× | mistério histórico |
| 8 | **80,7** | Fotografias antigas | Outros Tempos | 2.500 | Éramos mais felizes antigamente? | 153.190 | 61,3× | foto + pergunta social |
| 9 | **78,8** | Símbolos e logotipos | RockVerso | 3.950 | 10 símbolos famosos e controversos do rock | 505.586 | 128,0× | objeto + história escondida |
| 10 | **77,9** | Arquitetura e cidades | Arquiteta Karis | 3.420 | O que Seul fez que outras cidades podem fazer | 172.717 | 50,5× | decisão urbana + comparação |
| 11 | **75,7** | Livros e documentos proibidos | CurioFlash | 2.860 | Por que o Livro de Enoque não está na Bíblia? | 164.797 | 57,6× | texto antigo + exclusão |
| 12 | **75** | Aviação e acidentes | CronoCast | 15.200 | O maior acidente da história da aviação | 1.940.032 | 127,6× | caso + engenharia |
| 13 | **74,3** | Construções antigas | Ecos da Antiguidade | 8.920 | 6 construções milhares de anos à frente | 187.973 | 21,1× | lista curta + impossibilidade |
| 14 | **74** | Astronomia e céu noturno | Noites Cósmicas | 4.270 | 250 fatos sobre o universo para dormir | 748.005 | 175,2× | compilado longo / sleep content |
| 15 | **74** | Moedas e cédulas | Numismática JF | 152.000 | Garimpe comigo | 2.903.684 | 19,1× | achado + valor |

### Detalhe dos cinco melhores

**1. Segredos em pinturas — 84**
O canais de referência tem 3.390 inscritos, 22 vídeos e 511 mil views totais. Um único vídeo fez 239 mil. O canal inteiro é construído em cima da mesma pergunta: "como alguém pintou isso?". Depois vem a anomalia: um detalhe que ninguém viu por 130 anos, um rosto escondido, um erro de perspectiva. Não é aula de história da arte. É detetive olhando tela. Produção: imagens de domínio público em altíssima resolução, zoom lento, narração. Dá pra fazer no computador, sem sair de casa.

**2. Aves domésticas — 83**
A canais de referência tem 270 inscritos e um vídeo com 36 mil views. Isso é 135 vezes o tamanho do canal. O nicho é bom porque o público é dono de animal, tem dúvida urgente e assiste até o fim. O formato vencedor não é curiosidade solta, é erro + solução: "7 erros que deixam sua calopsita brava". Depois vem comportamento: "os 9 sons e o que ela está tentando dizer". Produção: gravação própria do bicho, texto na tela, sem cenário.

**3. Animais bizarros — 83**
O Professor Capivara tem 1.620 inscritos e 234 mil views com "cada animal híbrido mais estranho explicado em 12 minutos". O formato é uma mina: um vídeo, vários bichos, cada um com nome, imagem e uma frase de por que ele é estranho. BichoInsanoS fez 838 mil com "cada cor de gato explicado em 10 minutos". É reaproveitável até o infinito e barato de produzir.

**4. Animais extintos — 82,5**
Bio Alfa: 4.830 inscritos, 603 mil views. Mundo das Fábulas: 2.840 inscritos, 654 mil views com "7 animais extintos que talvez ainda existam". O nicho mistura paleontologia com mistério. Tem acervo visual pronto, tem polêmica (ressurreição, avistamentos) e tem gancho fácil: "esse bicho existiu de verdade e parece Photoshop".

**5. Plantas carnívoras — 82**
ExplícameYA!: 3.320 inscritos, 792 mil views — o maior ratio de toda a coleta, 238×. VerdeMente fez 63 mil com 373 inscritos. O nicho é visualmente irresistível: armadilha fechando, inseto sendo digerido. E quase não tem canal brasileiro dedicado. Dá pra produzir com footage de banco de imagens, timelapse e macro.

### Os que eu evitaria como primeiro canal

- **Moedas (74)** — funciona, mas o público é colecionador e o conteúdo é de garimpo/valor. Exige acervo e credibilidade. Numismática JF tem 152 mil inscritos e faz views modestas fora do outlier.
- **Astronomia (74)** — saturado de canais grandes e de cortes de podcast. Noites Cósmicas fura com formato sleep, que é outro jogo.
- **Aviação (75)** — Aviões e Músicas domina o imaginário e tem 4,3 milhões de inscritos. Dá pra entrar, mas por acidente/caso, não por curiosidade genérica.

---

## Parte 3 — O que os dados mostram

### 1. O formato "Cada X explicado em N minutos" é o maior outlier de 2026

Apareceu em cinco nichos diferentes, sempre com canal pequeno e view alta:

- cada planta carnívora — 238× o canal
- cada animal híbrido — 145×
- cada predador extinto — 125×
- cada tipo de mosca — 97×
- cada tipo de inseto estranho — 43×

É um formato de catálogo: o espectador sabe exatamente o que vai receber, pode pular pro bicho que interessa e ainda assim assiste até o fim porque cada bloco é curto. Funciona melhor que "top 10" porque não tem ranking pra discordar.

### 2. Canal pequeno não é desvantagem nesse nicho

Metade dos outliers veio de canais com menos de 10 mil inscritos. O algoritmo não está distribuindo por tamanho de canal, está distribuindo por retenção. E esses formatos têm retenção alta porque são visualmente simples e têm promessa clara no título.

### 3. Título de curiosidade não é título de lista

Os que furaram evitam número e evitam "top". Preferem:

- uma pergunta com contradição: "por que ninguém sorria?"
- uma impossibilidade: "o mapa que não deveria existir"
- uma inversão: "como o micro-ondas esquenta sem fogo"

### 4. Duração

Os outliers ficaram entre 8 e 15 minutos. Os compilados de 1 hora funcionam, mas são outro produto (sleep, companhia, fundo). Pra começar, 8 a 12 minutos é a faixa segura.

### 5. A ponte com o seu canal

O canais de referência é o caso mais próximo do que você quer fazer: canal novo, 22 vídeos, uma pergunta por vídeo, imagem estática com zoom e narração. Não exige jogar nada, não exige aparecer, não exige equipamento. E o tema pintura permite falar de história, dinheiro, religião e política sem virar aula.

---

## Recomendação de sequência

1. **Teste 3 vídeos do nicho de pinturas** em 2 semanas. Se um passar de 20 mil views com canal abaixo de 1 mil inscritos, dobra a aposta.
2. **Rode o mesmo teste em aves domésticas** se você tiver ou puder gravar o bicho. É o nicho com maior ratio e menor concorrência em português.
3. **Guarde o formato "cada X explicado"** como plano B de crescimento: é o mais barato de produzir e o mais previsível em retenção.
4. **Não misture os nichos no mesmo canal.** O canais de referência funciona porque só fala de pintura. Um canal que alterna pintura, calopsita e mapa morre no meio.
