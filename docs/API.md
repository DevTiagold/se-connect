# API de salas

## Interface pública

| Método e rota | Entrada | Resultado para uma requisição válida |
| --- | --- | --- |
| `POST /api/rooms` | `{ "name": "...", "proof": "..." }` | 201. Cria uma sala e entrega a sessão e a credencial do criador. |
| `GET /sala/[roomId]/api` | Identificador no caminho | 200 e `{ "roomId": "..." }` se a reunião estiver ativa. |
| `POST /sala/[roomId]/api` | `{ "action": "join", "name": "...", "proof": "..." }` | 200. Admite o convidado e entrega sua sessão e credencial. |
| `POST /sala/[roomId]/api` | `{ "action": "resume" }` | 200 com credencial para a identidade do cookie válido ou `null` para exibir a pré-entrada. |
| `POST /sala/[roomId]/api` | `{ "action": "reconnect" }` | 200 com credencial para a identidade da sessão ativa. 401 com `session_expired` se ela não puder ser recuperada. Salas encerradas ou expiradas retornam 410. |
| `POST /sala/[roomId]/api` | `{ "action": "leave" }` | 200 e `{ "roomId": "..." }`. Remove a conexão individual, revoga a sessão da aplicação e expira o cookie. |
| `POST /sala/[roomId]/api` | `{ "action": "close" }` | 200 e `{ "roomId": "..." }`. Exige a sessão do criador, exclui a sala no LiveKit e expira o cookie do solicitante. |

Uma credencial contém `{ "roomId", "creatorId", "token", "url", "screenSharing" }`. O token autoriza ingresso, inscrição, publicação de `microphone` e publicação de dados (`canPublishData`) na sala indicada, com validade inicial de até 120 segundos. `screenSharing` indica se a sala oferece o fluxo experimental de autorização temporária para tela. O navegador solicita autorização ao iniciar cada captura. O convite contém apenas a origem da aplicação e `/sala/[roomId]`. O cookie assinado `seconnect_meeting` tem o caminho da sala, atributos HttpOnly e SameSite=Lax, e Secure em HTTPS.

As operações `screen-status`, `screen-reserve`, `screen-publish` e `screen-release` usam o mesmo POST e exigem sessão da sala. As três mutações recebem o identificador de tentativa `attempt`. Veja o [contrato de apresentação](EXCLUSIVE_SCREEN_SHARING.md).

Os POSTs exigem JSON de até 4 KiB e `Origin` igual à origem da aplicação. Quando presente, `Sec-Fetch-Site` precisa indicar `same-origin`. Nomes são normalizados e limitados a 60 caracteres. O `roomId` tem 32 caracteres hexadecimais minúsculos. O navegador gera um `proof` aleatório de 64 caracteres hexadecimais para repetir a mesma solicitação de criação ou entrada por até cinco minutos. Mantenha esse valor junto à solicitação que o originou.

As respostas usam `Cache-Control: private, no-store` e `Referrer-Policy: no-referrer`. Erros contêm `{ "error", "message" }`. Códigos comuns incluem 400 para solicitação inválida, 401 para ação sem sessão válida, 403 para origem ou papel recusado, 404 para sala desconhecida, 409 para sala lotada ou conflito de retentativa, 410 para sala recentemente encerrada ou expirada e 503 para falha de comunicação ou configuração. A presença chega diretamente do SDK do LiveKit.

## Prova de conceito exclusiva de desenvolvimento

`POST /preview/livekit/api` aceita apenas `{ "roomId": "..." }`, com cookie HttpOnly assinado por um processo confiável. A identidade, o nome, a sala e as permissões são determinados no servidor. A resposta 200 contém apenas `{ "token": "...", "url": "..." }`. Uma sessão ausente, expirada ou de outra sala recebe 401. Uma sala ausente recebe 404 após autorização. Falhas de configuração ou comunicação retornam 503 com mensagem genérica. As respostas usam `Cache-Control: private, no-store` e `Referrer-Policy: no-referrer`.

A criação, a consulta e a exclusão das salas da prova de conceito acontecem no processo Node da suíte. Em produção, a rota da prova de conceito retorna 404.
