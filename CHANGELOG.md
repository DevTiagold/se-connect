# Histórico de mudanças

## Não lançado

As Etapas 10 e 10.1 foram integradas à `main` pelo [PR #11](https://github.com/DevTiagold/se-connect/pull/11), em `9bde096`.

### Etapa 11.1.1 — Homologação no navegador e tela local

- Diagnóstico da falha no Edge e procedimento de confiança da CA local para HTTPS e WSS no Windows. Os testes verificam a rejeição da cadeia sem a CA e o upgrade do WebSocket quando a cadeia é confiável.
- Opção explícita de compartilhamento experimental de tela no build de produção servido em loopback. A configuração pública mantém o recurso desabilitado por padrão e o ingresso continua limitado à publicação de microfone e dados.
- Validação do recebimento de vídeo VP8 nos cinco perfis com fonte sintética e do fluxo simultâneo de tela, áudio Opus, chat e reconexão no Compose de produção.

### Etapa 11.1 — Preparação para produção

- Imagem multi-stage do Next.js em modo standalone e Compose independente com LiveKit e Caddy.
- Homologação local com HTTPS, WSS, ICE/UDP e ICE/TCP em portas próprias, com a API administrativa no loopback compartilhado pelos serviços.
- Testes de navegador da pilha de produção, com LiveKit real e áudio sintético, e documentação para operação e futura implantação em VPS.

### Etapa 10.1 — Barra fixa de controles da reunião

- Barra flutuante com seis ações em ordem fixa, alvos de pelo menos 44 px, contador de mensagens não lidas e saída individual destacada.
- Painéis de áudio e convite acima da barra e seletor de qualidade junto aos controles. As mensagens longas de áudio e apresentação ficam no conteúdo da reunião.
- A mesma barra funciona na tela cheia do navegador e na ampliação dentro da página, com testes de rolagem, teclado e layout em seis larguras.

### Etapa 10 — Estabilidade e desempenho

- Carregamento da reunião sob demanda na pré-entrada, redução de atualizações repetidas da interface e reaproveitamento da resposta de criação do LiveKit.
- Matriz de salas simultâneas e sessões prolongadas com áudio e tela sintéticos, chat, reconexão e verificação da liberação de recursos.
- Medição da recuperação de vídeo por até um minuto após a retirada da restrição NetEm.

### Etapa 09 — Experiência da reunião e reconexão

- Integrada à `main` no [PR #10](https://github.com/DevTiagold/se-connect/pull/10), commit `1420df5`.
- Estados distintos para perda de sinalização, recuperação da mídia e desconexão definitiva, com indicador de qualidade baseado nos eventos do SDK.
- Retorno manual com nova credencial para a sessão ativa, tratamento de sessão expirada e liberação dos recursos anteriores.
- Validação de reconexão com LiveKit e Chromium, incluindo áudio, tela, chat, isolamento e encerramento durante a interrupção.

### Etapa 08 — Chat temporário em tempo real

- Painel recolhível com indicação de mensagens não lidas, horário, autoria e distinção visual das próprias mensagens.
- Envio de texto por Enter, quebra de linha com Shift + Enter, rolagem automática e preservação do rascunho durante reconexões temporárias.
- Dados confiáveis do LiveKit com autoria da conexão, limites de tamanho e frequência e histórico em memória por aba.
- Testes de chat entre participantes, isolamento, ordenação, duplicidade, autoria, reconexão e uso simultâneo com áudio e apresentação.
- Correção da recarga de código em desenvolvimento para emitir permissões atualizadas no JWT, preservando salas e sessões registradas.

### Etapa 07.1 — Resolução e fluidez da transmissão

- Perfil Alta fluidez com teto de 1080p a 60 FPS e teto de 30 FPS nos demais perfis, incluindo 1440p e 2160p conforme suporte da origem.
- VP8 com degradação por perfil, novas camadas inferiores de simulcast e seleção adaptativa que considera a densidade de pixels da tela.
- Métricas separadas para captura, codificação e recepção, consultáveis também em tela cheia.
- Suíte sintética para comparar visualização convencional e tela cheia, com múltiplos espectadores, áudio simultâneo e restrição simulada no transporte WebRTC.

### Etapa 07 — Coordenação da apresentação

- Reserva por sala com autorização temporária de tela na conexão LiveKit do titular e confirmação administrativa antes de liberar a vaga.
- Indicadores de disponibilidade, preparação e ocupação. A abertura do seletor exige nova interação após a reserva.
- Garantia validável nos fluxos coordenados. A revogação de JWTs renovados no LiveKit self-hosted e a homologação física continuam pendentes. Tela permanece restrita ao desenvolvimento local.

### Etapa 06 — Compartilhamento de tela

- Captura experimental de monitor, janela ou aba pelo seletor nativo, com publicação de tela no LiveKit local e continuidade de áudio.
- Área central de apresentação, indicação de apresentador, painel de participantes recolhível e tela cheia com ampliação alternativa.
- Quatro perfis de captura, adaptação por camada e métricas reais de apresentação no ambiente de desenvolvimento.
- Testes de transporte com vídeo sintético e LiveKit real. Compartilhamento exclusivo continua previsto para a Etapa 07.

### Etapa 05 — Áudio em tempo real

- Publicação de microfone e reprodução remota no LiveKit, com captura sob escolha explícita e controles de áudio na sala.
- Seleção de entrada e de saída conforme suporte do navegador, estados de permissão e tratamento de mudanças de dispositivos.
- Indicadores de microfone e de voz por participante, com descarte da captura e da reprodução ao sair ou encerrar.
- Cenários Chromium com dispositivos sintéticos, pacotes RTP e LiveKit real, além dos guias de áudio e de execução no Windows.

### Etapa 04 — Reuniões e participantes no LiveKit

- Criação pública de reuniões no LiveKit, convites copiáveis e entrada pelo link ou código com nome de exibição.
- Sessão efêmera por sala, recuperação após atualização e presença em tempo real com indicação do criador e do próprio usuário.
- Saída individual, encerramento confirmado pelo criador e mensagens em português para estados de conexão, lotação e indisponibilidade.
- Testes isolados de API e componentes e cenários de navegador com LiveKit real. Microfone, webcam, tela e envio de mensagens continuam reservados às próximas etapas.

### Etapa 03.1 — LiveKit self-hosted

- ADR da topologia de nó único e Docker Compose local com LiveKit Server, sinalização e transporte WebRTC.
- Administração de salas e emissão de JWT vinculada a sessões assinadas de teste, com integração dos SDKs oficiais.
- Prova de conceito de desenvolvimento e suíte de navegadores reais para transporte de dados, isolamento, desconexão e tentativa de reutilização de token.
- Retirada do Upstash, dos scripts Lua e da presença por polling. Os fluxos públicos de reuniões ficam temporariamente indisponíveis durante a migração.
- Documentação de configuração, implantação futura e riscos de encerramento e compartilhamento exclusivo.

### Etapa 03 — Salas e convites

- Criação e entrada de participantes com persistência Redis, convites em `/sala/[roomId]` e sessões por sala.
- Lista de participantes com presença periódica, convites copiáveis, saída individual e encerramento pelo criador.
- Limites de vagas e requisições, expiração de salas, operações concorrentes protegidas e erros em português.
- Testes em memória, E2E com fixture de transporte, integração Redis optativa e documentação de API e ciclo de vida.

### Etapa 02 — Identidade visual e interface inicial

- Identidade Se Connect com marca e favicon SVG, tokens de cores, tipografia Geist e ícones Lucide.
- Página inicial com validação local de nome e convite e aviso sobre reuniões em desenvolvimento.
- Pré-entrada e sala escura em rotas exclusivas de desenvolvimento, com controles futuros desabilitados e alternância visual do painel de chat.
- Testes de componentes, navegação por teclado, responsividade e exclusão das prévias do build de produção. Capturas locais reproduzíveis com Playwright.
- Sistema de design documentado com paleta, estados e diretrizes de acessibilidade e responsividade.

### Etapa 01 — Fundação

- Página inicial temporária em português brasileiro com Next.js, React, TypeScript estrito e Tailwind CSS.
- Scripts de verificação com ESLint e TypeScript, testes unitários com Vitest e testes de navegador com Playwright.
- Workflow de validação no GitHub Actions para Pull Requests e pushes destinados à `main`.
- Documentação dos requisitos, da arquitetura planejada, do roteiro e das instruções de desenvolvimento.
- Aviso de direitos reservados para o Se Connect e identificação do pacote como proprietário.
- Requisito mínimo de Node.js 24.15.0, compartilhado entre a instalação local e o CI.
