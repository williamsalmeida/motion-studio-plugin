# Docs de domínio

Como as skills de engenharia devem usar a documentação de domínio deste repo ao explorar o código.

## Antes de explorar, leia

- **`GLOSSARY.md`** na raiz do repo.
- **`docs/adr/`**: os ADRs que tocam a área em que você vai trabalhar.

Se algum desses arquivos não existir, **siga em silêncio**. Não aponte a ausência nem sugira criá-los de antemão. A skill `/domain-modeling` (acionada por `/grill-with-docs` e `/improve-codebase-architecture`) cria os arquivos sob demanda, quando termos ou decisões forem de fato resolvidos.

## Estrutura de arquivos

Este repo é single-context:

```
/
├── GLOSSARY.md
├── docs/adr/
│   ├── 0001-exemplo-de-decisao.md
│   └── 0002-outra-decisao.md
└── plugins/motion-studio/
```

## Use o vocabulário do glossário

Quando o que você produz nomeia um conceito do domínio (título de issue, proposta de refatoração, hipótese, nome de teste), use o termo como está definido no `GLOSSARY.md`. Não troque por sinônimos que o glossário evita de propósito.

Se o conceito de que você precisa ainda não está no glossário, isso é um sinal. Ou você está inventando uma linguagem que o projeto não usa (reconsidere), ou existe uma lacuna real (anote para o `/domain-modeling`).

## Aponte conflitos com ADRs

Se o que você produz contradiz um ADR existente, diga isso explicitamente em vez de passar por cima em silêncio:

> _Contradiz o ADR-0007 (pedidos com event sourcing), mas vale reabrir porque…_
