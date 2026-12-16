# Coordenação da apresentação por sala

A apresentação continua experimental. Ela está disponível em desenvolvimento com endpoints loopback e, por habilitação explícita, na homologação Docker de produção restrita a loopback com WSS local. A reunião usa a mesma conexão LiveKit para voz e tela, com coordenação efêmera em um processo Next.js. [Habilitação local](PRODUCTION_SETUP.md#compartilhamento-de-tela)

## Autorização e concorrência

O JWT de ingresso concede apenas a fonte `microphone`. O primeiro clique em **Compartilhar tela** solicita ao backend uma reserva. O servidor autentica o cookie da sala, confere o SID da reunião e exige um participante conectado. A serialização por sala garante que uma única tentativa seja aceita quando os pedidos chegam juntos. Cada reserva vincula sessão, SID do participante e identificador aleatório de tentativa. Pedidos concorrentes recebem HTTP 409, e salas diferentes têm reservas independentes.

**Selecionar tela** chama o seletor nativo diretamente a partir de um novo gesto. Depois da captura, o cliente pede permissão para publicar. O servidor verifica a mesma reserva e o SID e usa `UpdateParticipant` para adicionar `screen_share`, preservando o microfone. O cliente aguarda a atualização de permissões do SDK antes de publicar. O áudio da tela permanece desabilitado, e os perfis, a codificação, as métricas e a tela cheia preservam o comportamento da Etapa 06. [API LiveKit](https://docs.livekit.io/reference/other/roomservice-api/) · [Credenciais e permissões](https://docs.livekit.io/frontends/reference/tokens-grants/)

## Estados

| Estado | Comportamento |
| --- | --- |
| Disponível | Novas solicitações são aceitas. |
| Solicitação em andamento | O cliente aguarda a resposta do backend. |
| Reservada | O titular pode abrir o seletor ou cancelar. Outros participantes veem quem está preparando a apresentação. |
| Iniciando | A captura e a publicação estão em andamento. O backend confirma o estado ativo ao observar a track no LiveKit. |
| Ativa | Os clientes exibem o titular e se inscrevem na track correspondente. |
| Encerrando | A vaga continua bloqueada até uma leitura administrativa confirmar a remoção da permissão e da track. |
| Indisponível ou falha de captura | A interface informa a condição. Cancelamento do seletor e falhas liberam a reserva. |

Os clientes conectados consultam o estado a cada dois segundos e atualizam a apresentação com os eventos de tracks do SDK. Cada consulta autenticada reconcilia o estado com o LiveKit. A varredura existente roda a cada minuto quando não há consultas. A reserva para o seletor dura até 90 segundos e a publicação tem até 20 segundos para aparecer depois do início da autorização. Uma perda de resposta pode atrasar a liberação até a reconciliação. A interface conserva os demais controles e o áudio enquanto outro participante apresenta.

## Liberação e retomada

O botão do Se Connect, o fim da captura nativa, o cancelamento e a falha soltam a captura local e solicitam a liberação. Sair desconecta o participante, e encerrar exclui a reunião. Uma conexão que desaparece ou muda de SID deixa de ser titular. Durante uma reconexão completa, a captura local é interrompida e uma nova apresentação exige outro clique. Uma interrupção restrita à sinalização pode manter a mídia e a reserva enquanto o mesmo SID e a track ainda forem observados.

O servidor confirma a remoção da publicação e da permissão em uma nova leitura antes de conceder a vaga seguinte. Em falhas administrativas, a próxima consulta repete a reconciliação. Identidades com permissões ou tracks de tela fora da reserva são tratadas como estado em encerramento. O coordenador tenta retirar o acesso adicional preservando `microphone`.

## Validação e limites

Os testes unitários usam dispositivos, cliente e API simulados. A integração usa Chromium e LiveKit real no Docker para concorrência HTTP, mudança de titular, permissões observadas no servidor, isolamento, cancelamento, saída, encerramento e áudio simultâneo. A entrada de vídeo é um canvas sintético e a voz usa fontes de teste. A legibilidade em telas reais, a entrega sustentada em alta resolução, a acessibilidade assistiva e as interrupções em redes reais exigem homologação humana.

O LiveKit self-hosted pode renovar o JWT de uma conexão ao alterar suas permissões. A revogação por `UpdateParticipant` remove a fonte da conexão corrente, mas um JWT renovado e já emitido pode permanecer válido. A reconciliação é periódica e não substitui uma autoridade de mídia que valide cada publicação no momento da admissão. O mesmo limite se aplica a alterações externas ao coordenador e a falhas administrativas com resultado incerto. A garantia da etapa cobre solicitações coordenadas e a verificação da remoção anterior. A garantia integral do RF‑08 permanece parcial. Antes de produção, é preciso validar uma autoridade que impeça publicação concorrente mesmo com credenciais renovadas e revisar o custo de consultas administrativas por sala. [Ciclo de tokens self-hosted](https://docs.livekit.io/frontends/reference/tokens-grants/#self-hosted-deployments)
