# Teste ver na mesa

Cardápio em realidade aumentada. O cliente escolhe o prato e o vê sobre a própria mesa, em tamanho real, pela câmera do celular. O restaurante cadastra cada prato **enviando um vídeo dele**.

## Como funciona

```
vídeo do prato (painel enviar.html)
  → servidor confere e ajusta o vídeo (ffmpeg: até 1920x1080, até 3 min, sem áudio)
  → fotogrametria no KIRI Engine (recorte automático do prato, textura 4K, GLB)
  → servidor deixa o prato em pé, no tamanho real (largura em cm), centrado e apoiado na mesa
  → otimização com glTF Transform (até 80 mil triângulos, textura WebP 4096 px, malha Meshopt)
  → o prato aparece no cardápio (index.html)
```

Como o cliente vê o prato:
- **Android (Chrome)**: WebXR com detecção de mesa (`mesa.js`).
- **iPhone (Safari)**: AR Quick Look. Nos pratos enviados, o `<model-viewer>` gera o USDZ na hora a partir do GLB.
- **Outros aparelhos**: modo simples, com a câmera ao fundo.

## Rodar

```sh
cd servidor
npm install
npm start          # cardápio em http://127.0.0.1:8790/  •  painel em http://127.0.0.1:8790/enviar.html
npm test
```

Precisa do Node 20 ou mais novo e do `ffmpeg` (com `ffprobe`) no PATH. Sem o ffmpeg, o vídeo vai como veio, sem conferência e sem foto de capa.

### Ligar a montagem 3D de verdade (KIRI Engine)

Sem chave, o servidor roda em **simulação**: todo prato vira o açaí de exemplo e fica marcado como "(simulação)" no cardápio e no painel.

1. Crie a conta e a chave em https://www.kiriengine.app/api. A conta nova ganha 10 créditos. Cada prato custa 1 crédito (US$ 1), e a recarga mínima é de 500 créditos.
2. Salve a chave em `~/.config/teste-mesa/kiri.key` (`chmod 600`) ou use a variável `KIRI_API_KEY`. A chave nunca vai para o navegador.
3. Opcional: `KIRI_QUALIDADE=ultra|alta|media|baixa` (o padrão é alta).

Outras variáveis: `PORTA` (padrão 8790), `HOST` (padrão 127.0.0.1), `MOTOR=simulado` (força a simulação).

## Dicas para o prato sair fiel

O vídeo decide a qualidade. As dicas também aparecem no painel:
- Mesa lisa e fosca, com espaço em volta. Luz forte e espalhada, sem sol direto e sem flash.
- De 30 a 90 segundos, em 1080p ou 4K. Três voltas devagar: baixa, a 45° e de cima.
- Prato inteiro na tela o tempo todo. Molho muito brilhante e vidro confundem a fotogrametria.

Depois de pronto, abra **Conferir e ajustar** no painel. Lá dá para girar o prato, se ele veio deitado, e corrigir a largura. O ajuste é sempre refeito a partir do modelo bruto, então a qualidade não cai.

## Laboratório de luz e brilho

`laboratorio.html` compara a pizza em malha 3D com a mesma pizza em Gaussian Splatting (`modelos/laboratorio/pizza.spz`, 169 mil manchas) e tem controles de luz, brilho, relevo, cor, ACES e ambiente HDR. Não muda o cardápio. O botão **Copiar ajustes** gera os valores para usar no app. As receitas ficam em `RECEITAS`, no `laboratorio.js`.

### Visual aprovado da pizza (30/12/2026)

Os valores estão em `servidor/ferramentas-pizza/receita-pizza.json` e já foram gravados no arquivo 3D: cor nas texturas, brilho e relevo no material, reflexo do ambiente `restaurante` (`ambiente.js` e `modelos/ambientes/restaurante.hdr`). O iPhone usa `f65d1e62e840-iphone.glb`, só com a cor. O modelo sem ajuste está em `modelos/laboratorio/pizza-original.glb`. **Usar "Conferir e ajustar" na pizza pelo painel refaz o arquivo a partir do bruto e apaga esse visual.**

## Pastas

- `modelos/`: pratos que vêm com o app. A vitrine usa `bolo-morango.glb`, `bolo-cenoura.glb` e `croissant.glb`, escaneados de verdade pelo [Poly Haven](https://polyhaven.com) (licença CC0, uso comercial liberado). Hambúrguer, pizza e açaí continuam na pasta, mas saíram do cardápio. Tudo já está otimizado e os originais ficam em `modelos/originais/`. Para otimizar de novo: `npm run otimizar -- nome.glb`.
- `modelos/enviados/`: GLB e capa dos pratos enviados (público).
- `dados/pratos.json`: catálogo (público, lido pelo cardápio). `dados/videos/` e `dados/brutos/` ficam só no servidor.
- `meshopt-decoder.js`: decodificador Meshopt (meshoptimizer 1.3, MIT) para o `<model-viewer>`.

## Antes de pôr na internet

- O painel **não tem login**. Hoje o servidor só aceita conexões do próprio computador (`HOST=127.0.0.1`). Para abrir a outras pessoas, coloque login na frente do `enviar.html` e de `/api`.
- A câmera e o WebXR só funcionam em **HTTPS**.
- Os USDZ antigos da pizza (6,9 MB) e do açaí (2,7 MB) continuam como estavam. Os pratos novos não precisam de USDZ.
- Os preços do cardápio de exemplo são fictícios.
