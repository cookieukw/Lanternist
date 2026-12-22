# Rough cuts visuais — ativos

Em 28 de novembro de 2026, os 12 episódios ativos receberam um rough cut
visual sem TTS e sem legenda. A duração foi derivada da narração preparada;
ela é uma referência de montagem, não um bloqueio editorial.

## Auditoria técnica

Todos os 12 passaram:

- duração do arquivo dentro de 1 segundo do plano;
- 1280×720;
- sem trilha de áudio;
- sem quadros pretos nos oito pontos amostrados;
- assets referenciados existentes.

| Episódio | Duração | Planos | Situação |
|---|---:|---:|---|
| Aeroporto Serra da Capivara | 4:54 | 54 | OK |
| Sydney/WestConnex | 7:03 | 77 | OK |
| Caxias do Sul | 11:27 | 125 | OK |
| Fordlândia | 4:30 | 50 | OK |
| Maceió/Braskem | 5:31 | 61 | OK |
| Nova Roma do Sul | 8:34 | 94 | OK |
| Projeto Jari | 7:33 | 83 | OK |
| Santos | 6:33 | 72 | OK |
| Sete Quedas | 4:21 | 48 | OK |
| Torre de TV de Brasília | 4:14 | 47 | OK |
| Transamazônica | 4:53 | 54 | OK |
| VLT Cuiabá | 4:26 | 49 | OK |

## Arquivos

Cada episódio tem seu plano em `video/episodios/<slug>/episodio-roughcut.json`
e seu proxy em `video/out/<slug>-roughcut-sem-tts.mp4`.

Este resultado não abre o gate `roughcut`: ainda falta a aprovação visual
humana. Também não autoriza TTS, sincronização ou master.
