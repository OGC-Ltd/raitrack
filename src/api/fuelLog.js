import { apiFetch } from '../services/api';
import { fileAsBase64 } from './planner';

export const MAX_FUEL_LOG_FILE_BYTES = 15 * 1024 * 1024;
const base = (orgId) => `/api/v1/organisations/${orgId}/fuel-log`;

export async function fetchFuelLog(orgId) {
  const res = await apiFetch(base(orgId));
  return res.data ?? { current: null, history: [] };
}

export async function uploadFuelLog(orgId, { file, fileName = file?.name, rows, read, skipped, sheets }) {
  const data = await fileAsBase64(file);
  const res = await apiFetch(base(orgId), {
    method: 'POST',
    body: JSON.stringify({ fileName, file: data, rows, read, skipped, sheets }),
  });
  return res.data;
}

export async function fuelLogFileLink(orgId, id) {
  const res = await apiFetch(`${base(orgId)}/${encodeURIComponent(id)}/file`);
  return res.data;
}
