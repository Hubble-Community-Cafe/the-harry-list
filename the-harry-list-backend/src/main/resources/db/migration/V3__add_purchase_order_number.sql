-- TU/e's purchase order (PO) number for the invoice, next to the cost centre. Nullable: existing
-- reservations do not have one, and only TU/e invoices need it.

ALTER TABLE `reservation`
  ADD COLUMN `purchase_order_number` varchar(100) DEFAULT NULL;
