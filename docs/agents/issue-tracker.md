# Issue tracker: GitHub

As issues e specs deste repo ficam no GitHub Issues. Use o `gh` CLI em todas as operações.

## Convenções

- **Criar uma issue**: `gh issue create --title "..." --body "..."`. Para corpos com várias linhas, use um heredoc.
- **Ler uma issue**: `gh issue view <number> --json number,title,body,labels,comments`.
- **Listar issues**: `gh issue list --state open --json number,title,body,labels,comments --jq '[.[] | {number, title, body, labels: [.labels[].name], comments: [.comments[].body]}]'`, com os filtros `--label` e `--state` adequados.
- **Tornar uma issue sub-issue de outra**: `gh issue create --parent <parent> ...` ou, depois de criada, `gh issue edit <parent> --add-sub-issue <child>` (`gh` 2.94+). Em versões antigas do `gh`, use `gh api --method POST repos/<owner>/<repo>/issues/<parent>/sub_issues -F sub_issue_id=<child-db-id>`, com o database id (veja **Bloqueio** abaixo). Sem sub-issues, coloque `Part of #<parent>` no topo do corpo da filha.
- **Comentar numa issue**: `gh issue comment <number> --body "..."`
- **Aplicar / remover labels**: `gh issue edit <number> --add-label "..."` / `--remove-label "..."`
- **Fechar**: `gh issue close <number> --comment "..."`

O repo sai do `git remote -v`. Rodando dentro de um clone, o `gh` descobre sozinho.

## Pull requests como superfície de triagem

**PRs as a request surface: no.** _(Mude para `yes` se este repo tratar PRs externos como pedidos de funcionalidade. O `/triage` lê esta flag.)_

Com `yes`, os PRs passam pelas mesmas labels e estados das issues, usando os equivalentes `gh pr`:

- **Ler um PR**: `gh pr view <number> --comments`, e `gh pr diff <number>` para o diff.
- **Listar PRs externos para triagem**: `gh api --paginate 'repos/{owner}/{repo}/pulls?state=open' --jq '.[] | select(.author_association | IN("OWNER","MEMBER","COLLABORATOR") | not) | {number, title, author: .user.login, author_association, labels: [.labels[].name]}'`.
- **Comentar / rotular / fechar**: `gh pr comment`, `gh pr edit --add-label`/`--remove-label`, `gh pr close`.

Issues e PRs dividem a mesma numeração no GitHub, então um `#42` solto pode ser qualquer um dos dois. Tente `gh pr view 42` e, se falhar, `gh issue view 42`.

## Quando uma skill disser "publish to the issue tracker"

Crie uma issue no GitHub.

## Quando uma skill disser "fetch the relevant ticket"

Leia como em **Ler uma issue** acima.

## Operações de wayfinding

Usadas pelo `/wayfinder`. O **mapa** é uma única issue, e os tickets são issues **filhas** dele.

- **Mapa**: uma única issue com a label `wayfinder:map`, cujo corpo tem as seções Notes / Decisions-so-far / Fog. Crie com `gh issue create --label wayfinder:map`.
- **Ticket filho**: uma issue ligada ao mapa como sub-issue do GitHub (veja **Tornar uma issue sub-issue de outra**). Se o repo não tiver sub-issues, adicione a filha numa task list no corpo do mapa e coloque `Part of #<map>` no topo do corpo da filha. Labels: `wayfinder:<type>` (`research`/`prototype`/`grilling`/`task`). Ao ser assumido, o ticket recebe como assignee o dev que conduz o trabalho.
- **Bloqueio**: use as **dependências nativas de issue** do GitHub, que são a representação canônica e aparecem na interface. Para adicionar uma aresta, rode `gh api --method POST repos/<owner>/<repo>/issues/<child>/dependencies/blocked_by -F issue_id=<blocker-db-id>`. O `<blocker-db-id>` é o **database id** numérico da issue bloqueadora (`gh api repos/<owner>/<repo>/issues/<n> --jq .id`), _não_ o `#number` nem o `node_id`. O GitHub expõe `issue_dependencies_summary.blocked_by`, que conta só os bloqueios abertos e é o portão real. Se não houver dependências, use como alternativa uma linha `Blocked by: #<n>, #<n>` no topo do corpo da filha. O ticket fica desbloqueado quando todos os bloqueadores estiverem fechados.
- **Consulta da fronteira**: liste as filhas abertas do mapa (`gh issue list --state open`, restrito às sub-issues ou à task list do mapa). Descarte as que tiverem bloqueio aberto (`issue_dependencies_summary.blocked_by > 0`, ou uma issue aberta na linha `Blocked by`) e as que já tiverem assignee. Vence a primeira na ordem do mapa.
- **Assumir**: `gh issue edit <n> --add-assignee @me`, que deve ser a primeira escrita da sessão.
- **Resolver**: `gh issue comment <n> --body "<answer>"`, depois `gh issue close <n>`, e por fim acrescente um ponteiro de contexto (resumo + link) em Decisions-so-far no mapa.
