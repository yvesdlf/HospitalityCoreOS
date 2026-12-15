-- 0234 added stock_transfers, which refers to a product; test 115 found it
-- missing from the list of tables that make a product's history. Its foreign
-- key already restricts, so nothing would have been lost, but the refusal
-- would have been a bare constraint error rather than "archive it instead".
--
-- The list is a function body, so adding to it means restating it. Test 115
-- compares the list against every table that refers to products, so an entry
-- dropped here goes red there.
create or replace function public.product_history_tables()
returns text[]
language sql
immutable
set search_path to ''
as $$
  select array[
    'stock_movements', 'stock_lots', 'stocktake_lines',
    'goods_receipt_lines', 'supplier_invoice_lines', 'purchase_order_lines',
    'requisition_lines', 'supplier_return_lines', 'rfq_lines', 'contract_prices',
    'recipe_lines', 'sub_recipe_lines', 'menu_item_modifiers',
    'housekeeping_consumables', 'product_pour',
    'stock_transfers'
  ];
$$;
