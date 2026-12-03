# Sistema de design do Se Connect

## Identidade visual

O símbolo provisório é formado por dois elos conectados. O mesmo SVG serve como ícone do logotipo e favicon. O nome é **Se Connect** e o slogan é **Conecte-se. Compartilhe. Colabore.** A interface usa composição clara e espaçamento consistente, com superfícies escuras na sala de reunião para priorizar a área de tela e o chat.

## Paleta

| Token CSS | Valor | Uso |
| --- | --- | --- |
| `--se-blue` | `#2563EB` | Marca e ação primária |
| `--se-blue-hover` | `#1D4ED8` | Hover da ação primária e foco em fundo claro |
| `--se-navy` | `#0F172A` | Texto principal e fundo da sala |
| `--se-canvas` | `#F8FAFC` | Fundo claro |
| `--se-white` | `#FFFFFF` | Superfícies claras e texto sobre ações sólidas |
| `--se-slate` | `#64748B` | Texto secundário em fundo claro |
| `--se-line` | `#E2E8F0` | Bordas e separadores em fundo claro |
| `--se-green` | `#22C55E` | Sucesso e microfone ativo quando disponível |
| `--se-amber` | `#F59E0B` | Atenção |
| `--se-red` | `#DC2626` | Erros e saída da reunião |
| `--se-panel` | `#1E293B` | Superfícies escuras |

Os tokens vivem em `src/app/globals.css`. Variantes para fundo de destaque, borda de controles e foco escuro complementam a paleta. O SVG usa os valores de marca e branco diretamente para funcionar também como favicon.

## Tipografia e ícones

Geist Sans é distribuída pelo pacote `geist` e carregada localmente pelo Next.js. O corpo usa base de 16 px. Rótulos e mensagens secundárias usam 14 px. O título principal escala com a largura da janela. Ícones funcionais usam Lucide React com tamanho e contraste consistentes. Ícones decorativos são omitidos da árvore de acessibilidade.

## Componentes e estados

| Componente | Uso |
| --- | --- |
| `BrandLogo`, `Header`, `Footer` | Aplicar a marca e organizar os extremos da página. |
| `Button` | Ação primária, secundária ou destrutiva. O estado ocupado preserva o rótulo, informa `aria-busy` e impede acionamentos repetidos. |
| `Input` | Campo com rótulo visível. Erros são associados ao campo e acompanhados de texto em português brasileiro. |
| `IconButton` | Controle compacto com nome acessível e área de interação de pelo menos 44 px. |
| `Card`, `Avatar`, `Badge` | Agrupar conteúdo, exibir iniciais junto ao nome e identificar estados ou prévias. |
| `MeetingForm` | Validar nome e convite e solicitar criação ou entrada ao servidor. |
| `InvitePreview`, `MeetingRoom`, `ChatPanel` | Reutilizar pré-entrada, sala e painel visual de chat nas rotas de reunião e de desenvolvimento. |

Ações habilitadas apresentam mudança visual no hover e contorno no foco por teclado. Use o estado desabilitado nativo quando a ação estiver indisponível e explique o motivo próximo do conjunto de controles. Após um erro, o formulário foca o primeiro campo inválido. O retorno de sucesso na validação local usa uma região de status.

## Diretrizes de interface e responsividade

- Trate cor como apoio. Mensagens de erro, indisponibilidade e dados fictícios têm identificação textual.
- Na página inicial, mantenha a ordem de leitura, com título e descrição antes do formulário. A partir de 1024 px, use duas colunas onde houver espaço.
- Na sala, reserve a área principal para o compartilhamento. A partir de 1024 px, coloque o chat ao lado. Em telas menores, empilhe os painéis e distribua os controles em duas linhas se necessário.
- Preserve legibilidade, foco visível, alvos de interação e ausência de rolagem horizontal em 320, 375, 768, 1024, 1440 e 1920 px.
- O nome é normalizado e limitado a 60 caracteres. O convite aceita um identificador hexadecimal de 32 caracteres ou um link `/sala/[roomId]` da mesma origem da página. O servidor valida o formato e a existência da sala.
- Identifique dados fictícios nas prévias. Na sala pública, indique criador e próprio usuário, ofereça cópia manual do convite e confirme o encerramento antes de enviar a ação.
- Na Etapa 05, os controles de microfone e configurações na barra inferior passam a operar na sala pública. O painel usa a paleta escura e seletores nativos. Na lista, o ícone acompanha o estado do microfone, e o texto **Falando** acompanha a borda de atividade. A pré-entrada pública mostra uma caixa desmarcada para ativação opcional.
