# Escala de Trabalho

Aplicativo web para montar e validar a escala 5x2 das equipes: folgas, posições por dia, domingos, dias seguidos e gerador automático de propostas (otimizador HiGHS).

## Estrutura

```
docs/                 site publicado no GitHub Pages (só esta pasta vai para o ar)
  index.html          estrutura da página
  css/app.css         estilos
  js/base.js          constantes, datas, estado e consultas
  js/regras.js        validação das regras
  js/gerador.js       gerador rápido (heurístico)
  js/otimizador.js    modelo de otimização (HiGHS) e rotação entre turnos
  js/revisao.js       revisão de propostas e diagnóstico
  js/telas.js         telas e janelas
  js/main.js          diálogos, importação/exportação, eventos e inicialização
  vendor/highs/       highs-js 1.16 (HiGHS em WebAssembly, licença MIT)
```

Site: https://victor-torezani.github.io/escalas/

Sem etapa de compilação e sem dependências instaladas: os arquivos são servidos como estão.

## Rodar no computador

O otimizador carrega `highs.wasm` por `fetch`, que o navegador bloqueia ao abrir o arquivo direto (`file://`). Rode um servidor local na pasta `docs`:

```
cd docs
python -m http.server 8000
```

e abra http://localhost:8000.

## Dados

Este repositório é **público**. Nenhum dado real (nomes, escalas, exportações JSON, planilhas) deve ser incluído — o `.gitignore` bloqueia `*.json`, planilhas e o arquivo antigo `Escala 5x2.html`. Os dados ficam no navegador de quem usa (por enquanto) e, na próxima etapa, no Firebase, com login.
