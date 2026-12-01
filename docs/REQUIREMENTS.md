# Requisitos do Se Connect

Os estados possíveis são **Pendente**, **Em desenvolvimento**, **Implementado** e **Validado**. Um requisito implementado passa a validado após a execução dos critérios de aceitação pertinentes. Os critérios abaixo descrevem metas do produto até que sejam verificados pelos testes da etapa correspondente.

## Requisitos funcionais

| ID | Requisito | Critério de aceitação | Estado |
| --- | --- | --- | --- |
| RF-01 | Criar salas de reunião. | O sistema cria uma sala distinta e permite ao navegador acessá-la. | Implementado |
| RF-02 | Entrar em uma sala somente com o nome. | Um convidado pode entrar sem cadastro ou instalação. | Implementado |
| RF-03 | Gerar links exclusivos de convite. | Cada link direciona para a sala correta e o servidor valida o acesso. | Implementado |
| RF-04 | Transmitir áudio em tempo real. | Participantes autorizados na mesma sala conseguem conversar pelo navegador. | Pendente |
| RF-05 | Ativar e desativar o microfone. | O estado indicado na interface acompanha o envio efetivo de áudio. | Pendente |
| RF-06 | Selecionar dispositivos de áudio. | O usuário pode selecionar a entrada e, onde o navegador permitir, a saída. A interface informa limitações de suporte. | Pendente |
| RF-07 | Compartilhar a tela pelo navegador. | Participantes da sala conseguem assistir à tela ou superfície selecionada pelo apresentador. | Pendente |
| RF-08 | Limitar o compartilhamento a um apresentador por sala. | O servidor impede duas publicações simultâneas, inclusive em pedidos concorrentes. | Pendente |
| RF-09 | Trocar mensagens em tempo real por sala. | Mensagens chegam aos participantes autorizados da sala correspondente. | Pendente |
| RF-10 | Visualizar os participantes. | A lista reflete entradas, saídas e retornos de participantes na sala atual. | Implementado |
| RF-11 | Reconectar após instabilidade. | O cliente tenta reconectar à mesma sala e recupera o estado disponível conforme a autorização do servidor. | Em desenvolvimento |
| RF-12 | Apresentar a página inicial do Se Connect. | A rota inicial exibe marca, slogan e formulário em português brasileiro. Os campos validam nome e convite e encaminham a ação ao servidor. | Validado |
| RF-13 | Exibir a prévia de pré-entrada. | Em desenvolvimento, a tela exibe o campo de nome, a seleção de microfone indisponível, a área estática de nível de áudio e o botão de entrada desabilitado. | Validado |
| RF-14 | Exibir a prévia visual da sala. | Em desenvolvimento, a tela apresenta o estado vazio do compartilhamento, a área de participantes identificados como fictícios quando presentes, controles futuros desabilitados e um painel de chat que pode ser aberto e fechado localmente. | Validado |
| RF-15 | Gerenciar o ciclo de vida da sala. | Sessões válidas sobrevivem ao recarregamento. Participantes podem sair, o criador pode encerrar e a sala expira conforme os limites documentados. | Implementado |

## Requisitos não funcionais

| ID | Requisito | Critério de aceitação | Estado |
| --- | --- | --- | --- |
| RNF-01 | Qualidade de áudio. | Solicitar cancelamento de eco e supressão de ruído onde houver suporte. Avaliar inteligibilidade, latência, interrupções e efeito do processamento em dispositivos e redes representativos. | Pendente |
| RNF-02 | Qualidade do compartilhamento de tela. | Priorizar legibilidade de texto e estabilidade. Definir metas de resolução, taxa de quadros e latência após medições em redes representativas. | Pendente |
| RNF-03 | Isolamento completo entre salas. | Testar que participantes de salas diferentes jamais recebem mídia, chat, lista de participantes ou eventos uns dos outros. | Pendente |
| RNF-04 | Comunicação segura. | Usar HTTPS e transporte de mídia protegido, com tokens de duração limitada e autorização por sala verificada no servidor. Validar em ambiente integrado. | Pendente |
| RNF-05 | Interface responsiva e acessível. | Verificar layout, navegação por teclado e semântica com viewport e tecnologias assistivas representativas. | Pendente |
| RNF-06 | Compatibilidade com hospedagem web na Vercel. | Validar implantação, variáveis e conectividade com infraestrutura externa de mídia. | Pendente |
| RNF-07 | Verificar acessibilidade, responsividade e isolamento das prévias nesta etapa. | Exercitar teclado e semântica na página inicial, verificar as três telas entre 320 e 1920 px e confirmar que as prévias retornam 404 no build de produção. | Validado |

Os fluxos de salas e sessões são exercitados em ambiente isolado. A homologação com Upstash real permanece pendente. O isolamento da Etapa 03 abrange os dados das salas, com mídia e chat em etapas posteriores. A transmissão de webcam está fora do escopo da versão inicial.
