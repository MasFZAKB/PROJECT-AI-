export const API = (import.meta.env.VITE_API_URL || "").replace(/\/$/, "");

export const fileUrl = (path) => (path ? `${API}${path}` : null);

export async function apiFetch(path, options) {
  let response;
  try {
    response = await fetch(`${API}${path}`, options);
  } catch {
    throw new Error(
      `Backend tidak terjangkau. Pastikan server berjalan di ${API}`,
    );
  }
  if (!response.ok) {
    const body = await response.json().catch(() => ({}));
    throw new Error(body.detail || `Permintaan gagal (${response.status}).`);
  }
  return response.status === 204 ? null : response.json();
}

const dateFormat = new Intl.DateTimeFormat("id-ID", {
  day: "numeric",
  month: "short",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
});

export const formatDate = (iso) => {
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? iso : dateFormat.format(date);
};

export const pad = (n) => String(n ?? 0).padStart(2, "0");
