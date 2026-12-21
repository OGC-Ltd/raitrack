/**
 * Picking the technician who works a repair job (Workshop › job, the
 * assessment step and "Assign a technician").
 *
 * Only FactorySuite's sensor technicians for this organisation's factories
 * are offered (GET /repairs/technicians, its factorySuite list). Their email
 * goes to FactorySuite with the ticket, so its job card reaches them. Our own
 * accounts and typed names are not offered.
 */

/** The groups the select shows. Empty when FactorySuite lists nobody. */
export function technicianGroups(choices) {
  const fs = choices?.factorySuite ?? [];
  if (!fs.length) return [];
  return [{
    label: "FactorySuite technicians",
    options: fs.map((t) => ({ value: `fs:${t.id}`, label: t.name, hint: t.email ?? "no email on FactorySuite" })),
  }];
}

/** One line under the select when the FactorySuite list is empty, or null. */
export function registerNote(choices) {
  if (!choices) return null;
  if (choices.factorySuiteOk === false) return "FactorySuite's technician list could not be read just now. Try again shortly.";
  if (!(choices.factorySuite ?? []).length) return "FactorySuite lists no technicians for this organisation.";
  return null;
}

/** The body the server takes, or null when nothing is picked yet. */
export function pickBody(value) {
  if (value?.startsWith("fs:") && value.length > 3) return { factorySuiteId: value.slice(3) };
  return null;
}

/** The person a pick names, for the toast. */
export function pickLabel(choices, value) {
  for (const g of technicianGroups(choices)) {
    const o = g.options.find((x) => x.value === value);
    if (o) return o.label;
  }
  return null;
}
