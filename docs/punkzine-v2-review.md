# Revisão da demo Punkzine v2

Composição refeita do zero. Saída: 360×640, 24 fps, 20 segundos.

## Alterações

- Quatro ilustrações PNG transparentes: ideia, navegador, anotações e timeline.
- Cinco janelas independentes com entrada escalonada.
- Recortes com bordas rasgadas e textura de impressão.
- Texto em tiras curtas, sem repetir texto já presente nos assets.
- Seis cenas com relógio local e duração compartilhada com Root.
- Efeitos de papel sintetizados localmente; sem locução nesta versão.
- Sem geração de assets ou render na inicialização do desktop.

## Verificação

TypeScript verificado. MP4 renderizado com um worker. Frames extraídos do MP4
e inspecionados em uma folha de contato: sem recortes fora do quadro, títulos
legíveis e estilos de asset consistentes. As imagens de revisão usam amostragem;
frames de entrada podem mostrar elementos parcialmente revelados.

## Limites

Ainda não há alinhamento com uma voz gravada. O ritmo é um animatic audiovisual
de demonstração, não uma edição sincronizada de todo o roteiro aprovado.
