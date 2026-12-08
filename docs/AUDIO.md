# Áudio de reunião

## Captura e transporte

O Next.js emite uma credencial de ingresso com publicação restrita à fonte `microphone` e inscrição na sala correspondente. No desenvolvimento local, a conexão do titular da apresentação pode receber autorização temporária adicional para `screen_share`. A concessão preserva `microphone` e deixa o áudio de sistema desabilitado. Cada navegador usa a conexão LiveKit da reunião. Após autorização do usuário, o SDK captura a entrada escolhida, publica a track de microfone e recebe as tracks remotas de microfone. Cada track remota recebe um elemento de áudio associado à identidade do participante. O microfone local nunca é ligado à saída da própria aba.

O áudio utiliza Opus e o preset `AudioPresets.speech`, com limite de 24 kbit/s para a codificação de voz. A configuração solicita transmissão descontínua (DTX) e redundância (RED), conforme negociação dos navegadores. O WebRTC e o LiveKit tratam a adaptação e a recuperação de perdas do transporte. Foram preservados os parâmetros de rede da infraestrutura local. [Publicação de mídia no LiveKit](https://docs.livekit.io/transport/media/publish/) e [opções de publicação do SDK](https://docs.livekit.io/reference/client-sdk-js/interfaces/TrackPublishDefaults.html).

A captura solicita `echoCancellation`, `noiseSuppression` e `autoGainControl` ao navegador. O suporte, a configuração efetiva e o resultado dependem do navegador, do sistema e do dispositivo. A Etapa 05 usa o processamento nativo de WebRTC. [Restrições de captura na especificação W3C](https://www.w3.org/TR/mediacapture-streams/#constrainable-properties).

## Controles e dispositivos

- O microfone começa desligado. A caixa **Ativar microfone ao entrar** na pré-entrada solicita a captura depois do ingresso. Atualizar a página recupera a sessão com o microfone desligado.
- O botão **Microfone** informa a solicitação de permissão. Ao desligar, ele para a captura e retira a publicação. Se o navegador negar a permissão ou a captura falhar, a pessoa fica na reunião e pode ouvir os demais.
- Em **Configurações de áudio**, escolha a entrada padrão ou um microfone listado. Rótulos específicos podem aparecer só depois da autorização. A troca com o microfone ativo usa o reinício da track pelo SDK. Se falhar, a captura para e a interface permite selecionar outro dispositivo e reativar.
- A saída padrão do sistema é usada inicialmente. Onde `HTMLMediaElement.setSinkId` estiver disponível, é possível escolher saídas autorizadas. Navegadores que oferecem `MediaDevices.selectAudioOutput` podem abrir o seletor do próprio navegador. As permissões do site e a disponibilidade dos dispositivos condicionam as opções. [Especificação da API de saída de áudio](https://www.w3.org/TR/audio-output/).
- A lista de dispositivos é atualizada quando o SDK sinaliza mudanças, após solicitar acesso e ao abrir as configurações. Se a entrada selecionada desaparecer, a captura é desligada e a seleção volta ao padrão. Ao perder uma saída selecionada, a interface tenta retomar a saída padrão. A mudança do dispositivo padrão depende da rota exposta pelo navegador e pelo sistema, especialmente em dispositivos móveis. [Especificação de mudanças de dispositivos](https://www.w3.org/TR/mediacapture-streams/#devicechange).
- Se a reprodução automática for bloqueada, use **Habilitar áudio da reunião**. A ação chama `Room.startAudio()` com uma interação explícita.
- Na lista de participantes, o texto e o ícone mostram o estado do microfone. **Falando** e a borda em destaque refletem a atividade detectada pelo LiveKit e podem aparecer em vários participantes ao mesmo tempo.

Durante uma reconexão temporária, o SDK tenta preservar a publicação e as inscrições na mesma sala. Ainda é possível desligar um microfone ativo durante essa transição. Ao sair, após desconexão definitiva, ao encerrar a sala ou ao desmontar a interface, a captura é interrompida e os elementos de reprodução são retirados. A aplicação descarta também uma captura autorizada depois que a sala já foi fechada.

## Validação

Os testes de componentes simulam o SDK e os dispositivos para cobrir permissões, troca, desconexão e limpeza. A integração usa o LiveKit do Docker e o Chromium em modo headless completo com um arquivo PCM sintético gerado pela suíte. Confere a fonte no servidor, elementos de reprodução remota, pacotes RTP de áudio nos dois sentidos, atividade de voz, isolamento de salas, permissão negada e limpeza ao encerrar. Os controles da sala foram verificados por teclado e em telas de 320 e 1440 px. [Modo headless do Playwright](https://playwright.dev/docs/browsers#chromium-new-headless-mode).

Para homologar com pessoas, abra a mesma reunião em dois contextos e use fones de ouvido. Alterne o microfone dos dois participantes, fale em momentos alternados e simultâneos, troque a entrada e a saída e desconecte um headset USB ou Bluetooth. Repita com permissão negada e com a reprodução automática bloqueada. Confira o comportamento após atualizar a página e encerrar a reunião. Safari, Firefox, dispositivos móveis, fones Bluetooth, eco em alto-falantes, inteligibilidade e redes instáveis ainda exigem testes manuais. Os sinais sintéticos validam o transporte e os estados observáveis. A avaliação auditiva depende de pessoas e dispositivos físicos.
