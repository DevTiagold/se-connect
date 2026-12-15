# Estratégia futura de hospedagem

A primeira implantação prevê uma VPS com Docker, um nó LiveKit e uma instância da coordenação Next.js. As reuniões usam estado efêmero. A manutenção pode interromper conexões e invalidar sessões. O procedimento de reconexão ou abertura de nova reunião será homologado antes do deploy.

As faixas iniciais de vCPU, RAM, armazenamento, banda e transferência dependem da quantidade de sessões e espectadores. Use o [dimensionamento experimental da Etapa 10](PERFORMANCE_AND_STABILITY.md#projeções-para-vps) para orientar os primeiros ensaios de capacidade em Linux.

- Sirva a aplicação por HTTPS e a sinalização por WSS, com certificados válidos e nomes públicos. Preserve esquema e host públicos no proxy para a validação de origem.
- Mantenha acesso efetivo à API Twirp reservado ao backend. Use controles de rede e proxy que separem RPC administrativo da sinalização pública, com credenciais fortes e comandos administrativos fora do cliente.
- Anuncie candidatos ICE públicos alcançáveis. Configure firewall para UDP e ICE/TCP conforme a topologia. O tráfego ICE/TCP precisa alcançar o nó, independentemente do proxy HTTP.
- Avalie TURN para redes restritivas. Valide o caminho de dados em redes distintas, inclusive fallback e conexões bloqueadas.
- Injete segredos distintos por ambiente. Restrinja acesso a logs e omita credenciais, sessões e dados pessoais desnecessários. Use cookies Secure.
- Valide a recriação de salas, a reconexão com tokens antigos e a autoridade de compartilhamento exclusivo antes de aceitar tráfego real.

Nenhum deploy ou configuração externa faz parte da Etapa 03.1. [Guia de implantação do LiveKit](https://docs.livekit.io/transport/self-hosting/deployment/) e [portas e firewall](https://docs.livekit.io/transport/self-hosting/ports-firewall/).
