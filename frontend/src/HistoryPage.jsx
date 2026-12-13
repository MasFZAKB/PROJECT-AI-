import { useCallback, useEffect, useState } from "react";
import DetectionImage, { ALL } from "./DetectionImage.jsx";
import Icon from "./Icon.jsx";
import { apiFetch, fileUrl, formatDate, pad } from "./api.js";

const PAGE_SIZE = 12;

function sortedCounts(counts) {
  return Object.entries(counts).sort((a, b) => b[1] - a[1]);
}

function HistoryCard({ item, colorOf, selectable, selected, onToggle }) {
  const counts = sortedCounts(item.counts);
  const thumb = fileUrl(item.annotated_url);
  const [broken, setBroken] = useState(false);

  function handleClick(event) {
    if (!selectable) return;
    event.preventDefault();
    onToggle(item.id);
  }

  const className = [
    "history-card",
    selectable && "selectable",
    selected && "selected",
  ]
    .filter(Boolean)
    .join(" ");

  return (
    <a
      className={className}
      href={`#riwayat/${item.id}`}
      onClick={handleClick}
      aria-pressed={selectable ? selected : undefined}
    >
      <div className="history-thumb">
        {thumb && !broken ? (
          <img
            src={thumb}
            alt={`Hasil deteksi ${item.filename}`}
            loading="lazy"
            onError={() => setBroken(true)}
          />
        ) : (
          <Icon name="image" size={26} />
        )}
        <span className="history-total">{item.total} objek</span>
        {selectable && (
          <span className="history-check" aria-hidden="true">
            {selected && <Icon name="check" size={14} />}
          </span>
        )}
      </div>
      <div className="history-card-body">
        <strong title={item.filename}>{item.filename}</strong>
        <span className="history-date">
          <Icon name="clock" size={13} />
          {formatDate(item.created_at)}
        </span>
        <div className="history-chips">
          {counts.length === 0 ? (
            <span className="history-chip muted">Tidak ada objek</span>
          ) : (
            <>
              {counts.slice(0, 3).map(([name, count]) => (
                <span className="history-chip" key={name}>
                  <span
                    className="category-dot"
                    style={{ backgroundColor: colorOf(name) }}
                  />
                  {name} {count}
                </span>
              ))}
              {counts.length > 3 && (
                <span className="history-chip muted">
                  +{counts.length - 3} lainnya
                </span>
              )}
            </>
          )}
        </div>
      </div>
    </a>
  );
}

