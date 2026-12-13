import { useCallback, useEffect, useRef, useState } from "react";
import DetectionImage from "./DetectionImage.jsx";
import HistoryPage from "./HistoryPage.jsx";
import Icon from "./Icon.jsx";
import { API, apiFetch, fileUrl, pad } from "./api.js";
import "./index.css";
import "./App.css";

// Daftar cadangan jika backend mati; samakan dengan config.CATEGORIES di backend.
const defaultCategories = [
  { name: "Kursi", color: "#6478e8" },
  { name: "Meja", color: "#d69b42" },
  { name: "Papan tulis", color: "#299c83" },
  { name: "Laptop", color: "#bc78d4" },
  { name: "Lemari", color: "#dc7777" },
  { name: "Buku", color: "#e0679a" },
  { name: "Tas", color: "#4aa3c9" },
  { name: "Botol", color: "#7cb342" },
  { name: "Jam", color: "#f0883e" },
  { name: "Ponsel", color: "#8e7cc3" },
  // { name: "Monitor", color: "#3f8f8f" }, // dinonaktifkan (DISABLED_CATEGORIES di backend)
  { name: "Keyboard", color: "#a1887f" },
  { name: "Mouse", color: "#c0a030" },
  { name: "Gunting", color: "#d1495b" },
];

// Kategori nonaktif: tidak tampil di filter, tapi warnanya dipakai agar
// riwayat lama yang masih berisi kategori ini tetap tampil benar.
const defaultDisabledCategories = [{ name: "Monitor", color: "#3f8f8f" }];

