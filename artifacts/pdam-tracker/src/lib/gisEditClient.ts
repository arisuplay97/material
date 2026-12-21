export async function requestGisEdit(body: Record<string, unknown>) {
  try {
    const response = await fetch('/api/gis/edit', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    const result = await response.json().catch(() => ({}));
    return { ok: response.ok, status: response.status, result };
  } catch {
    return {
      ok: false,
      status: 0,
      result: { error: 'Tidak dapat terhubung ke layanan GIS.' },
    };
  }
}
