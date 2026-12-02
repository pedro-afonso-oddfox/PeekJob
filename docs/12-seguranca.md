# 12 · Segurança

Auditoria de dezembro de 2026: o que já protegia a PeekJob, o que foi reforçado e o que fica em aberto.
O modelo de ameaça principal é **a chefia que quer descobrir quem escreveu uma avaliação**; logo a seguir vêm quem quer abusar da plataforma (spam, phishing, gastar a conta da IA) e quem consiga uma cópia da base de dados.

## O que já existia (e continua)

| Área | Como está protegido |
|---|---|
| Contas | Link mágico de uso único (15 min), guardado só como hash; sessão em cookie `httpOnly`, `SameSite=Lax`, `Secure` em produção, id guardado só como hash |
| Emails | Nunca guardados: só um HMAC (com `PRIVACY_SECRET`) para reencontrar a conta |
| Anonimato | Pseudónimos HMAC diferentes para quem avalia (`user:`) e para quem gere páginas (`member:`); a API nunca devolve o pseudónimo; salários e parâmetros só agregados com respostas suficientes |
| Documentos | Recibos e certidões lidos só em memória (PDF sem eval, OCR local), tipo pelo conteúdo, 5 MB, buffer apagado no fim |
| Input | Validação com zod em todos os pedidos, SQL sempre parametrizado, JSON até 64 KB |
| Cabeçalhos | CSP estrita sem scripts inline, `X-Frame-Options: DENY`, `nosniff`, HSTS em produção, sem `X-Powered-By` |
| Pedidos de outros sites | `Origin` verificado em POST/PUT/PATCH/DELETE |
| Abuso | Limites por IP (link mágico, códigos, NIF, pesquisa, erros), denúncias limitadas por dia, códigos com 5 tentativas |
| RGPD | Exportar e apagar a conta (`/me/export`, `DELETE /me`), limpeza automática de tokens e códigos |
| UAT | Fechada com palavra-passe (comparação em tempo constante) e fora do Google |

## O que foi reforçado

Por ordem de risco.

1. **Dependências com falhas conhecidas** (alto). `@nestjs/*` 11.2.7 → 11.2.12 (multer: DoS no upload), `react-router` 7.18.4 → 7.18.7 (prototype pollution), `body-parser` e `qs` atualizados. O CI passa a falhar com falhas críticas em dependências de produção, e o Dependabot abre PRs de segurança.
2. **Hora exata das avaliações** (alto, anonimato). As avaliações e entrevistas públicas, e as do painel das organizações, mostram só o dia, nunca a hora. Numa equipa pequena, "publicada às 14:32 de terça" chegava para adivinhar quem estava de folga.
3. **Fotografias "bomba"** (alto, disponibilidade). Um ficheiro de 100 KB pode declarar 60 000 × 60 000 píxeis e esgotar a memória do servidor ao ser aberto. As dimensões leem-se agora do cabeçalho antes de abrir a imagem: no máximo 50 megapíxeis e 16 384 px de lado.
4. **Emails da PeekJob usados para phishing** (médio). A confirmação de uma denúncia vai para um email escolhido por quem denuncia, com o nome e a explicação que essa pessoa escreveu. Agora as ligações são retiradas, o nome fica numa só linha e só com letras, e cada endereço recebe no máximo 3 confirmações por dia.
5. **Encher a caixa de correio de alguém com códigos** (médio). Além do limite por IP, cada pessoa pode pedir no máximo 6 emails de código por hora (verificação de trabalho e gestão de páginas).
6. **Gastar a conta da IA** (médio). A reescrita com IA tem um teto diário (`REWRITE_AI_DAILY_MAX`, 1000 por omissão). Acima disso usa as regras, sem falhar.
7. **Segredo dos pseudónimos** (médio). `PRIVACY_SECRET` passa a ser obrigatório sempre que `APP_ENV` está definido (não só com `NODE_ENV=production`) e tem de ter pelo menos 32 caracteres. Com um segredo fraco, uma cópia da base de dados permitia ligar avaliações a emails.
8. **Cache de dados pessoais** (médio). Respostas de `/auth`, `/me`, `/moderation`, `/verifications`, painel e relatórios levam `Cache-Control: no-store` (computadores partilhados, proxies).
9. **Pedidos de outros sites** (baixo). Além do `Origin`, o `Sec-Fetch-Site: cross-site` do browser recusa pedidos que mudam dados.
10. **Cabeçalhos extra** (baixo). `Cross-Origin-Resource-Policy: same-site`, `Origin-Agent-Cluster`, `X-DNS-Prefetch-Control: off`, `X-Permitted-Cross-Domain-Policies: none`.
11. **Cookie mal formado** (baixo). Dava erro 500; agora conta como sem sessão (401).
12. **Limites de tamanho** (baixo). Emails até 254 caracteres e ids de organização até 64 nos pedidos de códigos.
13. **GitHub Actions** (baixo). Token só de leitura por omissão no CI e no Neon; o SHA escrito à mão no "Promover para produção" entra por variável de ambiente e é validado (sem injeção de comandos).
14. **Imagem Docker** (baixo). `.env.*`, chaves e pastas de testes ficam fora do contexto do build.

## Em aberto (decisões ou trabalho maior)

| O quê | Risco | Proposta |
|---|---|---|
| `zod` 3 tem uma falha de memória com coleções muito grandes; a correção só existe no zod 4 | Baixo aqui: os pedidos estão limitados a 64 KB | Migrar para zod 4 num PR à parte (muda a API do zod na web, API e shared) |
| Verificação por email de trabalho quando a organização ainda não tem domínios conhecidos aceita qualquer email, incluindo Gmail | Médio: o selo "verificada" pode ser obtido sem trabalhar lá | Recusar emails pessoais (como já acontece ao reivindicar páginas) e pedir o documento nesses casos. Decisão de produto |
| Limites por IP em memória | Médio com várias instâncias | Passar para PostgreSQL ou Redis quando houver mais de uma instância |
| Sessões de 30 dias sem "terminar sessão em todos os dispositivos" | Baixo | Endpoint `POST /auth/logout-all` e botão no perfil |
| Ferramentas de desenvolvimento (vite, vitest) com falhas moderadas | Muito baixo: só correm em local e no CI | Atualizar com o Dependabot |
| HSTS preload | Baixo | Pedir quando houver domínio próprio definitivo |