function readRoute() {
  const [page, id] = window.location.hash.replace(/^#/, "").split("/");
  if (page === "riwayat") {
    const n = Number(id);
    return { page, id: id && Number.isInteger(n) ? n : null };
  }
  return { page: page === "analisis" ? "analisis" : "dashboard", id: null };
}

function readSavedTheme() {
  try {
    const saved =
      localStorage.getItem("detekta-theme") ??
      localStorage.getItem("sightly-theme") ??
      localStorage.getItem("kelasku-theme"); // kunci lama, agar tema tersimpan tidak hilang
    return saved === "dark";
  } catch {
    return false;
  }
}

export default function App() {
  const [dark, setDark] = useState(readSavedTheme);
  const [image, setImage] = useState(null);
  const [fileName, setFileName] = useState("");
  const [activeCategory, setActiveCategory] = useState("Semua objek");
  const [dragging, setDragging] = useState(false);
  const [categories, setCategories] = useState(defaultCategories);
  const [disabledCategories, setDisabledCategories] = useState(
    defaultDisabledCategories,
  );
  const [result, setResult] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [online, setOnline] = useState(false);
  const [stats, setStats] = useState(null);
  const [route, setRoute] = useState(readRoute);
  const fileInput = useRef(null);
  const requestId = useRef(0);

  useEffect(() => {
    document.documentElement.dataset.theme = dark ? "dark" : "light";

    try {
      localStorage.setItem("detekta-theme", dark ? "dark" : "light");
    } catch {
      // Tema tetap berfungsi meskipun penyimpanan browser tidak tersedia.
    }
  }, [dark]);

  useEffect(() => {
    return () => {
      if (image) URL.revokeObjectURL(image);
    };
  }, [image]);

  useEffect(() => {
    fetch(`${API}/api/categories`)
      .then((response) => response.json())
      .then((data) => {
        setCategories(data.categories);
        if (Array.isArray(data.disabled_categories)) {
          setDisabledCategories(data.disabled_categories);
        }
        setOnline(true);
      })
      .catch(() => setOnline(false)); // pakai daftar bawaan jika backend mati
  }, []);

  const refreshStats = useCallback(() => {
    apiFetch("/api/stats")
      .then(setStats)
      .catch(() => setStats(null));
  }, []);

  useEffect(() => {
    refreshStats();
  }, [refreshStats]);

  useEffect(() => {
    const onHashChange = () => setRoute(readRoute());
    window.addEventListener("hashchange", onHashChange);
    return () => window.removeEventListener("hashchange", onHashChange);
  }, []);

  useEffect(() => {
    // Gulir ke bagian yang sesuai setelah halaman berganti.
    if (route.page === "analisis") {
      document.getElementById("analisis")?.scrollIntoView({ behavior: "smooth" });
    } else {
      window.scrollTo(0, 0);
    }
  }, [route]);

  async function analyze(file) {
    const id = ++requestId.current;
    setLoading(true);
    setError("");
    setResult(null);

    try {
      const form = new FormData();
      form.append("file", file);
      const response = await fetch(`${API}/api/detect`, {
        method: "POST",
        body: form,
      });
      if (!response.ok) {
        const body = await response.json().catch(() => ({}));
        throw new Error(body.detail || "Gagal menganalisis foto.");
      }
      const data = await response.json();
      if (id === requestId.current) setResult(data);
      if (data.id != null) refreshStats();
    } catch (err) {
      if (id !== requestId.current) return;
      setError(
        err instanceof TypeError
          ? `Backend tidak terjangkau. Pastikan server berjalan di ${API}`
          : err.message,
      );
    } finally {
      if (id === requestId.current) setLoading(false);
    }
  }

  function handleFile(file) {
    if (!file) return;

    if (!file.type.startsWith("image/")) {
      alert("Pilih file gambar seperti JPG, PNG, atau WEBP.");
      return;
    }

    if (file.size > 10 * 1024 * 1024) {
      alert("Ukuran foto maksimal 10 MB.");
      return;
    }

    setImage(URL.createObjectURL(file));
    setFileName(file.name);
    setActiveCategory("Semua objek");
    analyze(file);
  }

  function removeImage() {
    requestId.current++; // batalkan hasil analisis yang masih berjalan
    setResult(null);
    setError("");
    setLoading(false);
    setImage(null);
    setFileName("");
    if (fileInput.current) fileInput.current.value = "";
  }

  const colorOf = (name) =>
    (
      categories.find((category) => category.name === name) ??
      disabledCategories.find((category) => category.name === name)
    )?.color ?? "#999";
  const visibleCounts = result
    ? Object.entries(result.counts).filter(
        ([name]) => activeCategory === "Semua objek" || name === activeCategory,
      )
    : [];

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <a className="brand" href="#" aria-label="Detekta beranda">
          <span className="brand-mark">D</span>
          <span className="brand-name">
            Detekta<span>.</span>
          </span>
        </a>

        <div className="sidebar-section">
          <p className="sidebar-label">WORKSPACE</p>
          <nav className="navigation">
            <a
              href="#dashboard"
              className={`nav-link ${route.page === "dashboard" ? "active" : ""}`}
              aria-current={route.page === "dashboard" ? "page" : undefined}
            >
              <Icon name="grid" />
              <span>Dashboard</span>
            </a>
            <a
              href="#analisis"
              className={`nav-link ${route.page === "analisis" ? "active" : ""}`}
              aria-current={route.page === "analisis" ? "page" : undefined}
            >
              <Icon name="image" />
              <span>Analisis gambar</span>
            </a>
            <a
              href="#riwayat"
              className={`nav-link ${route.page === "riwayat" ? "active" : ""}`}
              aria-current={route.page === "riwayat" ? "page" : undefined}
            >
              <Icon name="history" />
              <span>Riwayat analisis</span>
              {stats?.photos > 0 && (
                <span className="nav-count">{stats.photos}</span>
              )}
            </a>
          </nav>
        </div>

        <div className="sidebar-bottom">
          <div className="sidebar-note">
            <span
              className={`note-indicator ${online ? "online" : "offline"}`}
            />
            <div>
              <strong>Status Backend</strong>
              <p>
                {online ? "Backend AI terhubung" : "Backend belum terhubung"}
              </p>
            </div>
          </div>{" "}
          <div className="profile">
            <div className="avatar">D</div>
            <div className="profile-info">
              <strong>Detekta Workspace</strong>
              <span>Proyek kelompok</span>
            </div>
            <button
              className="icon-button"
              title={dark ? "Aktifkan mode terang" : "Aktifkan mode gelap"}
              aria-label={dark ? "Aktifkan mode terang" : "Aktifkan mode gelap"}
              onClick={() => setDark((value) => !value)}
            >
              <Icon name={dark ? "sun" : "moon"} size={18} />
            </button>
          </div>
        </div>
      </aside>

      <main className="main-content" id="dashboard">
        <header className="topbar">
          <div className="breadcrumb">
            Workspace <Icon name="chevron" size={15} />
            <span>
              {route.page === "riwayat"
                ? "Riwayat analisis"
                : route.page === "analisis"
                  ? "Analisis gambar"
                  : "Dashboard"}
            </span>
          </div>
          <div className="topbar-actions">
            <span className="environment"></span>
            <button
              className="theme-button"
              onClick={() => setDark((value) => !value)}
              aria-label={dark ? "Gunakan mode terang" : "Gunakan mode gelap"}
              title={dark ? "Mode terang" : "Mode gelap"}
            >
              <Icon name={dark ? "sun" : "moon"} size={18} />
              <span>{dark ? "Mode terang" : "Mode gelap"}</span>
            </button>
          </div>
        </header>

        <div className="page-content">
          {route.page === "riwayat" ? (
            <>
              <section className="welcome-row">
                <div>
                  <p className="eyebrow">ARSIP · HASIL ANALISIS</p>
                  <h1>Riwayat analisis</h1>
                  <p className="welcome-description">
                    Lihat kembali foto kelas yang pernah dianalisis beserta
                    hasil deteksinya.
                  </p>
                </div>
                <a className="primary-button" href="#analisis">
                  <Icon name="upload" size={17} /> Analisis foto baru
                </a>
              </section>
              <HistoryPage
                selectedId={route.id}
                colorOf={colorOf}
                onChanged={refreshStats}
              />
            </>
          ) : (
          <>
          <section className="welcome-row">
            <div>
              <p className="eyebrow">RUANG KELAS · COMPUTER VISION</p>
              <h1>Dashboard</h1>
              <p className="welcome-description">
                Kenali dan hitung objek di ruang kelas melalui satu foto.
              </p>
            </div>
          </section>

          <section className="stats-grid" aria-label="Ringkasan aplikasi">
            <article className="stat-card">
              <div className="stat-top">
                <span className="stat-label">Foto dianalisis</span>
                <span className="stat-icon">
                  <Icon name="image" size={18} />
                </span>
              </div>
              <div className="stat-value">{stats ? pad(stats.photos) : "—"}</div>
              <p className="stat-caption">
                {!stats ? (
                  "Backend belum terhubung"
                ) : stats.photos > 0 ? (
                  <a className="stat-link" href="#riwayat">
                    Lihat semua di riwayat
                  </a>
                ) : (
                  "Belum ada foto yang dianalisis"
                )}
              </p>
            </article>
            <article className="stat-card">
              <div className="stat-top">
                <span className="stat-label">Objek terdeteksi</span>
                <span className="stat-icon">
                  <Icon name="grid" size={18} />
                </span>
              </div>
              <div className="stat-value">{stats ? pad(stats.objects) : "—"}</div>
              <p className="stat-caption">
                {loading
                  ? "Menganalisis foto…"
                  : result
                    ? `Foto terakhir: ${result.total} objek dalam ${Math.round(result.inference_ms)} ms`
                    : "Total dari semua analisis"}
              </p>
            </article>
            <article className="stat-card">
              <div className="stat-top">
                <span className="stat-label">Kategori objek</span>
                <span className="stat-icon">
                  <Icon name="file" size={18} />
                </span>
              </div>
              <div className="stat-value">
                {String(categories.length).padStart(2, "0")}
              </div>
              <p className="stat-caption">Kategori objek yang dikenali</p>
            </article>
          </section>

          <section className="workspace-grid" id="analisis">
            <article className="panel upload-panel">
              <div className="panel-heading">
                <div>
                  <p className="panel-kicker">LANGKAH 01</p>
                  <h2>Foto ruang kelas</h2>
                  <p className="panel-description">
                    Unggah gambar sebagai bahan analisis.
                  </p>
                </div>
                {image && (
                  <button className="text-button" onClick={removeImage}>
                    <Icon name="close" size={15} /> Hapus foto
                  </button>
                )}
              </div>

              <input
                ref={fileInput}
                className="visually-hidden"
                type="file"
                accept="image/png,image/jpeg,image/webp"
                onChange={(event) => handleFile(event.target.files?.[0])}
              />

              {image ? (
                <div className="image-preview">
                  <img src={image} alt="Pratinjau ruang kelas yang diunggah" />
                  <div className="preview-overlay">
                    <div className="preview-file">
                      <Icon name="image" size={16} />
                      <span title={fileName}>{fileName}</span>
                    </div>
                    <button
                      className="preview-change"
                      onClick={() => fileInput.current?.click()}
                    >
                      Ganti foto
                    </button>
                  </div>
                </div>
              ) : (
                <div
                  className={`dropzone ${dragging ? "dragging" : ""}`}
                  onDragOver={(event) => {
                    event.preventDefault();
                    setDragging(true);
                  }}
                  onDragLeave={() => setDragging(false)}
                  onDrop={(event) => {
                    event.preventDefault();
                    setDragging(false);
                    handleFile(event.dataTransfer.files?.[0]);
                  }}
                >
                  <div className="upload-icon">
                    <Icon name="upload" size={23} />
                  </div>
                  <h3>Mulai dengan foto kelas</h3>
                  <p>Seret gambar ke sini, atau pilih file dari perangkatmu.</p>
                  <button
                    className="primary-button"
                    onClick={() => fileInput.current?.click()}
                  >
                    <Icon name="upload" size={17} />
                    Pilih foto
                  </button>
                  <span className="file-hint">
                    JPG, PNG atau WEBP · Maks. 10 MB
                  </span>
                </div>
              )}

              <div className="upload-footer">
                <div className="footer-status">
                  <span
                    className={`status-indicator ${image ? "ready" : ""}`}
                  />
                  {image ? "Foto berhasil dimuat" : "Menunggu unggahan"}
                </div>
                <span>Foto dikirim ke backend lokal untuk dianalisis</span>
              </div>
            </article>

            <article className="panel results-panel">
              <div className="panel-heading">
                <div>
                  <p className="panel-kicker">LANGKAH 02</p>
                  <h2>Hasil deteksi</h2>
                  <p className="panel-description">
                    Ringkasan objek dari model computer vision.
                  </p>
                </div>
                <span className="coming-badge">
                  {loading
                    ? "Memproses…"
                    : result
                      ? `${result.total} objek`
                      : online
                        ? "Siap"
                        : "Belum terhubung"}
                </span>
              </div>

              {loading ? (
                <div className="results-empty">
                  <div className="spinner" />
                  <h3>Menganalisis foto…</h3>
                  <p>Model YOLO sedang mengenali objek di foto kelas.</p>
                </div>
              ) : error ? (
                <div className="results-empty">
                  <h3>Terjadi kendala</h3>
                  <p>{error}</p>
                </div>
              ) : result ? (
                <div className="results-body">
                  <DetectionImage
                    className="results-image"
                    src={fileUrl(result.original_url) ?? image}
                    detections={result.detections}
                    width={result.width}
                    height={result.height}
                    filter={activeCategory}
                    colorOf={colorOf}
                  />
                  {result.id != null && (
                    <a className="stat-link" href={`#riwayat/${result.id}`}>
                      Tersimpan di riwayat · lihat detail
                    </a>
                  )}
                  {visibleCounts.length === 0 ? (
                    <p className="results-none">
                      {result.total === 0
                        ? "Tidak ada objek terdeteksi. Coba foto yang lebih jelas."
                        : `Tidak ada "${activeCategory}" pada foto ini.`}
                    </p>
                  ) : (
                    <ul className="results-counts">
                      {visibleCounts.map(([name, count]) => (
                        <li key={name}>
                          <span
                            className="category-dot"
                            style={{ backgroundColor: colorOf(name) }}
                          />
                          <span className="count-name">{name}</span>
                          <strong>{count}</strong>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              ) : (
                <div className="results-empty">
                  <div className="empty-illustration">
                    <div className="empty-frame">
                      <Icon name="image" size={29} />
                      <span className="frame-corner corner-tl" />
                      <span className="frame-corner corner-tr" />
                      <span className="frame-corner corner-bl" />
                      <span className="frame-corner corner-br" />
                    </div>
                  </div>
                  <h3>Hasil akan muncul di sini</h3>
                  <p>
                    Unggah foto kelas, lalu jumlah objek dan kotak deteksi akan
                    ditampilkan pada bagian ini.
                  </p>
                </div>
              )}

              <div className="results-footer">
                <span>Model</span>
                <span className="model-value">
                  YOLO ·{" "}
                  {result
                    ? result.model.mode === "hybrid"
                      ? "Hybrid (kustom + COCO)"
                      : result.model.mode === "custom"
                      ? "Model kustom"
                      : "COCO pretrained"
                    : "Siap menganalisis"}
                </span>
              </div>
            </article>
          </section>

          <section className="panel category-panel">
            <div className="category-heading">
              <div>
                <p className="panel-kicker">REFERENSI ANALISIS</p>
                <h2>Kategori objek</h2>
                <p className="panel-description">
                  Pilih kategori untuk memfilter hasil deteksi.
                </p>
              </div>
              <span className="category-count">
                {String(categories.length).padStart(2, "0")} kategori
              </span>
            </div>

            <div className="category-list">
              <button
                className={`category-item ${activeCategory === "Semua objek" ? "selected" : ""}`}
                onClick={() => setActiveCategory("Semua objek")}
              >
                <span className="category-dot all-dot" />
                <span>Semua objek</span>
                <span className="category-arrow">
                  <Icon name="chevron" size={16} />
                </span>
              </button>
              {categories.map((category) => (
                <button
                  className={`category-item ${activeCategory === category.name ? "selected" : ""}`}
                  key={category.name}
                  onClick={() => setActiveCategory(category.name)}
                >
                  <span
                    className="category-dot"
                    style={{ backgroundColor: category.color }}
                  />
                  <span>{category.name}</span>
                  <span className="category-arrow">
                    <Icon name="chevron" size={16} />
                  </span>
                </button>
              ))}
            </div>

            <div className="category-note">
              <Icon name="file" size={17} />
              <p>
                <strong>{activeCategory}</strong>
                {result
                  ? activeCategory === "Semua objek"
                    ? ` — ${result.total} objek terdeteksi pada foto.`
                    : ` — ${result.counts[activeCategory] ?? 0} terdeteksi pada foto.`
                  : image
                    ? " dipilih. Hasil akan tampil setelah analisis selesai."
                    : " — unggah foto terlebih dahulu untuk melihat jumlah objek."}
              </p>
            </div>
          </section>
          </>
          )}

          <footer className="page-footer">
            <span>
              Detekta <span className="footer-dot">·</span> Deteksi AI.
            </span>
          </footer>
        </div>
      </main>
    </div>
  );
}
