# Chat da reunião

Abra ou recolha o painel pelo botão **Chat** na barra da reunião. Com o painel fechado, o botão conta as mensagens recebidas dos demais participantes. Ao abrir, o contador zera, o campo recebe foco e a lista rola para a mensagem mais recente. Use **Enter** ou **Enviar mensagem** para enviar e **Shift + Enter** para inserir uma quebra de linha. As mensagens próprias aparecem alinhadas à direita. As de outras pessoas exibem o nome de ingresso, um identificador curto da conexão autenticada e o horário local de recebimento.

## Transporte e validação

O navegador usa `LocalParticipant.publishData` com entrega confiável e o tópico `se-connect.chat.v1`, na sala LiveKit existente. O pacote contém apenas um UUID e texto. O LiveKit Server 1.13.11 atribui a identidade do remetente à conexão que publicou o pacote, e o LiveKit Client 2.26.2 disponibiliza o participante remoto no evento `DataReceived`. O chat aceita pacotes de participantes conhecidos da sala e obtém a identidade e o nome do SDK. Nomes visíveis podem se repetir e o identificador curto ajuda a distinguir os participantes. O React exibe o texto com as quebras de linha, sem interpretá-lo como HTML. [Dados do LiveKit](https://docs.livekit.io/transport/data/packets/) · [Atribuição no LiveKit 1.13.11](https://github.com/livekit/livekit/blob/v1.13.11/pkg/rtc/participant.go#L2414-L2431)

O JWT de ingresso permite publicar dados na própria sala. A permissão de alterar o próprio nome pelo SDK permanece desabilitada. As concessões de mídia continuam restritas ao microfone no ingresso e à tela quando o coordenador autoriza a apresentação. As pendências sobre [JWTs renovados](EXCLUSIVE_SCREEN_SHARING.md#validação-e-limites) e [vídeo sob congestionamento](STREAMING_PERFORMANCE.md) seguem aplicáveis.

O campo aceita até 1.000 unidades UTF-16, com rejeição de texto em branco. O navegador aceita até cinco mensagens em dez segundos por remetente, tanto no envio pela interface quanto na recepção. As validações também limitam o pacote a 6.500 bytes. Esses limites moderam o chat exibido pelo navegador. A política geral de tráfego do servidor LiveKit fica fora dessa validação. O canal preserva a ordem dos pacotes confiáveis de cada remetente. Cada aba exibe os eventos na ordem em que os aceita, deduplica pelos últimos 1.000 pares de autor e UUID e guarda até 200 mensagens.

## Histórico e conexão

| Situação | Comportamento |
| --- | --- |
| Recolher e reabrir o painel | A aba conserva as mensagens e o rascunho. |
| Reconexão automática na mesma aba | A aba conserva as mensagens já aceitas e o rascunho. Novos envios aguardam a conexão ativa. O SDK pode retransmitir pacotes em trânsito. |
| Falha de envio | A interface informa a falha e mantém o rascunho para uma nova tentativa. O sucesso indica aceitação pelo SDK, sem confirmação de leitura pelo destinatário. |
| Atualizar a página, retomar após desconexão definitiva ou entrar pela primeira vez | O histórico começa vazio. |
| Sair, encerrar a sala ou desmontar a tela | O navegador descarta o histórico local. |

O histórico reside na memória da aba. Mensagens anteriores ficam nas abas que já as receberam. A aplicação dispensa banco de dados, armazenamento local, sincronização de histórico e recuperação de mensagens enviadas durante uma ausência.

Uma conexão aberta com um JWT anterior à concessão de dados mantém a permissão original enquanto estiver ativa. O LiveKit renova o JWT a partir das permissões da conexão. Com a aplicação atualizada, recarregar a página solicita uma nova credencial pela sessão autenticada. Em desenvolvimento, a recarga de código aplica a implementação atual do coordenador aos registros de sala ativos. As atualizações de permissão de tela preservam a concessão de dados que estiver vigente na conexão. [Renovação de JWT no LiveKit 1.13.11](https://github.com/livekit/livekit/blob/v1.13.11/pkg/service/roommanager.go#L1085-L1118)

A Etapa 08 foi integrada pelo PR #9, após o encerramento do PR #8 sem merge. O retorno manual da Etapa 09 emite uma credencial com a concessão de dados atual quando a sessão ainda é válida. O SDK preserva o contexto local durante a reconexão na mesma instância. [Reconexão e retorno manual](RECONNECTION.md)

## Homologação

Inicie o LiveKit e o Next.js conforme o [README](../README.md). Crie uma sala e abra o convite em outro perfil do navegador. Recolha o painel no segundo participante, envie duas mensagens e confira o contador. Reabra o painel, responda com texto multilinha e verifique autoria, horário e rolagem. Compare o histórico após atualizar e ao abrir o convite em um terceiro perfil. Verifique o chat durante uma conversa por voz e uma apresentação e encerre pelo botão do criador.

O Playwright exercita as jornadas de chat reais em `tests/integration/chat.spec.ts`. A suíte usa navegadores independentes e o LiveKit do Docker, incluindo entradas inválidas do SDK, isolamento por sala e interrupção da sinalização. O cenário de apresentação também usa áudio sintético e chat simultâneos.