function HistoryDetail({ id, colorOf, onDeleted }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const [showOriginal, setShowOriginal] = useState(false);
  const [filter, setFilter] = useState(ALL);
  const [confirming, setConfirming] = useState(false);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    let active = true;
    apiFetch(`/api/history/${id}`)
      .then((body) => active && setData(body))
      .catch((err) => active && setError(err.message));
    return () => {
      active = false;
    };
  }, [id]);

  async function remove() {
    setDeleting(true);
    try {
      await apiFetch(`/api/history/${id}`, { method: "DELETE" });
      onDeleted(id);
    } catch (err) {
      setError(err.message);
      setDeleting(false);
      setConfirming(false);
    }
  }

  const back = (
    <a className="back-link" href="#riwayat">
      <Icon name="back" size={16} /> Kembali ke riwayat
    </a>
  );

  if (error) {
    return (
      <>
        {back}
        <section className="panel results-empty">
          <h3>Riwayat tidak bisa dibuka</h3>
          <p>{error}</p>
        </section>
      </>
    );
  }

  if (!data) {
    return (
      <>
        {back}
        <section className="panel results-empty">
          <div className="spinner" />
          <h3>Memuat detail analisis…</h3>
        </section>
      </>
    );
  }

  const counts = sortedCounts(data.counts);
  // Kotak digambar di frontend di atas foto asli agar bisa difilter per kategori.
  // Jika foto asli tidak ada, pakai gambar hasil dari backend.
  const overlay = !showOriginal && Boolean(data.original_url);
  const imageSrc = fileUrl(
    showOriginal || overlay ? data.original_url : data.annotated_url,
  );
  const visibleDetections = data.detections.filter(
    (d) => filter === ALL || d.label === filter,
  );

  return (
    <>
      {back}
      <section className="history-detail">
        <article className="panel">
          <div className="panel-heading">
            <div>
              <p className="panel-kicker">ANALISIS #{data.id}</p>
              <h2 className="detail-title" title={data.filename}>
                {data.filename}
              </h2>
              <p className="panel-description">
                {formatDate(data.created_at ?? "")}
              </p>
            </div>
            {data.original_url && (
              <div className="segmented" role="group" aria-label="Tampilan foto">
                <button
                  className={!showOriginal ? "on" : ""}
                  onClick={() => setShowOriginal(false)}
                >
                  Hasil deteksi
                </button>
                <button
                  className={showOriginal ? "on" : ""}
                  onClick={() => setShowOriginal(true)}
                >
                  Foto asli
                </button>
              </div>
            )}
          </div>
          <div className="detail-image">
            {imageSrc && overlay ? (
              <DetectionImage
                src={imageSrc}
                detections={data.detections}
                width={data.width}
                height={data.height}
                filter={filter}
                colorOf={colorOf}
              />
            ) : imageSrc ? (
              <img
                src={imageSrc}
                alt={showOriginal ? "Foto asli" : "Foto dengan kotak deteksi"}
              />
            ) : (
              <p className="results-none">Foto tidak tersimpan.</p>
            )}
          </div>
        </article>

        <aside className="panel detail-side">
          <dl className="detail-meta">
            <div>
              <dt>Total objek</dt>
              <dd>{pad(data.total)}</dd>
            </div>
            <div>
              <dt>Ukuran foto</dt>
              <dd>
                {data.width}×{data.height}
              </dd>
            </div>
            <div>
              <dt>Waktu proses</dt>
              <dd>{Math.round(data.inference_ms)} ms</dd>
            </div>
          </dl>

          <h3 className="detail-heading">Jumlah per kategori</h3>
          {counts.length === 0 ? (
            <p className="results-none">Tidak ada objek terdeteksi.</p>
          ) : (
            <>
              <p className="detail-hint">
                Klik kategori untuk menampilkan kotaknya saja.
              </p>
              <ul className="results-counts filterable">
                <li>
                  <button
                    className={filter === ALL ? "on" : ""}
                    aria-pressed={filter === ALL}
                    onClick={() => setFilter(ALL)}
                  >
                    <span className="category-dot all-dot" />
                    <span className="count-name">{ALL}</span>
                    <strong>{data.total}</strong>
                  </button>
                </li>
                {counts.map(([name, count]) => (
                  <li key={name}>
                    <button
                      className={filter === name ? "on" : ""}
                      aria-pressed={filter === name}
                      onClick={() => {
                        setFilter(filter === name ? ALL : name);
                        setShowOriginal(false);
                      }}
                    >
                      <span
                        className="category-dot"
                        style={{ backgroundColor: colorOf(name) }}
                      />
                      <span className="count-name">{name}</span>
                      <strong>{count}</strong>
                    </button>
                  </li>
                ))}
              </ul>
            </>
          )}

          {visibleDetections.length > 0 && (
            <>
              <h3 className="detail-heading">Daftar deteksi</h3>
              <ol className="detection-list">
                {visibleDetections.map((d, i) => (
                  <li key={i}>
                    <span
                      className="category-dot"
                      style={{ backgroundColor: d.color }}
                    />
                    <span className="count-name">{d.label}</span>
                    <span className="confidence">
                      {Math.round(d.confidence * 100)}%
                    </span>
                  </li>
                ))}
              </ol>
            </>
          )}

          <div className="detail-actions">
            {confirming ? (
              <>
                <span>Hapus analisis ini beserta fotonya?</span>
                <div>
                  <button
                    className="ghost-button"
                    onClick={() => setConfirming(false)}
                    disabled={deleting}
                  >
                    Batal
                  </button>
                  <button
                    className="danger-button"
                    onClick={remove}
                    disabled={deleting}
                  >
                    {deleting ? "Menghapus…" : "Ya, hapus"}
                  </button>
                </div>
              </>
            ) : (
              <button
                className="ghost-button danger"
                onClick={() => setConfirming(true)}
              >
                <Icon name="trash" size={15} /> Hapus dari riwayat
              </button>
            )}
          </div>
        </aside>
      </section>
    </>
  );
}

