# Cartas Clássico — jogo online

Projeto inicial de jogo multiplayer de cartas, com visual de mesa clássica. É um protótipo funcional para evoluir em etapas.

## O que já funciona
- Criar sala ou entrar com código.
- Apelidos exclusivos por sala.
- Até 10 jogadores em cada sala (várias salas podem existir ao mesmo tempo).
- Distribuição inicial de 7 cartas.
- Cartas numéricas, bloqueio, inverter, +2, coringa e +4.
- Compra de carta, escolha de cor, turno, vitória e chat.
- Interface responsiva para celular e computador.
- Rota `/health` para verificar o servidor.

## Rodar no Windows 11
1. Instale Node.js LTS: https://nodejs.org/
2. Extraia o ZIP.
3. Abra a pasta `cartas-classico`.
4. Na barra de endereço do Explorador, digite `cmd` e pressione Enter.
5. Execute:
   ```bash
   npm install
   npm start
   ```
6. Abra `http://localhost:3000`.

Para testar em outro aparelho na mesma rede, abra `http://IP-DO-COMPUTADOR:3000` no navegador do outro aparelho. Libere o Node.js no Firewall do Windows se for solicitado.

## Publicar no Render
1. Crie um repositório GitHub e envie todos os arquivos desta pasta.
2. No Render, escolha **New → Web Service** e conecte o repositório.
3. Build Command: `npm install`
4. Start Command: `npm start`
5. O Render define a variável `PORT` automaticamente.
6. Abra a URL publicada e crie uma sala; compartilhe o link com os amigos.

## Limitações conhecidas desta primeira versão
- As salas ficam na memória do servidor. Se o serviço reiniciar, as partidas são encerradas.
- Ainda não há reconexão automática nem persistência no PostgreSQL.
- O sistema aceita até 10 pessoas por mesa; o limite de 20 conexões simultâneas depende dos recursos do serviço de hospedagem.
- Regras simplificadas: não há desafio de +4, empilhamento de compras nem botão de aviso “UNO”.
- Antes de uso público, é necessário reforçar validações, proteção contra abuso e testes de desconexão.

## Próximas etapas sugeridas
1. Testar localmente com dois navegadores.
2. Ajustar regras e interface conforme os testes.
3. Adicionar reconexão, estado persistente e controles de sala.
4. Publicar no Render.
