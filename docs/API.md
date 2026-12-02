# API de salas

## Interface pública durante a transição

| Método e rota | Entrada | Resultado para uma requisição válida |
| --- | --- | --- |
| `POST /api/rooms` | `{ "name": "...", "proof": "..." }` | 503 `meeting_unavailable` |
| `GET /sala/[roomId]/api` | Identificador da sala | 503 `meeting_unavailable` |
| `POST /sala/[roomId]/api` | `{ "action": "join", "name": "...", "proof": "..." }` ou `{ "action": "heartbeat" }`, `leave`, `close` | 503 `meeting_unavailable` |

Os caminhos e esquemas públicos foram mantidos. O serviço da Etapa 03 foi substituído. A página de um convite bem formado mostra o aviso de transição. As respostas 503 jamais fornecem um ID novo, participantes ou cookies.

Os POSTs exigem JSON de até 4 KiB e `Origin` igual à origem da aplicação. Quando presente, `Sec-Fetch-Site` precisa indicar `same-origin`. Nomes são normalizados e limitados a 60 caracteres. `roomId` tem 32 caracteres hexadecimais minúsculos. `proof` tem 64 caracteres hexadecimais e pertence ao contrato histórico de retentativa do formulário. Entradas inválidas retornam 400 e origens recusadas retornam 403.

## Prova de conceito exclusiva de desenvolvimento

`POST /preview/livekit/api` aceita apenas `{ "roomId": "..." }`, com cookie HttpOnly assinado por um processo confiável. A identidade, o nome, a sala e as permissões são determinados no servidor. A resposta 200 contém apenas `{ "token": "...", "url": "..." }`. Uma sessão ausente, expirada ou de outra sala recebe 401. Uma sala ausente recebe 404 após autorização. Falhas de configuração ou comunicação retornam 503 com mensagem genérica. As respostas usam `Cache-Control: private, no-store` e `Referrer-Policy: no-referrer`.

A criação, a consulta e a exclusão administrativa acontecem no processo Node autorizado da suíte e não têm endpoint público. Em produção, a rota da prova de conceito retorna 404.