export default function HistoryPage({ selectedId, colorOf, onChanged }) {
  const [items, setItems] = useState([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [selectMode, setSelectMode] = useState(false);
  const [selected, setSelected] = useState(() => new Set());
  const [confirm, setConfirm] = useState(null); // null | "selected" | "all"
  const [deleting, setDeleting] = useState(false);
  const [actionError, setActionError] = useState("");

  const load = useCallback(async (offset) => {
    setLoading(true);
    setError("");
    try {
      const data = await apiFetch(
        `/api/history?limit=${PAGE_SIZE}&offset=${offset}`,
      );
      setItems((prev) => (offset === 0 ? data.items : [...prev, ...data.items]));
      setTotal(data.total);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (selectedId == null) load(0);
  }, [selectedId, load]);

  function handleDeleted(id) {
    setItems((prev) => prev.filter((item) => item.id !== id));
    setTotal((n) => Math.max(0, n - 1));
    onChanged();
    window.location.hash = "riwayat";
  }

  function exitSelectMode() {
    setSelectMode(false);
    setSelected(new Set());
    setConfirm(null);
    setActionError("");
  }

  function toggleItem(id) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
    setConfirm(null);
  }

  const allLoadedSelected =
    items.length > 0 && items.every((item) => selected.has(item.id));

  function toggleAllLoaded() {
    setSelected(
      allLoadedSelected ? new Set() : new Set(items.map((item) => item.id)),
    );
    setConfirm(null);
  }

  async function deleteSelected() {
    const ids = [...selected];
    if (ids.length === 0) return;
    setDeleting(true);
    setActionError("");
    try {
      const result = await apiFetch("/api/history/delete", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ids }),
      });
      const gone = new Set(ids);
      const remaining = items.filter((item) => !gone.has(item.id));
      const newTotal = Math.max(0, total - result.deleted);
      setItems(remaining);
      setTotal(newTotal);
      exitSelectMode();
      onChanged();
      if (remaining.length === 0 && newTotal > 0) load(0);
    } catch (err) {
      setActionError(err.message);
    } finally {
      setDeleting(false);
    }
  }

  async function deleteAll() {
    setDeleting(true);
    setActionError("");
    try {
      await apiFetch("/api/history", { method: "DELETE" });
      setItems([]);
      setTotal(0);
      exitSelectMode();
      onChanged();
    } catch (err) {
      setActionError(err.message);
    } finally {
      setDeleting(false);
    }
  }

  if (selectedId != null) {
    return (
      <HistoryDetail
        key={selectedId}
        id={selectedId}
        colorOf={colorOf}
        onDeleted={handleDeleted}
      />
    );
  }

  return (
    <section className="panel history-panel">
      <div className="panel-heading">
        <div>
          <p className="panel-kicker">ARSIP</p>
          <h2>Semua analisis</h2>
          <p className="panel-description">
            {selectMode
              ? "Klik foto untuk memilih analisis yang ingin dihapus."
              : "Klik salah satu foto untuk melihat detail hasil deteksinya."}
          </p>
        </div>
        <div className="history-actions">
          <span className="coming-badge">{total} analisis</span>
          {total > 0 && !selectMode && (
            <>
              <button
                className="ghost-button"
                onClick={() => {
                  setSelectMode(true);
                  setConfirm(null);
                }}
              >
                <Icon name="check" size={15} /> Pilih
              </button>
              <button
                className="ghost-button danger"
                onClick={() => setConfirm("all")}
                disabled={deleting}
              >
                <Icon name="trash" size={15} /> Hapus semua
              </button>
            </>
          )}
        </div>
      </div>

      {selectMode && items.length > 0 && (
        <div className="history-toolbar">
          <span>
            <strong>{selected.size}</strong> dipilih
          </span>
          <div>
            <button className="ghost-button" onClick={toggleAllLoaded}>
              {allLoadedSelected ? "Batalkan pilihan" : "Pilih semua yang tampil"}
            </button>
            <button
              className="danger-button"
              onClick={() => setConfirm("selected")}
              disabled={selected.size === 0 || deleting}
            >
              Hapus terpilih{selected.size > 0 ? ` (${selected.size})` : ""}
            </button>
            <button
              className="ghost-button"
              onClick={exitSelectMode}
              disabled={deleting}
            >
              <Icon name="close" size={14} /> Selesai
            </button>
          </div>
        </div>
      )}

      {confirm && (
        <div className="history-confirm" role="alertdialog">
          <span>
            {confirm === "all"
              ? `Hapus SEMUA ${total} analisis beserta fotonya? Tindakan ini tidak bisa dibatalkan.`
              : `Hapus ${selected.size} analisis terpilih beserta fotonya? Tindakan ini tidak bisa dibatalkan.`}
          </span>
          <div>
            <button
              className="ghost-button"
              onClick={() => setConfirm(null)}
              disabled={deleting}
            >
              Batal
            </button>
            <button
              className="danger-button"
              onClick={confirm === "all" ? deleteAll : deleteSelected}
              disabled={deleting}
            >
              {deleting ? "Menghapus…" : "Ya, hapus"}
            </button>
          </div>
        </div>
      )}

      {actionError && (
        <p className="results-none history-error">{actionError}</p>
      )}

      {error && items.length === 0 ? (
        <div className="results-empty">
          <h3>Riwayat belum bisa dimuat</h3>
          <p>{error}</p>
          <button className="primary-button" onClick={() => load(0)}>
            Coba lagi
          </button>
        </div>
      ) : loading && items.length === 0 ? (
        <div className="results-empty">
          <div className="spinner" />
          <h3>Memuat riwayat…</h3>
        </div>
      ) : items.length === 0 ? (
        <div className="results-empty">
          <div className="empty-illustration">
            <Icon name="history" size={29} />
          </div>
          <h3>Belum ada riwayat</h3>
          <p>Setiap foto yang kamu analisis akan tersimpan di sini.</p>
          <a className="primary-button" href="#analisis">
            <Icon name="upload" size={17} /> Analisis foto pertama
          </a>
        </div>
      ) : (
        <>
          <div className="history-grid">
            {items.map((item) => (
              <HistoryCard
                key={item.id}
                item={item}
                colorOf={colorOf}
                selectable={selectMode}
                selected={selected.has(item.id)}
                onToggle={toggleItem}
              />
            ))}
          </div>
          {error && <p className="results-none history-error">{error}</p>}
          {items.length < total && (
            <div className="history-more">
              <button
                className="ghost-button"
                onClick={() => load(items.length)}
                disabled={loading}
              >
                {loading ? "Memuat…" : `Muat lebih banyak (${total - items.length} lagi)`}
              </button>
            </div>
          )}
        </>
      )}
    </section>
  );
}
