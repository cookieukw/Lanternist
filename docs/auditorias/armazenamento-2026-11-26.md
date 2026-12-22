# Auditoria de armazenamento — 26/11/2026

## Resumo

- workspace: aproximadamente 37 GB;
- `video/`: aproximadamente 34 GB;
- `video/out/`: aproximadamente 33 GB;
- `video/out/tts-review/`: aproximadamente 9,3 GB;
- `web/node_modules/`: aproximadamente 571 MB.

## Organização atual

- `docs/roteiros/`: roteiros, gates e auditorias. A aba de Roteiros agora filtra gates e documentos sem manifesto.
- `video/episodios/<id>/`: manifesto, áudio, assets e estado de produção por episódio.
- `video/out/`: masters, rough cuts, minis, previews e diretórios temporários de render.
- `web/`: aplicação, servidor e dependências locais.
- `.lanternist/`: dados locais e segredos, protegido pelo `.gitignore`.

## Proteção existente

O `.gitignore` ignora `video/out/`, áudio dos episódios, caches, builds, `node_modules`, `.env` e `.lanternist`. Isso evita versionar binários e segredos, mas não reduz o uso do disco.

## Riscos encontrados

- rough cuts e masters coexistem sem uma política de retenção;
- diretórios de trabalho do ffmpeg permanecem em `video/out/`;
- previews TTS ocupam vários gigabytes;
- `publication.json` não guarda o ID do vídeo publicado no YouTube, então não é seguro concluir automaticamente que um master pode ser apagado;
- não existe tela para revisar arquivos, tamanho, origem, status de publicação e retenção.

## Regra recomendada para o futuro gerenciador

1. nunca apagar automaticamente um master sem confirmação explícita;
2. permitir limpeza individual com caminho, tamanho e motivo visíveis;
3. oferecer limpeza segura de previews, rough cuts e diretórios temporários;
4. proteger arquivos associados a episódios sem status de publicação confirmado;
5. registrar cada exclusão em log local;
6. manter masters publicados apenas quando o usuário confirmar o ID ou o status do YouTube.

Nenhum arquivo foi apagado nesta auditoria.
