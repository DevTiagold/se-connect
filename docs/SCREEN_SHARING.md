# Compartilhamento de tela

A Etapa 06 é experimental, para desenvolvimento local. A branch `feat/screen-sharing` parte da `origin/main` em `a4ff866`, que contém a Etapa 05 pelo PR #4. O controle exclusivo de uma apresentação por sala continua previsto para a Etapa 07.

## Captura, publicação e recepção

Selecione **Qualidade da tela**, clique em **Compartilhar tela** e escolha uma origem no seletor nativo. O navegador e o sistema determinam a disponibilidade de monitor, janela e aba. O SDK chama `getDisplayMedia` a partir do clique, com áudio de sistema desligado. O cancelamento volta ao estado pronto para uma nova tentativa. [Compartilhamento de tela no LiveKit](https://docs.livekit.io/transport/media/screenshare/) · [Opções de captura do SDK 2.26.2](https://docs.livekit.io/reference/client-sdk-js/interfaces/ScreenShareCaptureOptions.html) · [Especificação Screen Capture](https://www.w3.org/TR/screen-capture/).

O servidor concede publicação da fonte `screen_share` somente quando o Next.js roda em desenvolvimento e os endpoints administrativo e de sinalização do LiveKit usam loopback. A credencial continua vinculada à sala e conserva a publicação de microfone. Vídeo de webcam e áudio de tela ficam fora da concessão. A apresentação e o áudio de voz usam a mesma conexão LiveKit.

O cliente recebe a publicação de tela selecionada e continua inscrito no áudio de microfone dos demais participantes. Se houver publicações concorrentes, a apresentação exibida é a da menor identidade de participante. O apresentador pode parar a própria transmissão enquanto outro vídeo estiver selecionado. Essa regra determina a exibição no cliente. A autoridade de publicação exclusiva será implementada na Etapa 07.

## Qualidade e adaptação

O seletor aplica o perfil na próxima captura. As dimensões e os FPS são tetos solicitados. O navegador pode entregar uma origem menor ou outro enquadramento, conforme o monitor, a janela, a aba e o suporte da plataforma. O cliente usa o vídeo da origem sem ampliar artificialmente sua resolução.

| Perfil | Dimensões solicitadas | FPS | Teto da camada principal | Referência para camada inferior |
| --- | --- | ---: | ---: | --- |
| Econômico | 1280 × 720 | 15 | 1,5 Mbit/s | 640 × 360, 3 FPS e 0,2 Mbit/s |
| Equilibrado, padrão | 1920 × 1080 | 30 | 5 Mbit/s | 1280 × 720, 5 FPS e 0,8 Mbit/s |
| Alta nitidez | 2560 × 1440 | 15 | 6 Mbit/s | 1280 × 720, 15 FPS e 1,5 Mbit/s |
| Ultra HD | 3840 × 2160 | 15 | 8 Mbit/s | 1920 × 1080, 15 FPS e 2,5 Mbit/s |

Os dois primeiros tetos e as referências de camada inferior vêm dos presets de tela do LiveKit. Para 1440p e 4K, os tetos locais de 6 e 8 Mbit/s foram escolhidos em torno dos 7 Mbit/s que o SDK usa no preset de resolução original. A taxa de 15 FPS reduz o custo da captura para priorizar detalhe. São parâmetros iniciais, sujeitos à medição em redes representativas. Se uma origem ou perfil falhar, selecione **Econômico** ou outra origem e reinicie a captura.

O vídeo usa VP8, prioridade de resolução sob degradação, `contentHint: "detail"` e simulcast com camada inferior baseada no perfil. Adaptive Stream usa o tamanho visível do elemento para solicitar uma camada, e Dynacast reduz trabalho nas camadas sem assinantes. A camada inferior efetiva é dimensionada a partir da resolução e proporção da captura. O codec da voz permanece Opus. [Opções de publicação do SDK](https://docs.livekit.io/reference/client-sdk-js/interfaces/TrackPublishOptions.html) · [Inscrição e Adaptive Stream](https://docs.livekit.io/transport/media/subscribe/).

O painel recolhível **Métricas da apresentação** lê estatísticas reais do navegador durante a apresentação. Ele mostra dimensões da captura local, dimensões e FPS do RTP quando informados, bitrate calculado pelo SDK e perdas de pacotes quando disponíveis. No emissor, as dimensões correspondem à maior camada reportada. No receptor, correspondem à camada recebida. Nenhum quadro ou amostra é armazenado pela aplicação.

## Exibição, tela cheia e ciclo de vida

A apresentação ocupa a área central e usa `object-fit: contain` para preservar a proporção. O nome e a indicação de apresentação acompanham a publicação. O painel de participantes pode ser recolhido, e o chat visual continua disponível. O botão **Tela cheia** usa a API do navegador. **Sair da tela cheia** ou Esc devolve a vista normal. Quando a API é indisponível ou recusa a solicitação, a aplicação amplia a apresentação dentro da página.

Use **Parar compartilhamento** ou o controle do navegador para liberar a origem. A captura também é interrompida ao sair, encerrar a sala, atualizar a página ou desmontar a interface. Uma tentativa de reconexão completa interrompe o compartilhamento local. Uma nova captura requer novo clique.

Use Chrome ou Edge para a primeira homologação. Firefox, Safari e dispositivos móveis exigem validação própria de captura, seletor, resolução e tela cheia. A captura requer contexto seguro. O loopback local é a configuração desta etapa. Uma implantação por endereço externo exigiria HTTPS e WSS, além dos requisitos de publicação exclusiva e operação previstos no roteiro.

## Validação

A integração usa Chromium e LiveKit real no Docker. Somente a entrada do seletor é substituída por um canvas explicitamente sintético. A suíte verifica a publicação administrativa, vídeo recebido e decodificado, dimensões RTP, VP8, áudio simultâneo, tela cheia, isolamento, saída e encerramento. Em duas medições locais com **Alta nitidez**, a captura e a maior camada codificada foram de 2560 × 1440 com captura a 15 FPS. O receptor obteve 1280 × 720, cerca de 12–13 FPS e 581–665 kbps nas janelas medidas. A camada e a taxa variam com as condições. Os perfis Equilibrado e Econômico também foram exercitados com fontes de teste. Ultra HD teve as opções de captura e publicação verificadas em teste unitário.

Para homologar manualmente, compartilhe um documento com texto pequeno, uma planilha, código ou um desenho técnico em monitor, janela e aba. Compare a nitidez no painel e em tela cheia, e observe as métricas com redes e monitores diferentes. Confirme voz nos dois sentidos e pare a tela pelo controle nativo e pelo botão do Se Connect. Teste as transições de saída, atualização e reconexão. As medições sintéticas cobrem transporte e comportamento observável. A legibilidade percebida, o desempenho em 4K e os demais navegadores ainda precisam de validação com pessoas e dispositivos reais.
