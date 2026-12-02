# ADR 0001 — LiveKit self-hosted e estado efêmero

**Estado** — Decisão aprovada para a Etapa 03.1. Homologação de segurança anterior à Etapa 04.

A Etapa 03 usava Upstash Redis via REST. Scripts Lua registravam salas e retentativas, atualizavam sessões por compare-and-swap e limitavam requisições. O navegador consultava a lista e enviava heartbeats periódicos. O Git e o changelog preservam essa implementação. A revisão priorizou autonomia operacional, ausência de serviços pagos obrigatórios e redução dos componentes necessários para reuniões temporárias.

O Next.js continua responsável pela interface e pela autorização da aplicação. Um nó LiveKit Server self-hosted assume sinalização, transporte WebRTC, capacidade e presença de mídia em tempo real. A topologia inicial usa Docker Compose localmente e prevê uma VPS com Docker, uma instância de coordenação do backend e um único nó LiveKit. Os SDKs oficiais permitem preservar a interface, com emissão de tokens exclusivamente no servidor.

Salas, sessões e mensagens têm vida temporária. Áudio, vídeo e tela trafegam em tempo real, sem gravação. Reiniciar o backend pode invalidar a coordenação e as sessões que dela dependerem. Reiniciar o LiveKit invalida salas e conexões mantidas no nó. Os participantes podem precisar iniciar uma nova reunião. A topologia de nó único limita disponibilidade e escala.

Upstash e bancos permanentes, incluindo PostgreSQL/Neon e Drizzle, foram descartados por acrescentarem infraestrutura e persistência desnecessárias. Jitsi foi descartado em favor da integração de baixo nível com o layout próprio. LiveKit Cloud e Vercel ficam fora da topologia aprovada para preservar a execução local e a hospedagem própria.

| Classificação | Componentes da Etapa 03 |
| --- | --- |
| Reaproveitamento integral | Marca, tokens de design, página inicial, controles, validação de nomes e convites, prévias e testes visuais. |
| Reaproveitamento parcial | Pré-entrada, layout de reunião, componentes de participantes, erros e caminhos públicos da API. Os componentes continuam disponíveis nas prévias e os contratos em uso durante a transição retornam indisponibilidade explícita. |
| Substituição necessária | Serviço de ciclo de vida, autenticação de participantes, presença e testes de isolamento. A etapa oferece uma prova de conceito de mídia isolada. A admissão pública fica para a Etapa 04. |
| Remoção necessária | Dependência e configuração Upstash, adaptador Redis, Lua, fixture REST, testes específicos do Redis e polling de presença. |

Os riscos de recriação de sala e de permissões de tela antigas exigem validação com o servidor selecionado. Consulte [Ciclo de vida](../ROOM_LIFECYCLE.md) e o [roteiro](../ROADMAP.md).
