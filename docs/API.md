# API de salas

| Método e rota | Corpo JSON | Resultado |
| --- | --- | --- |
| `POST /api/rooms` | `{ "name": "...", "proof": "..." }` | 201, `{ "roomId": "..." }`, com cookie do criador |
| `POST /sala/[roomId]/api` | `{ "action": "join", "name": "...", "proof": "..." }` | 201 com cookie para nova admissão, ou 200 ao reutilizar uma sessão existente |
| `GET /sala/[roomId]/api` | — | 200 com `roomId`, `selfId`, `isCreator` e a lista de participantes ativos |
| `POST /sala/[roomId]/api` | `{ "action": "heartbeat" }` | 200 com o mesmo formato da consulta |
| `POST /sala/[roomId]/api` | `{ "action": "leave" }` | 200, `{ "ok": true }`, com revogação da sessão |
| `POST /sala/[roomId]/api` | `{ "action": "close" }` | 200, `{ "ok": true }`, autorizado somente para o criador |

O campo `proof` é uma sequência aleatória de 32 bytes em hexadecimal, gerada no navegador e reutilizada somente ao repetir a mesma solicitação. A sessão usa outro segredo emitido pelo servidor. Respostas JSON de sucesso carregam somente IDs e dados necessários à interface. As respostas de sala usam `Cache-Control: private, no-store`.

O POST exige `Origin` igual à origem da aplicação e `Content-Type: application/json`. O servidor também recusa `Sec-Fetch-Site` quando informado com valor diferente de `same-origin`. O corpo tem limite de 4 KiB. O nome admite até 60 caracteres após normalização. O ID da sala tem 32 caracteres hexadecimais minúsculos.

Na hospedagem, o proxy precisa encaminhar o host público e o esquema correto ao Next.js para a verificação de origem.

| HTTP | Exemplos de `error` |
| --- | --- |
| 400 | `invalid_invite`, `invalid_name`, `invalid_request` |
| 401 | `unauthorized` |
| 403 | `forbidden` |
| 404 | `room_not_found` |
| 409 | `room_full`, `request_conflict` |
| 410 | `room_expired`, `room_closed` |
| 429 | `rate_limited` |
| 503 | `not_configured`, `storage_unavailable` |

Erros retornam `{ "error": "...", "message": "..." }`. A página de convite apresenta mensagens de disponibilidade antes de pedir o nome.
