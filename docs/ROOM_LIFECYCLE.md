# Ciclo de vida de salas

## Recursos nativos

| Recurso | Uso e limites |
| --- | --- |
| `CreateRoom`, `ListRooms`, `DeleteRoom` | A administração cria salas explícitas com nome de 128 bits aleatórios, consulta pelo nome e exclui as salas de teste pelo ID. A exclusão desconecta os participantes. |
| `ListParticipants`, `GetParticipant` | Consultas administrativas de diagnóstico. A presença do navegador usa eventos do SDK. |
| `RemoveParticipant`, `UpdateParticipant` | Operações administrativas para expulsão ou atualização atômica das permissões do participante conectado. Na instalação self-hosted, tokens previamente emitidos continuam válidos até expirar. |
| Metadados | Podem carregar informação transitória e visível conforme o recurso. A PoC evita usá-los para segredos, autoridade ou coordenação concorrente. |
| Capacidade, `empty_timeout`, `departure_timeout` | 10 participantes configuráveis por sala na aplicação, 300 s para primeiro ingresso e 20 s após a saída do último participante. Capacidade representa conexões do LiveKit. |
| Criação automática | `room.auto_create: false`. Tokens de participantes omitem a concessão `roomCreate`. |

Referências oficiais de [salas](https://docs.livekit.io/intro/basics/rooms-participants-tracks/rooms/), [API administrativa](https://docs.livekit.io/reference/other/roomservice-api/) e [tokens](https://docs.livekit.io/frontends/reference/tokens-grants/).

## Sessões e reinicialização

Na prova de conceito, somente o processo de teste com o segredo da aplicação provisiona o cookie HttpOnly e SameSite=Lax. O cookie é isolado por contexto com duração efetiva de cinco minutos verificada no servidor. Cada sessão vincula sala, identidade aleatória e nome de teste. O backend recusa alterações e reutilização em outra sala e emite JWT de até 120 s, limitado à validade da sessão. Os clientes podem ingressar, inscrever-se e enviar dados de teste. A publicação de mídia e a administração são negadas. Um cookie assinado se mantém válido no prazo após reinício do Next.js com o mesmo segredo, desde que o LiveKit retenha a sala. Rotacionar o segredo invalida cookies da PoC. Reiniciar o LiveKit descarta salas e conexões.

A Etapa 04 deverá vincular cada sessão a um registro efêmero revogável, com papel de criador atribuído na criação. Usar cookie HttpOnly e SameSite, com Secure sob HTTPS, e verificar sala, identidade e papel no backend. O link de convite carrega apenas o ID aleatório da sala. O nome é apenas de exibição. A coordenação do backend descartará seus registros no reinício. A estratégia precisa definir como encerrar ou reconciliar salas que ainda existirem no LiveKit após esse reinício.

## Encerramento e tokens antigos

A prova de conceito verifica primeiro que um token legítimo permite conexão. Com um participante ainda conectado, chama `DeleteRoom`, confirma a desconexão e a ausência da sala e tenta entrar diretamente no LiveKit com o JWT ainda válido. O teste exige rejeição por sala inexistente e confirma que a tentativa deixou a sala ausente. Em paralelo, a outra sala permanece conectada. A emissão no backend também deve recusar novas credenciais após a exclusão.

Na validação local com Docker Desktop no Windows e LiveKit 1.13.11, três clientes Chromium conectaram-se em duas salas e o par na primeira sala trocou dados WebRTC nos dois sentidos. A sinalização recusou o JWT adulterado com 401. Após `DeleteRoom`, o JWT efetivamente usado na primeira conexão permaneceu válido na verificação criptográfica e recebeu 404 ao tentar entrar. A sala não foi recriada e o terceiro cliente continuou conectado à outra sala.

A solução proposta é desabilitar `auto_create`, reservar `roomCreate` para o backend, nunca reaproveitar identificadores de sala e serializar o encerramento com a admissão. O TTL curto limita o uso inicial, mas a expiração do JWT por si só não encerra uma conexão e o SDK pode receber tokens renovados. A Etapa 04 precisa exercitar separadamente reconexão automática, tokens renovados, encerramento concorrente e falha entre a atualização do estado da aplicação e a exclusão nativa.

## Compartilhamento exclusivo

O LiveKit aceita `canPublish` e `canPublishSources`. A política futura deve emitir tokens padrão que permitam apenas as origens necessárias, por exemplo `microphone`, e manter `screen_share` e `screen_share_audio` fora dos tokens de entrada. Conceder a origem de tela em tempo de execução via `UpdateParticipant` somente ao titular da reserva. Uma lista de origens vazia deve ser validada contra a semântica do servidor. Usar `canPublish: false` quando nenhuma publicação for permitida.

Serializar concessões e revogações por sala em um coordenador de processo único, com uma geração por concessão. Reconciliar eventos de publicação, remoção e desconexão com o estado administrativo. Antes de conceder ao próximo titular, confirmar que o anterior perdeu a permissão e que suas tracks de tela saíram. Em caso de timeout, falha parcial ou estado incerto, manter novas concessões bloqueadas. O estado da interface é apenas um reflexo dessa autorização do servidor.

A inspeção do código de 1.13.11 mostra que alterações de claims disparam renovação de token. O novo JWT inclui as permissões vigentes e usa, no mínimo, o TTL interno de renovação, mesmo quando o token inicial usou prazo menor. A revogação por origem remove tracks desautorizadas da conexão atual. No self-hosted, a revogação por si só deixa utilizáveis os tokens já emitidos que contêm a concessão ampliada. [Renovação no servidor](https://github.com/livekit/livekit/blob/v1.13.11/pkg/service/roommanager.go) e [aplicação das permissões](https://github.com/livekit/livekit/blob/v1.13.11/pkg/rtc/participant.go).

A coordenação de tela depende de um mecanismo verificável que impeça um JWT renovado de restaurar a concessão após a transferência. As alternativas a avaliar são retirar origens de tela das credenciais reutilizáveis ou impor exclusividade na autoridade de publicação antes de aceitar cada track. Testar credenciais renovadas, tracks já ativas, troca sob corrida e reconexão após desconexão inesperada. A exclusividade segue sem homologação e exige revisão arquitetural antes do merge.
