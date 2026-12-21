/**
 * Picking the technician who works a repair job (Workshop › job, the
 * assessment step and "Assign a technician").
 *
 * The server lists two kinds of people (GET /repairs/technicians):
 *   · FactorySuite's sensor technicians for this organisation's factories.
 *     Their email goes to FactorySuite with the ticket, so its job card
 *     reaches them.
 *   · This organisation's own accounts that take repair jobs.
 * A FactorySuite technician who also has an account here (same email) is
 * listed once, under FactorySuite. Anyone else is typed by name.
 */

export const NAMED = "named";

/** The groups the select shows, in order. Empty groups are left out. */
export function technicianGroups(choices) {
  const fs = choices?.factorySuite ?? [];
  const linked = new Set(fs.map((t) => t.userId).filter(Boolean));
  const accounts = (choices?.accounts ?? []).filter((a) => !linked.has(a.id));
  const groups = [];
  if (fs.length) {
    groups.push({
      label: "FactorySuite technicians",
      options: fs.map((t) => ({ value: `fs:${t.id}`, label: t.name, hint: t.email ?? "no email on FactorySuite" })),
    });
  }
  if (accounts.length) {
    groups.push({
      label: "Technicians with an account",
      options: accounts.map((a) => ({ value: `u:${a.id}`, label: a.fullName || a.email, hint: a.email ?? "" })),
    });
  }
  return groups;
}

/** One line under the select when the FactorySuite list is empty, or null. */
export function registerNote(choices) {
  if (!choices) return null;
  if (choices.factorySuiteOk === false) return "FactorySuite's technician list could not be read just now. Pick an account or type a name.";
  if (!(choices.factorySuite ?? []).length) return "FactorySuite lists no technicians for this organisation.";
  return null;
}

/** The body the server takes, or null when nothing is picked yet. */
export function pickBody(value, name) {
  if (value?.startsWith("fs:")) return { factorySuiteId: value.slice(3) };
  if (value?.startsWith("u:")) return { technicianId: value.slice(2) };
  if (value === NAMED && name?.trim()) return { name: name.trim() };
  return null;
}

/** The person a pick names, for the toast. */
export function pickLabel(choices, value, name) {
  if (value === NAMED) return name?.trim() || null;
  for (const g of technicianGroups(choices)) {
    const o = g.options.find((x) => x.value === value);
    if (o) return o.label;
  }
  return null;
}
