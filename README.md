# Rizzo · Ensaio de Natal

Sistema do ensaio de Natal da Rizzo Fotografia.

- **`docs/`** – galeria do cliente (publicada em https://ammandaamr-dev.github.io/rizzo-natal/). O cliente escaneia o QR Code do cartão, digita a senha e vê só as fotos dele.
- **`operador/`** – app que roda no MacBook durante o evento.
- **`supabase/`** – funções do servidor (banco no projeto Supabase "wishlist-amanda", tabelas `natal_*`, bucket `natal`).

## Como usar no evento

1. Ligue a câmera no USB e abra o **Imaging Edge Desktop → Remote**. Em *Configurações de salvamento*, escolha a pasta **Imagens › Rizzo Natal › _Camera** e formato **JPEG** (ou RAW+JPEG).
2. Dê dois cliques em **Abrir Rizzo Natal.command**. O app abre no navegador.
3. **Novo ensaio**: digite o nome da família e o código do cartão → *Começar*. Toda foto que chegar vai para essa família (pasta própria em Imagens › Rizzo Natal › data).
4. **Escolher fotos**: escolha com o cliente 1 ou 4 fotos → *Confirmar*. As escolhidas vão sem marca d'água e em alta; as outras ficam com a logo Rizzo.
5. **Próximo cliente**.

## Edição de Natal

Coloque um filtro **.cube** com o nome `filtro-natal.cube` em *Imagens › Rizzo Natal*. O app troca na hora. Sem ele, usa um filtro de Natal provisório.

## Cartões

Abra http://localhost:4321/cartoes (ou `?de=1&ate=50`) e use *Imprimir / Salvar PDF*. 10 cartões por folha A4, tamanho cartão de visita.
