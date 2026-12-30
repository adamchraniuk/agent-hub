/** The columns of an InvoiceSummary, all but its Findings. */
export const SUMMARY = `
  id, company_id AS "companyId", direction, number, state, source, net, vat, gross, currency, out_of_scope AS "outOfScope",
  issued_on::text AS "issuedOn", due_on::text AS "dueOn", paid_on::text AS "paidOn", by_model AS "byModel", corrected, unsure,
  CASE direction WHEN 'sales' THEN buyer->>'name' ELSE seller->>'name' END AS partner`;
