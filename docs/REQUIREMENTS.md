# Requisitos do Se Connect

Os requisitos abaixo definem o MVP. Somente verificações já executadas na etapa correspondente podem sustentar o estado validado.

| ID | Requisito | Critério de aceitação | Estado na Etapa 09 |
| --- | --- | --- | --- |
| RF-01 | Criar salas sem cadastro | A criação pública gera uma sala temporária distinta. | Implementado. |
| RF-02 | Entrar apenas com o nome | Um convidado entra pelo convite sem conta ou instalação. | Implementado. |
| RF-03 | Convidar por link | O link leva à sala correta e o servidor valida a admissão. | Implementado, também por código na página inicial. |
| RF-04 | Comunicar por áudio | Participantes autorizados conseguem conversar pelo navegador. | Implementado. Transporte validado com LiveKit real e mídia sintética. |
| RF-05 | Ativar e desativar microfone | A indicação acompanha a publicação efetiva de áudio. | Implementado. A captura exige escolha explícita. |
| RF-06 | Selecionar dispositivos de áudio | É possível selecionar entrada e saída onde o navegador oferecer suporte. | Implementado com fallback para a saída padrão. Homologação física pendente. |
| RF-07 | Compartilhar tela em alta resolução | Participantes autorizados conseguem ler texto da tela com estabilidade. | Experimental local. Os cinco perfis solicitam até 1080p a 60 FPS ou até 2160p a 30 FPS, conforme a seleção. Legibilidade em monitores e redes reais pendente de homologação. [Medições](STREAMING_PERFORMANCE.md). |
| RF-08 | Limitar a uma tela simultânea por sala | A autoridade de mídia impede uma segunda publicação mesmo em pedidos concorrentes. | Parcial. O coordenador serializa as reservas e altera a permissão da conexão do titular. A garantia integral com JWTs renovados no self-hosted continua pendente. |
| RF-09 | Trocar mensagens temporárias | As mensagens chegam apenas à sala autorizada, com identidade verificada pelo transporte e histórico descartável. | Implementado por meio do canal confiável do LiveKit, com histórico em memória por aba. [Chat da reunião](CHAT.md). |
| RF-10 | Exibir participantes | Entradas e saídas atualizam a lista da sala. | Implementado com eventos do LiveKit, contagem, avatares, criador e indicação do próprio usuário. |
| RF-11 | Reconectar automaticamente | Após instabilidade, recuperar a autorização e o estado da própria sala. | O SDK trata interrupções temporárias e o retorno manual verifica a sessão e a sala após perda definitiva. Troca de rede e qualidade perceptiva seguem em homologação. [Estados e recuperação](RECONNECTION.md) |
| RF-12 | Apresentar a página inicial | Marca, formulário acessível, idioma e validações locais. | Preservado. |
| RF-13 | Exibir a prévia de pré-entrada | Formulário e controles futuros identificados em desenvolvimento. | Preservado. |
| RF-14 | Exibir a prévia de reunião | Layout, painel de chat e participantes fictícios identificados. | Preservado. |
| RF-15 | Permitir encerramento pelo criador | Operação autorizada desconecta todos e impede a recriação com JWT anterior. | Implementado com confirmação, autorização do criador e exclusão no LiveKit. A análise avançada de credenciais renovadas segue pendente. |
| RF-16 | Identificar quem está falando | A interface identifica participantes ativos por eventos de voz da sala. | Implementado e exercitado com mídia sintética. |
| RF-17 | Exibir tela em tela cheia | O participante consegue abrir e fechar tela cheia pelo navegador. | Implementado em Chromium, com ampliação alternativa quando a API não estiver disponível. |
| RF-18 | Sair individualmente | Remover a própria conexão e atualizar a presença sem encerrar a sala para os demais. | Implementado. |

| ID | Requisito não funcional | Critério de aceitação |
| --- | --- | --- |
| RNF-01 | Cancelamento de eco e redução de ruído | Solicitar processamento onde houver suporte e avaliar inteligibilidade e latência. |
| RNF-02 | Qualidade da tela compartilhada | Registrar resolução e FPS de captura, codificação e recepção, bitrate e latência em redes representativas, com voz simultânea. |
| RNF-03 | Isolamento entre salas | Testar mídia, chat, participantes, eventos e credenciais de salas distintas. |
| RNF-04 | Comunicação segura | HTTPS, WSS e transporte WebRTC protegido, com tokens curtos emitidos pelo backend e privilégios mínimos. |
| RNF-05 | Responsividade e acessibilidade | Teclado, semântica e layouts entre 320 e 1920 px. |
| RNF-06 | Infraestrutura própria | Localmente, Docker Compose com um nó LiveKit. Hospedagem futura em VPS com Docker e uma instância de coordenação. |
| RNF-07 | Isolamento das prévias | Confirmar que as rotas de desenvolvimento retornam 404 em produção. |
| RNF-08 | Ausência de persistência | Descartar reuniões, sessões, histórico e mensagens. O produto dispensa banco permanente, cadastro e gravação. |

Webcam, compartilhamento de arquivos, gravação e histórico permanente ficam fora do escopo inicial. O [roteiro](ROADMAP.md) registra a ordem de implementação.
