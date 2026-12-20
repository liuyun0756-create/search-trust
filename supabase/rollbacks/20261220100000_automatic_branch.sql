-- Disable new automatic writers first; retain immutable receipts and pins.
begin;
drop trigger automatic_reservation_guard on public.prospect_gbp_branch_bindings;
drop trigger automatic_receipt_guard on public.case_gbp_branch_confirmations;
drop function public.guard_automatic_branch();
drop function public.v26_branch_source(uuid,uuid,uuid);
commit;
