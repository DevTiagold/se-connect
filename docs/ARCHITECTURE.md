# Arquitetura do Se Connect

## Decisões aprovadas para a fundação

- Next.js com App Router e React compõem a aplicação web. Rotas, layout e estilos globais ficam em `src/app`.
- TypeScript em modo estrito, ESLint, testes unitários e testes de navegador compõem a validação. O pipeline do GitHub Actions roda com dependências fixadas pelo lockfile.
- A fundação consiste em uma página estática de apresentação. A infraestrutura de comunicação será adicionada nas etapas de integração.

## Interface inicial

A rota pública renderiza a identidade da marca e o formulário. O navegador valida o formato de nomes e convites. As ações são enviadas por JSON para Route Handlers que validam a origem e os dados novamente.

Os componentes de pré-entrada e sala são reutilizados pelas rotas de demonstração. O Next.js reconhece a extensão `.dev.tsx` como página apenas ao iniciar o servidor de desenvolvimento. Os dados fictícios residem na rota de prévia da sala. A comunicação real seguirá a arquitetura proposta abaixo.

## Gerenciamento de salas

O serviço em `src/server/rooms/` resolve sessões e aplica as regras de presença, capacidade e expiração. O adaptador usa Upstash Redis via HTTPS em infraestrutura real. Configuração ausente resulta em erro explícito. O armazenamento em memória pertence aos testes.

Cada sala tem um registro versionado que inclui estado, criador e participantes. Scripts Redis registram atomicamente a criação com sua chave de repetição e aplicam gravações somente sobre a versão lida e dentro da validade da sala. O navegador recebe uma projeção pública com a lista ativa depois de se autenticar por cookie específico da sala.

A integração futura com LiveKit pode resolver a sessão pelo serviço de salas antes de emitir o token de mídia. Status de presença e reconexão deverão ser revistos com os eventos do provedor. Veja [API](API.md) e [ciclo de vida](ROOM_LIFECYCLE.md).

## Arquitetura proposta

| Componente | Responsabilidade |
| --- | --- |
| Navegador | Interface, captura de áudio e tela, reprodução, chat e reconexão. |
| Backend web | Resolver convites, validar a autorização, emitir tokens de sala com privilégios mínimos e coordenar alterações de compartilhamento. |
| LiveKit e WebRTC | Infraestrutura de mídia em tempo real para áudio e tela, com sessões vinculadas à sala autorizada. |
| Redis | Coordenar concorrência e estado efêmero compartilhado entre instâncias do backend, se necessário. |
| Vercel | Hospedar a aplicação web e os endpoints compatíveis. A infraestrutura de mídia continuará externa à Vercel. |

O backend associa cada convite a uma identidade de sala e autoriza a associação entre usuário convidado e sala antes de emitir um token curto. A mesma delimitação deve se aplicar à mídia, ao chat, à presença e à reconexão. Eventos e estado compartilhado serão indexados por sala, com verificação de autorização no servidor.

## Compartilhamento exclusivo de tela

O servidor deve arbitrar o direito de publicar a tela, por sala, com uma operação atômica. Se dois participantes solicitarem a publicação em paralelo, somente um deve receber a autorização. A camada de mídia deve aplicar essa autorização ao publicar a faixa de tela, pois ocultar controles na interface ou gravar a posse no Redis, isoladamente, não impede publicações concorrentes.

A proposta usa uma reserva com identificador monotônico e expiração. Antes de autorizar um novo participante, o servidor deve revogar a autorização anterior e confirmar que a faixa anterior saiu da sala. Retentativas e liberações devem identificar a reserva original para que mensagens atrasadas não interfiram na reserva vigente. A expiração inicia recuperação e reconciliação com a mídia, inclusive quando houver falha entre a reserva e a publicação.

## Pendências de validação

- Confirmar que a autorização de publicação e a revogação no LiveKit conseguem impedir publicações com permissões antigas durante a troca de apresentador.
- Exercitar solicitações simultâneas, desconexões, reconexões, repetição de pedidos e falhas durante a transição. Definir a recuperação com a autoridade de mídia antes de declarar a exclusividade validada.
- Homologar o armazenamento e a concorrência no Upstash real. Definir a política de tokens de mídia e o transporte de chat.
- Medir qualidade de áudio e tela, validar isolamento entre salas e confirmar compatibilidade da aplicação web com a Vercel.
