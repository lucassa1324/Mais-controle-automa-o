# Depósito — correções aplicadas (12/11/2026)

> **STATUS: ✅ CORRIGIDO** — 3 pontos consertados, suíte de testes inteira verde e `dist/bundle.user.js` regenerado (**v2026-11-12-v23**). Reinstale o bundle no Tampermonkey e rode o fluxo de novo.

## 1. O que estava errado (análise do log de 08:35)

**Fase ADICIONAR TUDO: 100% correta** — 102 itens em 11 lotes, **0 duplicatas** (cruzei todos os códigos das sessões), "Carregar mais" da modal clicado 1×/sessão como esperado.

**Fase PREENCHER BAIXA: falhou** — o botão da lista de baixa é `Carregar <svg AddIcon>`: o "+" é um **ícone SVG, não texto**, então o texto visível é só "carregar". Nenhum detector casava (todos exigiam "mais"/"+" em texto) → o fluxo **nunca clicou no botão**, carregou só a 1ª página (~11 linhas), preencheu 10 e avisou "não está na lista mesmo com a lista completa" para 18+ itens que estavam apenas fora da 1ª página.

Achado extra: 1ª execução às 08:35:18 encerrou "lista já está completa" com 0 marcas (modal ainda renderizando).

## 2. O que foi alterado (só `src/deposito.js` + testes)

1. **Detector do botão:** novo `carregarMaisExactTexts` (`carregar`, `carregue`, `carrega`) com **match exato** — "Carregar arquivo" não casa; reforço com `svg[data-testid="AddIcon"]` (é exatamente o botão do seu HTML). Vale para a modal e para a lista de baixa.
2. **Pré-carregamento com log:** `ensureExitListLoaded()` agora loga "🧾 Nenhum botão Carregar + na lista..." em vez de sair em silêncio — a mensagem "mesmo com a lista completa" volta a ser verdadeira.
3. **Proteção anti-duplicação consertada:** `exitCodes` era usada mas **não existia** (`ReferenceError` — a suíte de testes estava quebrada por isso; o bundle instalado era anterior à edição). Agora `markVisibleRowsInScope` chama `collectExitListCodes()`: itens já na lista de baixa não são remarcados após um REINICIAR.
4. **Encerramento prematuro:** varredura com 0 itens e 0 botão agora espera 1,5s e re-varre uma vez antes de declarar "lista completa".
5. **Testes novos:** reconhecimento do "Carregar [+ícone]" (e rejeição de "Carregar arquivo") e PREENCHER BAIXA carregando todas as páginas com esse botão real. Mocks ajustados para ficarem fiéis ao ERP (modal começa fechada; botão desabilita ao esgotar a lista).

`npm test`: **tudo verde** (27 runtime + 64 fluxo + 6 lotes + 68 AppSheet + 31 pedido + saída + depósito + fabricação).

## 3. Como validar de novo

1. Reinstale `dist/bundle.user.js` no Tampermonkey (confira se a versão virou **2026-11-12-v23**);
2. REINICIAR o controle do depósito → ADICIONAR TUDO;
3. Escolha a % → PREENCHER BAIXA;
4. Esperado: lista carregando página por página e **zero** avisos "não está na lista de baixa" (exceto itens realmente ausentes). Se sobrar algum aviso, me mande o log + o HTML do botão de novo.

## 4. Pendências (não alteradas)

- **Log do painel ainda trunca** ("(198 linha(s))" apaga do topo) — aumentar limite ou exportar log completo;
- **Leitura de estoque com separadores:** "2,307" e "1,232" estão sendo lidos como decimal (2,307 = 2,307 unidades — consistente com o log: 2,307×50%→1 e 1,232×50%<1). **Confirme na tela** se o estoque do MAT214 é mesmo 2,307 (vírgula decimal) e não 2.307 (milhar). Se for milhar, o `parseQuantity` precisa de ajuste;
- Regra "baixa < 1 → pula (nunca zera)" — confirmar se é a desejada (se o ERP aceitar decimais, 0,616 seria válido para o MAT187).

*Notas anteriores (Playwright etc.) foram perdidas quando o arquivo foi esvaziado às 08:47 — posso regenerar se precisar.*
