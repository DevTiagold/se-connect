# Ciclo de vida de salas

## Criação, convites e sessões

O servidor gera IDs de sala e participante com 128 bits aleatórios. A sala e seu criador são gravados juntos. Qualquer pessoa com o convite válido pode entrar enquanto houver vaga. O nome é apenas de exibição e pode ser repetido. O link utiliza a origem atual do Se Connect e carrega somente o identificador público.

A chave de repetição do formulário tem 256 bits. O servidor usa um valor aleatório próprio por participante para derivar um segredo de sessão exclusivo. Redis guarda hashes, o salt e os dados necessários à validade da sessão. O cookie é HttpOnly, SameSite=Lax, Secure em produção e limitado ao caminho da sala. O servidor valida sessão, participante e sala em operações privadas. A saída revoga a sessão individual. Se o criador sair, os demais mantêm acesso até o limite de validade. O fechamento pelo criador remove a lista e invalida todas as sessões.

## Presença, validade e limites

| Limite | Valor inicial |
| --- | --- |
| Capacidade | 10 participantes ativos |
| Consulta da lista | 5 segundos |
| Heartbeat | 15 segundos |
| Presença sem atividade | 60 segundos |
| Sala vazia | 30 minutos |
| Duração máxima | 24 horas |
| Retenção após expirar ou encerrar | Até 1 hora para distinguir o estado de uma sala inexistente |

O relógio da presença considera a última atividade. Quando o último participante sai explicitamente, a janela de inatividade começa imediatamente. Um heartbeat atrasado deixa o participante inativo. A sessão pode recuperar presença se a sala continuar aberta e houver vaga. Os timers do navegador executam uma requisição de cada vez, são cancelados ao desmontar e continuam depois de erros transitórios. Abas suspensas podem atrasar a recuperação.

## Operações concorrentes e custos

A criação usa um script atômico com a chave de repetição e o estado inicial da sala. As mutações de entrada, heartbeat, saída e encerramento leem um snapshot e usam compare-and-swap no Redis. A troca só ocorre se a versão continuar igual e o relógio do Redis estiver antes do prazo. Conflitos releem o estado com limite de tentativas. O TTL é recalculado com a validade da sala e impede registros permanentes. A chave de repetição da criação guarda o identificador da sala até o prazo máximo mais a retenção.

O rate limiting usa contadores Redis com janela de início fixada na primeira solicitação. São 60 criações por minuto, 180 entradas por minuto no serviço e 100 admissões ou tentativas novas por hora por sala. Os limites globais e por sala evitam depender de cabeçalhos de IP fornecidos pelo cliente, mas um pico pode afetar usuários legítimos. Utilize uma base regional e revise limites, custos do polling e contenção antes de escalar.

Os testes unitários exercitam o contrato em memória com relógio determinístico. O Playwright usa uma fixture REST em loopback para repetir os fluxos HTTP. A fixture modela as operações sem executar Lua. A suíte optativa com Upstash de teste verifica a atomicidade sob concorrência entre clientes independentes. A próxima etapa reavalia o polling com os eventos do LiveKit.
