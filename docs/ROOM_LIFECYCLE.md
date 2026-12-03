# Ciclo de vida de salas

## Recursos nativos

| Recurso | Uso e limites |
| --- | --- |
| `CreateRoom`, `ListRooms`, `DeleteRoom` | A administração cria salas explícitas com nome de 128 bits aleatórios, confirma seu SID e as exclui pelo ID. A exclusão desconecta os participantes. |
| `ListParticipants`, `GetParticipant` | Consultas de admissão e diagnóstico. A presença do navegador usa eventos do SDK. |
| `RemoveParticipant`, `UpdateParticipant` | Operações administrativas para expulsão ou atualização atômica das permissões do participante conectado. Na instalação self-hosted, tokens previamente emitidos continuam válidos até expirar. |
| Metadados | Podem carregar informação transitória e visível conforme o recurso. A PoC evita usá-los para segredos, autoridade ou coordenação concorrente. |
| Capacidade, `empty_timeout`, `departure_timeout` | 10 participantes configuráveis por sala na aplicação, 300 s para primeiro ingresso e 20 s após a saída do último participante. Capacidade representa conexões do LiveKit. |
| Criação automática | `room.auto_create: false`. Tokens de participantes omitem a concessão `roomCreate`. |

Referências oficiais de [salas](https://docs.livekit.io/intro/basics/rooms-participants-tracks/rooms/), [API administrativa](https://docs.livekit.io/reference/other/roomservice-api/) e [tokens](https://docs.livekit.io/frontends/reference/tokens-grants/).

## Sessões e reinicialização

Na prova de conceito, somente o processo de teste com o segredo da aplicação provisiona o cookie HttpOnly e SameSite=Lax. O cookie é isolado por contexto com duração efetiva de cinco minutos verificada no servidor. Cada sessão vincula sala, identidade aleatória e nome de teste. O backend recusa alterações e reutilização em outra sala e emite JWT de até 120 s, limitado à validade da sessão. Os clientes podem ingressar, inscrever-se e enviar dados de teste. A publicação de mídia e a administração são negadas. Um cookie assinado se mantém válido no prazo após reinício do Next.js com o mesmo segredo, desde que o LiveKit retenha a sala. Rotacionar o segredo invalida cookies da PoC. Reiniciar o LiveKit descarta salas e conexões.

Na Etapa 04, o backend cria a sala no LiveKit antes de emitir a sessão do criador. Cada sessão pública usa cookie assinado HttpOnly e SameSite=Lax, com Secure sob HTTPS, isolado pelo caminho da sala e vinculado a um registro revogável em memória. A validade máxima da sessão é de 12 horas, limitada na prática pela existência da reunião. Atualizar a página reemite a credencial para a mesma identidade; nomes iguais podem pertencer a identidades distintas. Cada navegador usa uma sessão por sala, compartilhada entre abas. O link carrega somente o ID aleatório da sala.

O limite padrão é de dez conexões. A admissão serializada conta conexões observadas administrativamente e reservas associadas a tokens iniciais de até 120 segundos. A saída pelo botão remove a conexão e revoga a sessão na aplicação. Se o criador usar **Sair**, a reunião continua enquanto houver participantes, e o papel de criador permanece associado à sessão revogada. Uma aba fechada preserva a sessão até que expire, para permitir o retorno durante a reunião. As reservas de credenciais recentes podem ocupar vagas até seu prazo terminar.

O LiveKit remove uma sala vazia após 300 segundos sem primeiro ingresso, ou 20 segundos após a última saída. O backend descarta seus registros ao constatar a ausência da sala em uma requisição ou na reconciliação de SIDs feita a cada minuto. Encerramentos e expirações recentes deixam apenas o ID e o motivo por cinco minutos para informar quem abrir o convite novamente. Depois desse prazo, o convite aponta para uma sala desconhecida.

Reiniciar o Next.js descarta os registros de autorização e impede retomada, admissão e emissão de novas credenciais nas salas anteriores. Se o LiveKit continuar em execução, conexões já estabelecidas podem seguir até a saída e a expiração nativa da sala. Reiniciar o LiveKit descarta conexões e salas, e o coordenador invalida registros cujos SIDs desaparecem. Após reinicialização completa, crie outra reunião e compartilhe um novo convite.

Na Etapa 05, recuperar uma sessão mantém a identidade do participante e inicia a nova página com o microfone desligado. Saída individual, exclusão da sala, desconexão definitiva e desmontagem da interface liberam a mídia local. Em interrupções temporárias, o SDK tenta recuperar a mídia na mesma conexão e respeita a ação de desligar a captura. O [guia de áudio](AUDIO.md) descreve o comportamento e as limitações de navegador.

## Encerramento e tokens antigos

A prova de conceito verifica primeiro que um token legítimo permite conexão. Com um participante ainda conectado, chama `DeleteRoom`, confirma a desconexão e a ausência da sala e tenta entrar diretamente no LiveKit com o JWT ainda válido. O teste exige rejeição por sala inexistente e confirma que a tentativa deixou a sala ausente. Em paralelo, a outra sala permanece conectada. A emissão no backend também deve recusar novas credenciais após a exclusão.

Na validação local com Docker Desktop no Windows e LiveKit 1.13.11, três clientes Chromium conectaram-se em duas salas e o par na primeira sala trocou dados WebRTC nos dois sentidos. A sinalização recusou o JWT adulterado com 401. Após `DeleteRoom`, o JWT efetivamente usado na primeira conexão permaneceu válido na verificação criptográfica e recebeu 404 ao tentar entrar. A sala não foi recriada e o terceiro cliente continuou conectado à outra sala.

Na sala pública, apenas o criador pode iniciar a exclusão. O coordenador serializa essa operação com a admissão e bloqueia novas credenciais assim que inicia o encerramento. Se o resultado da exclusão ficar incerto, o estado de encerramento é mantido e a reconciliação tenta concluir a exclusão do mesmo SID. O Compose usa `auto_create: false` e os tokens de ingresso omitem `roomCreate`.

A revogação da sessão da aplicação impede novas emissões para aquela sessão. Tokens LiveKit já emitidos ou renovados seguem as regras de validade do servidor self-hosted enquanto a sala existir. A cobertura da conexão em redes instáveis, da renovação de tokens e de falhas concorrentes em condições reais continua pendente da investigação avançada. O compartilhamento exclusivo depende de uma política adicional de publicação.

## Compartilhamento exclusivo

Na Etapa 06, a credencial de desenvolvimento local permite a fonte `screen_share` e a aplicação escolhe deterministicamente uma apresentação para exibir quando há concorrência. A captura exige interação no seletor nativo. Ao parar, sair, atualizar, encerrar a sala, desconectar ou iniciar uma reconexão completa, o cliente libera a captura local. Uma nova apresentação exige novo clique. Consulte o [guia de tela](SCREEN_SHARING.md).

O LiveKit aceita `canPublish` e `canPublishSources`. Para exclusividade futura, a política deve emitir tokens padrão que permitam apenas as origens necessárias, por exemplo `microphone`, e manter `screen_share` e `screen_share_audio` fora dos tokens de entrada. Conceder a origem de tela em tempo de execução via `UpdateParticipant` somente ao titular da reserva. Uma lista de origens vazia deve ser validada contra a semântica do servidor. Usar `canPublish: false` quando nenhuma publicação for permitida.

Serializar concessões e revogações por sala em um coordenador de processo único, com uma geração por concessão. Reconciliar eventos de publicação, remoção e desconexão com o estado administrativo. Antes de conceder ao próximo titular, confirmar que o anterior perdeu a permissão e que suas tracks de tela saíram. Em caso de timeout, falha parcial ou estado incerto, manter novas concessões bloqueadas. O estado da interface é apenas um reflexo dessa autorização do servidor.

A inspeção do código de 1.13.11 mostra que alterações de claims disparam renovação de token. O novo JWT inclui as permissões vigentes e usa, no mínimo, o TTL interno de renovação, mesmo quando o token inicial usou prazo menor. A revogação por origem remove tracks desautorizadas da conexão atual. No self-hosted, a revogação por si só deixa utilizáveis os tokens já emitidos que contêm a concessão ampliada. [Renovação no servidor](https://github.com/livekit/livekit/blob/v1.13.11/pkg/service/roommanager.go) e [aplicação das permissões](https://github.com/livekit/livekit/blob/v1.13.11/pkg/rtc/participant.go).

A coordenação de tela depende de um mecanismo verificável que impeça um JWT renovado de restaurar a concessão após a transferência. As alternativas a avaliar são retirar origens de tela das credenciais reutilizáveis ou impor exclusividade na autoridade de publicação antes de aceitar cada track. Testar credenciais renovadas, tracks já ativas, troca sob corrida e reconexão após desconexão inesperada. A exclusividade segue sem homologação e exige revisão arquitetural antes do merge.
