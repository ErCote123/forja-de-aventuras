export const api = 'https://forja-de-aventuras-api.onrender.com';

export async function serverRequest(path, payload, signal) {
  const response = await fetch(api + path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(295000)]) : AbortSignal.timeout(150000),
    body: JSON.stringify(payload),
  });
  const data = await response.json().catch(() => null);
  if (!response.ok || !data) throw new Error(data?.error || 'El servidor no pudo completar la solicitud.');
  return data;
}
