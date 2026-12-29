# Hora das compras de cartão (29/12/2026)

- O Itaú envia a hora do cartão já em horário de Brasília, porém rotulada como UTC (`Z`). Na conta corrente (Pix, boleto) o UTC é de verdade.
- `inv_cartao.hora` guarda o valor como veio. O gatilho `inv_cartao_data_local` (before insert/update) calcula `data` a partir dela, sem converter fuso, então as rotinas não precisam mudar.
- O painel corrige o rótulo em `vrDespRows` (`horaCartao`, em `js/despesas.js`).
- Migração: `inv_cartao_data_pela_hora_local`.
