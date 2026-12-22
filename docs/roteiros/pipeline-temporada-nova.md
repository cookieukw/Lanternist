# Pipeline da temporada nova

## Ordem obrigatória

1. **Factual:** conferir datas, números, causalidade, status atual e licenças.
2. **Humanizer:** revisar o roteiro falado com `humanizer-pt-br`, eliminando
   fórmulas como "não é X, é Y", aberturas artificiais e merchans que cortam o
   assunto.
3. **Rough cut:** montar a imagem com assets licenciados e diagramas próprios.
4. **Merchan:** integrar o ebook ao argumento do episódio, sem chamar de
   "pausa rápida" nem interromper a narrativa.
5. **Revisão visual:** conferir primeiro take, continuidade, merchan,
   enquadramento, créditos e ausência de imagem que contradiga a fala.
6. **Revisão manual do texto e visual:** o usuário confere duração, afirmações,
   merchan e assets antes de gerar voz. Não há aprovação automática.
7. **Gemini Batch:** gerar a voz final por segmento com Gemini e montar a faixa.
8. **Whisper:** alinhar palavras ao Gemini TTS; o resultado continua pendente de
   revisão humana.
9. **Review cut:** renderizar uma cópia separada com voz sincronizada para
   revisão. O arquivo não é master e não aprova os gates de TTS/sync/master.
10. **Aprovação humana:** revisar texto falado, ritmo, pronúncia, sync, merchan
    e assets. Só uma aprovação explícita pode avançar os gates.
11. **Master:** renderizar apenas depois das aprovações humanas necessárias.

## Gates

```text
[ ] factual
[ ] humanizer
[ ] roughcut
[ ] merchan
[ ] revisão visual
[ ] Gemini final
[ ] Whisper final
[ ] review cut revisado pelo usuário
[ ] master
```

Episódios bloqueados por falta de caso ou documentação continuam sem TTS e sem
master, mesmo que exista um lead visual forte.
