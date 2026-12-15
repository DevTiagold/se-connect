# Experiência da reunião e reconexão

O navegador usa o mecanismo de reconexão do LiveKit Client 2.26.2. Durante a recuperação automática, o Se Connect mantém a mesma instância de sala. O backend continua usando sessões assinadas e coordenação em memória. [Conexão e reconexão no LiveKit](https://docs.livekit.io/intro/basics/connect/)

## O que a interface informa

| Estado | Origem e efeito |
| --- | --- |
| Conectando | O navegador está abrindo a conexão inicial. |
| Conectado | O SDK confirmou a conexão. |
| Qualidade boa ou reduzida | O evento de qualidade do participante local indicou `Good`, `Excellent` ou `Poor`. A interface só atualiza o indicador após 1,5 s para filtrar oscilações. |
| Conexão instável | O SDK indicou `Lost` enquanto a sala ainda consta como conectada. A interface pausa novas ações de mídia e envio de chat. |
| Reconectando | O SDK indicou tentativa de restaurar a sinalização ou de reconstruir a conexão de mídia. O painel descreve a tentativa em andamento. |
| Desconectado | A instância anterior libera os recursos. A aplicação consulta se a reunião continua aberta e apresenta a opção de retorno quando cabível. |
| Sessão expirada | O retorno manual não encontrou uma sessão ativa e autenticada nesta sala. O participante pode voltar à pré-entrada para escolher se deseja entrar novamente. |
| Reunião encerrada ou expirada | O LiveKit ou o backend confirmou que a sala terminou. A tela informa o motivo e oferece retorno à página inicial. |
| Serviço indisponível | A aplicação informa a falha de comunicação e permite repetir a tentativa quando a reunião ainda pode estar ativa. |

Os indicadores usam eventos reais do SDK. As medidas de resolução, FPS, bitrate e quando disponível RTT continuam no painel da apresentação.

## Retorno manual

Depois da desconexão definitiva, **Tentar novamente** solicita `reconnect` à API da reunião. O coordenador verifica a sala, o SID, o cookie e o registro efêmero. Uma sessão válida recebe nova credencial para a mesma identidade, com as permissões vigentes de microfone e dados. Se a sessão não puder ser recuperada, o usuário escolhe voltar à pré-entrada. Reuniões encerradas ou desaparecidas rejeitam o retorno. Reiniciar o processo de coordenação descarta os registros de sala e sessão.

## Áudio, tela e chat

- **Áudio.** O SDK gerencia as publicações e assinaturas durante a retomada automática. O controlador conserva dispositivos e preferência de microfone na mesma conexão. É possível desligar um microfone ativo durante a tentativa. Um retorno manual após desconexão começa com microfone desligado. Ativar a captura exige um novo clique e permissão do navegador.
- **Tela.** Uma interrupção somente de sinalização pode preservar a publicação e a reserva. Uma reconexão completa pelo SDK interrompe a captura da tela e solicita a liberação da reserva. O servidor reconcilia a ausência do apresentador e a revogação da permissão. Uma nova captura exige novo gesto. Os cinco perfis e o painel de métricas permanecem experimentais em desenvolvimento local. Em navegadores móveis, o seletor para compartilhamento pode estar indisponível ou oferecer menos origens. [Compartilhamento de tela](SCREEN_SHARING.md) · [Limites de exclusividade](EXCLUSIVE_SCREEN_SHARING.md)
- **Chat.** As mensagens já recebidas, o contador e o rascunho permanecem na mesma aba durante a reconexão automática. O envio aguarda a conexão. A aceitação da mensagem pelo SDK não confirma o recebimento ou leitura pelos demais. A página começa com histórico vazio depois de uma atualização completa ou após o retorno manual de uma desconexão definitiva. [Chat da reunião](CHAT.md)

## Validação e homologação

Os testes de integração usam Chromium e LiveKit reais. A interrupção de sinalização fecha o WebSocket de um navegador, sem interromper deliberadamente o caminho WebRTC. Os cenários medem progressão RTP, manutenção da track de tela, recuperação do chat, identidade após retorno manual, isolamento e encerramento durante a interrupção. O cenário de perda sustentada de sinalização aguarda o limite de tentativas do SDK. A mídia dos testes utiliza fontes sintéticas.

A matriz NetEm no CI Linux restringe o tráfego UDP de mídia do contêiner e mede o comportamento durante e depois do congestionamento. No Windows, a matriz usa a rede local sem NetEm. Os dois tipos de teste cobrem caminhos diferentes. A homologação humana ainda precisa verificar troca de Wi-Fi e rede móvel, microfones e saídas físicas, inteligibilidade com voz e tela simultâneas, captura em outros navegadores e leitor de tela. A exclusividade com JWT renovado continua como bloqueador da publicação de tela em produção.

A Etapa 10 registra a progressão do vídeo e do áudio em janelas de aproximadamente 1 s nos primeiros 10 s após retirar a restrição e de 5 s nos 50 s seguintes. O primeiro intervalo com quadros delimita a retomada e a sequência de intervalos mostra a recuperação de resolução e FPS. [Resultados da recuperação](PERFORMANCE_AND_STABILITY.md#recuperação-após-congestionamento)
