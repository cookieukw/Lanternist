# Blueprint de produção motion do Lanternist

Este documento registra a arquitetura editorial do pipeline. Ele é uma diretriz
do produto e também uma referência para os agentes que geram roteiro, composição
e edição.

## Pipeline

```text
roteiro estruturado
→ assets em camadas
→ timeline declarativa
→ crítica de ritmo e legibilidade
→ edição de áudio
→ render local ou provedor externo configurado
→ cards de validação
→ aprovação
```

O sistema não deve aceitar o primeiro render. Cada execução salva roteiro, plano,
crítica, correções, assets e resultado em `~/.lanternist/runs/`.

## Camadas

Cada take pode conter:

- fundo e textura;
- assets principais;
- recortes e elementos gráficos;
- tipografia cinética;
- legendas sincronizadas;
- transição;
- trilha e efeitos;
- grade final.

Camadas devem ter função narrativa. Não adicionar decoração em cantos ou etiquetas
técnicas apenas para preencher espaço.

## Escala

Jobs de produção podem rodar em paralelo com limite configurável. Renderização em
nuvem só entra por adapter oficial configurado pelo usuário. O Lanternist não
simula navegador, não contorna autenticação e não assume que um MCP existe sem
documentação e credenciais válidas.

## Áudio semântico

O plano deve marcar transições, impactos, whooshes, silêncio e música. Um agente
de áudio pode sugerir posições, mas as sugestões passam pela mesma revisão do
roteiro e da timeline.
