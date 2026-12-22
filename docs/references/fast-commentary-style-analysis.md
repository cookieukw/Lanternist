# Análise de edição — referência de comentário

**Vídeo de referência:** vídeo de referência fornecido pelo usuário

**Título observado:** "O FIM DA PLAY STORE". 

## Fonte e medição

- arquivo baixado para a análise: `znacker.mp4`;
- duração: 602,541 s;
- fonte: 3840×2160, 60 fps, AV1, áudio Opus estéreo;
- legenda automática em português baixada para contextualizar a fala;
- análise visual feita quadro a quadro em proxy 160×90 a 60 fps, sem usar o
  material como asset de produção;
- os três recortes completos estão em `/tmp/opencode/fast-commentary-analysis/proxies/`.

## Janelas analisadas

1. **Abertura:** 00:00,000–02:00,000.
2. **Centro do vídeo:** 04:01,271–06:01,271.
3. **Terceiro terço, primeira metade:** janela central de dois minutos,
   06:31,906–08:31,906. A primeira metade do terceiro terço tem 100,4 s; por
   isso a janela inevitavelmente atravessa 9,8 s da metade seguinte.

Dados completos de detecção: `frame-analysis-60fps.json` no diretório de análise.

| Recorte | Mudanças candidatas | Mudanças fortes | Mediana entre eventos |
|---|---:|---:|---:|
| Abertura | 47 | 28 | 1,61 s |
| Centro | 24 | 11 | 1,38 s |
| Terceiro terço | 18 | 10 | 2,83 s |

Os eventos são diferenças de imagem, não uma afirmação de que cada pico seja um
corte seco. Zoom, blur, troca de tela e flash também produzem evento. Os painéis
`events/*-hard-events.jpg` mostram três quadros em torno dos picos mais fortes.

## Gramática observada

### Abertura

- começa com cartão preto e tipografia condensada, antes de explicar o tema;
- alterna imediatamente entre telefone, anime, meme, avaliação de loja,
  captura de aplicativo e personagens recortados;
- a imagem resolve a piada antes da fala terminar;
- usa zoom radial, blur de entrada e cortes secos para transformar uma troca de
  asset em punchline;
- logos e cartões de projeto aparecem como prova social e como gag visual;
- o vídeo não esconde a montagem: a troca brusca é parte da personalidade.

### Centro

- a tela do aplicativo ocupa a maior parte do quadro e conduz a explicação;
- capturas verticais são mostradas com mão, aparelho ou blur lateral, em vez de
  esticar a interface para preencher a tela;
- cartões e telas brancas interrompem o fundo escuro para separar uma afirmação;
- inserts de reação e imagens de arquivo entram no meio da demonstração, não só
  entre blocos;
- o vídeo usa texto grande e curto para marcar mudança de assunto;
- a publicidade e o pedido de apoio ficam integrados ao mesmo assunto da
  comunidade, sem virar uma vinheta isolada.

### Terceiro recorte

- a demonstração vira navegação: filtros, busca, ficha de aparelho, avaliação e
  lista de jogos aparecem em sequência;
- o mesmo app é repetido em diferentes estados para provar que a função existe;
- memes recortados funcionam como comentários do editor, com fundo simples e
  entrada curta;
- gameplay e screenshots entram como evidência, mas são sempre cortados para
  o ponto que a fala está explicando;
- erros e telas vazias não são escondidos: viram parte da narrativa de teste;
- o fechamento mistura interface, personagem, gameplay e gag final, em vez de
  terminar apenas com o apresentador falando.

## Regras extraídas para o Lanternist

1. A cada 1,5–3 s, procurar uma mudança visual real. Não cortar por obrigação:
   manter a tela de produto quando ela é a evidência.
2. Para cada afirmação, escolher uma função visual: prova de tela, comparação,
   reação, gag, contexto ou transição.
3. Usar um acento de cor por bloco. O vídeo observado usa roxo/rosa para a
   identidade do app, verde para estado positivo e vermelho/amarelo para erro,
   alerta ou reprovação.
4. Capturas verticais ficam em moldura própria, com blur lateral ou mãos reais;
   nunca deformar a interface.
5. Texto grande serve para punchline ou estado. Texto pequeno fica restrito à
   interface que está sendo mostrada.
6. Memes devem durar o suficiente para serem lidos, mas sair antes de virarem
   ilustração decorativa.
7. Inserir uma troca de textura a cada bloco: UI, foto, meme, gameplay, cartão
   tipográfico ou personagem recortado.
8. O merchan precisa nascer do assunto do episódio e voltar para a ação; não
   usar "uma pausa rápida" como corte editorial.
9. Erros, carregamentos e páginas vazias podem ser usados se forem parte da
   experiência real. Não fabricar erro para imitar o ritmo.
10. O humor vem do contraste entre a fala séria e a imagem inesperada; não de
    uma legenda explicando a própria piada.

## Molde do Lanternist

Usar o molde real `documentary` como base de composição landscape. O perfil
`fast-commentary` é uma camada de direção sobre esse molde:

- `scene_seconds`: 1,5–3,0 para comentário e gag; 4–8 para demonstração de UI;
- `camera`: zoom curto, punch-in, pan mínimo e corte seco;
- `caption`: texto grande apenas nos termos que a fala entrega;
- `asset_roles`: `ui-proof`, `reaction-cutout`, `meme`, `gameplay`,
  `context-photo`, `title-card`;
- `transition`: hard cut por padrão; blur/flash somente quando a mudança pede
  energia;
- `audio`: corte e entrada visual devem acompanhar a palavra-punchline, não uma
  batida musical inventada.

Esta análise descreve decisões de montagem. Não autoriza reutilizar o vídeo,
as capturas, os memes, os logos ou os assets do vídeo de referência.
