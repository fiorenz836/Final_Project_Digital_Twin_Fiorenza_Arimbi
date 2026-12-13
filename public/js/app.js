// ===== Tahap C: viewer, terrain, orthophoto, bangunan, layer control, klik atribut + analisis =====
const CFG = window.DT_CONFIG;
const F = CFG.FIELDS;

if (CFG.TERRAIN_MODE === "ion") Cesium.Ion.defaultAccessToken = CFG.ION_TOKEN;

const AOI = Cesium.Rectangle.fromDegrees(CFG.AOI.west, CFG.AOI.south, CFG.AOI.east, CFG.AOI.north);
const AOI_CENTER = { lon: (CFG.AOI.west + CFG.AOI.east) / 2, lat: (CFG.AOI.south + CFG.AOI.north) / 2 };

const $ = id => document.getElementById(id);
function toast(msg, ms = 5000) {
  const t = $("toast"); t.textContent = msg; t.style.display = "block";
  clearTimeout(toast._t); toast._t = setTimeout(() => (t.style.display = "none"), ms);
}

// ---------- Viewer ----------
const viewer = new Cesium.Viewer("cesiumContainer", {
  baseLayer: new Cesium.ImageryLayer(new Cesium.OpenStreetMapImageryProvider({ url: "https://tile.openstreetmap.org/" })),
  baseLayerPicker: false, geocoder: false, homeButton: false, sceneModePicker: false,
  timeline: false, animation: false, navigationHelpButton: true, fullscreenButton: true,
  infoBox: true, selectionIndicator: true
});
viewer.scene.globe.depthTestAgainstTerrain = true;
viewer.camera.setView({ destination: AOI });

// ---------- Tata letak envPanel agar tidak menimpa Cesium infoBox ----------
(function syncEnvPanelLayout() {
  const panel = $("envPanel");
  const infoBox = viewer.infoBox?.container?.querySelector(".cesium-infoBox");
  if (!panel || !infoBox) return;

  const MARGIN = 12;
  const MIN_SPACE_BELOW = 220;   // ruang minimum sebelum panel dipindah ke kiri infoBox
  const LEFT_PANEL_WIDTH = 280;  // lebar panel kiri termasuk padding/border
  const MOBILE = window.matchMedia("(max-width: 760px)");

  function apply() {
    // Batasi tinggi infoBox supaya tidak menutupi seluruh layar
    const maxInfoHeight = Math.max(260, Math.round(window.innerHeight * 0.45));
    if (viewer.infoBox.viewModel.maxHeight !== maxInfoHeight) {
      viewer.infoBox.viewModel.maxHeight = maxInfoHeight;
    }

    if (MOBILE.matches) {
      panel.style.removeProperty("top");
      panel.style.removeProperty("right");
      panel.style.removeProperty("max-height");
      return;
    }

    let top = MARGIN;
    let right = MARGIN;

    if (infoBox.classList.contains("cesium-infoBox-visible")) {
      const rect = infoBox.getBoundingClientRect();
      const spaceBelow = window.innerHeight - rect.bottom - MARGIN * 2;
      const spaceLeft = rect.left - LEFT_PANEL_WIDTH - MARGIN * 2;

      if (spaceBelow >= MIN_SPACE_BELOW || spaceLeft < panel.offsetWidth + MARGIN) {
        top = rect.bottom + MARGIN;             // tumpuk di bawah infoBox
      } else {
        right = window.innerWidth - rect.left + MARGIN; // geser ke kiri infoBox
      }
    }

    top = Math.max(MARGIN, Math.round(top));
    right = Math.max(MARGIN, Math.round(right));
    panel.style.top = `${top}px`;
    panel.style.right = `${right}px`;
    panel.style.maxHeight = `calc(100vh - ${top + MARGIN}px)`;
  }

  let raf = null;
  function schedule() {
    if (raf) cancelAnimationFrame(raf);
    raf = requestAnimationFrame(() => { raf = null; apply(); });
  }

  // InfoBox dibuka/ditutup lewat perubahan class; tingginya berubah saat data atribut dimuat
  new MutationObserver(schedule).observe(infoBox, { attributes: true, attributeFilter: ["class", "style"] });
  new ResizeObserver(schedule).observe(infoBox);
  window.addEventListener("resize", schedule);
  apply();
})();

// ---------- Terrain dari DTM ----------
function makeTerrain() {
  if (CFG.TERRAIN_MODE === "ion")
    return new Cesium.Terrain(Cesium.CesiumTerrainProvider.fromIonAssetId(CFG.ION_TERRAIN_ASSET_ID));
  if (CFG.TERRAIN_MODE === "local")
    return new Cesium.Terrain(Cesium.CesiumTerrainProvider.fromUrl(CFG.LOCAL_TERRAIN_URL));
  return null;
}
const flatTerrain = () => new Cesium.Terrain(Promise.resolve(new Cesium.EllipsoidTerrainProvider()));
const terrainDTM = makeTerrain();
if (terrainDTM) {
  viewer.scene.setTerrain(terrainDTM);
  terrainDTM.errorEvent.addEventListener(() =>
    toast("Terrain DTM gagal dimuat. Cek TERRAIN_MODE, token, Asset ID, atau folder terrain di config.js."));
}
function terrainProviderReady() {
  return new Promise(resolve => {
    if (!terrainDTM) return resolve(null);
    if (terrainDTM.ready) return resolve(terrainDTM.provider);
    terrainDTM.readyEvent.addEventListener(p => resolve(p));
    terrainDTM.errorEvent.addEventListener(() => resolve(null));
  });
}

// ---------- Orthophoto, hillshade, slope (COG via GeoRasterLayer, fallback ke PNG) ----------
let orthoLayer, hillLayer, slopeLayer;

async function addRasterLayer(name, show) {
  const cogUrl = CFG.COG?.[name];
  const pngCfg = CFG.TILES?.[name];

  // Coba COG dulu (GeoRasterLayer, butuh Cesium 1.110+)
  if (cogUrl && Cesium.GeoRasterLayer) {
    try {
      const layer = await Cesium.GeoRasterLayer.fromUrl(cogUrl, {
        rectangle: AOI,
        maximumLevel: pngCfg?.maxZoom ?? 19
      });
      layer.show = show;
      viewer.imageryLayers.add(layer);
      console.log(`[COG] ${name} loaded via GeoRasterLayer`);
      return layer;
    } catch (e) {
      console.warn(`[COG] ${name} gagal, fallback ke PNG:`, e.message);
    }
  } else if (cogUrl) {
    console.warn(`[COG] GeoRasterLayer tidak tersedia di Cesium ini, pakai PNG`);
  }

  // Fallback: PNG XYZ tiles
  if (pngCfg) {
    const provider = new Cesium.UrlTemplateImageryProvider({
      url: pngCfg.url,
      rectangle: AOI,
      maximumLevel: pngCfg.maxZoom,
      minimumLevel: pngCfg.minZoom ?? 0
    });
    const layer = new Cesium.ImageryLayer(provider);
    layer.show = show;
    viewer.imageryLayers.add(layer);
    console.log(`[PNG] ${name} loaded via UrlTemplateImageryProvider (zoom ${pngCfg.minZoom ?? 0}-${pngCfg.maxZoom})`);
    return layer;
  }

  throw new Error(`Tidak ada sumber data untuk layer ${name}`);
}

// Load layers async (COG prioritas)
const layerPromises = {
  ortho: addRasterLayer("ortho", true),
  hill: addRasterLayer("hillshade", false),
  slope: addRasterLayer("slope", false)
};

async function getLayer(name) {
  const layer = await layerPromises[name];
  return layer;
}

// ---------- Kelompok entity untuk Tahap D dan analisis ----------
const envDS = new Cesium.CustomDataSource("lingkungan");
const analisisDS = new Cesium.CustomDataSource("analisis");
viewer.dataSources.add(envDS);
viewer.dataSources.add(analisisDS);

// ---------- Bangunan LOD1 ----------
const COLORS = {
  base: Cesium.Color.fromCssColorString("#E6E2D6"),
  hit: Cesium.Color.fromCssColorString("#D4A72C"),
  dim: Cesium.Color.fromCssColorString("#8A949C").withAlpha(0.35),
  sel: Cesium.Color.fromCssColorString("#2BB3A3")
};
const state = { buildings: [], filterMin: 0, selected: null };
let bangunanDS = null, konturDS = null;

const prop = (e, key) => {
  const p = e.properties && key ? e.properties[key] : undefined;
  return p && typeof p.getValue === "function" ? p.getValue(Cesium.JulianDate.now()) : undefined;
};
const fmt = (v, d = 1) => (v == null || isNaN(v) ? "-" : Number(v).toFixed(d));

function buildDescription(e) {
  const rows = [
    ["ID", prop(e, F.id)], ["Nama", prop(e, F.nama)], ["Jenis objek", prop(e, F.jenis)],
    ["Tinggi bangunan", `${fmt(e._dt.tinggi)} m`],
    ["Elevasi dasar (elipsoid)", `${fmt(e._dt.base, 2)} m${e._dt.baseFromTerrain ? " (sampel terrain)" : ""}`],
    ["Elevasi atap (elipsoid)", `${fmt(e._dt.base + e._dt.tinggi, 2)} m`],
    ["Sumber tinggi", prop(e, F.sumber)]
  ];
  const shown = new Set(Object.values(F));
  for (const name of e.properties?.propertyNames ?? []) {
    if (!shown.has(name)) rows.push([name, prop(e, name)]);
  }
  return `<table class="cesium-infoBox-defaultTable">${rows
    .filter(r => r[1] !== undefined && r[1] !== null && r[1] !== "")
    .map(([k, v]) => `<tr><th>${k}</th><td>${v}</td></tr>`).join("")}</table>`;
}

function paint() {
  for (const e of state.buildings) {
    let c = COLORS.base;
    if (state.filterMin > 0) c = e._dt.tinggi >= state.filterMin ? COLORS.hit : COLORS.dim;
    if (e === state.selected) c = COLORS.sel;
    e.polygon.material = c;
  }
}

async function loadBuildings() {
  try {
    bangunanDS = await Cesium.GeoJsonDataSource.load(CFG.BUILDINGS_URL);
  } catch (err) {
    toast(`Gagal memuat ${CFG.BUILDINGS_URL}. Cek nama file dan jalankan lewat server.`);
    return;
  }
  const provider = await terrainProviderReady();
  const needBase = [];

  for (const e of bangunanDS.entities.values) {
    if (!e.polygon) continue;
    const base = prop(e, F.base);
    e._dt = {
      tinggi: Number(prop(e, F.tinggi)) || 0,
      base: base === undefined || base === null || base === "" ? null : Number(base),
      baseFromTerrain: false
    };
    if (e._dt.base === null) needBase.push(e);
    e.name = String(prop(e, F.nama) ?? prop(e, F.id) ?? "Bangunan");
    state.buildings.push(e);
  }

  // Kolom base_elev tidak ada: ambil tinggi tanah dari terrain di titik tengah footprint
  if (needBase.length) {
    const now = Cesium.JulianDate.now();
    const carto = needBase.map(e => Cesium.Cartographic.fromCartesian(
      Cesium.BoundingSphere.fromPoints(e.polygon.hierarchy.getValue(now).positions).center));
    if (provider) {
      try { await Cesium.sampleTerrainMostDetailed(provider, carto); } catch (_) { /* biarkan 0 */ }
    }
    needBase.forEach((e, i) => {
      e._dt.base = provider ? (carto[i].height || 0) : 0;
      e._dt.baseFromTerrain = true;
    });
    if (!provider) toast("Kolom base_elev tidak ada dan terrain tidak aktif, bangunan diletakkan di elevasi 0.");
  }

  for (const e of state.buildings) {
    e.polygon.height = e._dt.base;
    e.polygon.extrudedHeight = e._dt.base + e._dt.tinggi;
    e.polygon.outline = false;
    e.polygon.shadows = Cesium.ShadowMode.ENABLED;
    e.description = buildDescription(e);
  }
  paint();
  viewer.dataSources.add(bangunanDS);
  viewer.flyTo(bangunanDS, { duration: 2,
    offset: new Cesium.HeadingPitchRange(0, Cesium.Math.toRadians(-35), 0) });

  // Statistik ringkas dan batas slider tinggi
  const h = state.buildings.map(e => e._dt.tinggi);
  const maxH = Math.ceil(Math.max(...h, 1));
  $("sTinggi").max = maxH;
  const jenis = {};
  state.buildings.forEach(e => { const j = prop(e, F.jenis) ?? "lainnya"; jenis[j] = (jenis[j] || 0) + 1; });
  $("statBangunan").innerHTML =
    `${state.buildings.length} bangunan, tinggi rata-rata ${fmt(h.reduce((a, b) => a + b, 0) / h.length)} m, ` +
    `tertinggi ${fmt(Math.max(...h))} m.<br>` +
    Object.entries(jenis).map(([k, v]) => `${k}: ${v}`).join("<br>");
}

// ---------- Kontur (Lazy-load: GeoJSON WGS84 > GeoJSON lama) ----------
let konturLoadPromise = null;

async function loadContours() {
  if (konturDS) return konturDS;
  if (konturLoadPromise) return konturLoadPromise;

  // Priority: CONTOUR_URL (WGS84) > fallback ke file lama
  const geojsonUrl = CFG.CONTOUR_URL || "data/kontur.geojson";
  const isWGS84 = geojsonUrl.includes("wgs84");
  toast(`Memuat kontur (${isWGS84 ? "WGS84" : "UTM"} GeoJSON: ${geojsonUrl})...`);
  
  konturLoadPromise = (async () => {
    try {
      const ds = await Cesium.GeoJsonDataSource.load(geojsonUrl,
        { clampToGround: true, stroke: Cesium.Color.fromCssColorString("#F2A541"), strokeWidth: 1.5 });
      viewer.dataSources.add(ds);
      toast("Kontur siap", 3000);
      return ds;
    } catch (err) {
      console.error("Gagal load kontur:", err);
      $("cKontur").disabled = true;
      toast("Gagal memuat kontur", 5000);
      throw err;
    } finally {
      konturLoadPromise = null;
    }
  })();

  return konturLoadPromise;
}

loadBuildings();
// loadContours() DIPINDAHKAN ke event handler checkbox cKontur

// ---------- Klik objek: highlight ----------
viewer.selectedEntityChanged.addEventListener(e => {
  state.selected = state.buildings.includes(e) ? e : null;
  paint();
});

// ---------- Layer control ----------
const on = (id, fn) => $(id).addEventListener("input", ev => fn(ev.target));
on("cOrtho", t => getLayer("ortho").then(L => (L.show = t.checked)));
on("aOrtho", t => getLayer("ortho").then(L => (L.alpha = Number(t.value))));
on("cHill", t => getLayer("hill").then(L => (L.show = t.checked)));
on("cSlope", t => getLayer("slope").then(L => (L.show = t.checked)));
on("cKontur", async t => {
  if (t.checked) {
    try {
      konturDS = await loadContours();
      konturDS.show = true;
    } catch (_) {
      t.checked = false; // uncheck kalau gagal
      toast("Gagal load kontur");
    }
  } else {
    if (konturDS) konturDS.show = false;
  }
});
on("cBang", t => bangunanDS && (bangunanDS.show = t.checked));
on("cEnv", t => (envDS.show = t.checked));
on("cTerr", t => {
  if (!terrainDTM) return toast("Terrain DTM belum diatur di config.js.");
  viewer.scene.setTerrain(t.checked ? terrainDTM : flatTerrain());
  if (!t.checked) toast("Terrain dimatikan: bangunan tampak melayang karena tingginya absolut.");
});
$("btnHome").onclick = () => bangunanDS
  ? viewer.flyTo(bangunanDS, { offset: new Cesium.HeadingPitchRange(0, Cesium.Math.toRadians(-35), 0) })
  : viewer.camera.flyTo({ destination: AOI });

// ---------- Analisis 1: bayangan matahari ----------
function setJam(h) {
  const ymd = new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Makassar" });
  const hh = String(Math.floor(h)).padStart(2, "0");
  const mm = String(Math.round((h % 1) * 60)).padStart(2, "0");
  viewer.clock.shouldAnimate = false;
  viewer.clock.currentTime = Cesium.JulianDate.fromIso8601(`${ymd}T${hh}:${mm}:00+08:00`);
  $("oJam").textContent = `${hh}:${mm}`;
}
on("cShadow", t => {
  viewer.shadows = t.checked;
  viewer.terrainShadows = t.checked ? Cesium.ShadowMode.ENABLED : Cesium.ShadowMode.DISABLED;
  viewer.scene.globe.enableLighting = t.checked;
  if (t.checked) setJam(Number($("sJam").value));
});
on("sJam", t => setJam(Number(t.value)));

// ---------- Analisis 2: simulasi genangan ----------
$("sAir").min = CFG.WATER.min; $("sAir").max = CFG.WATER.max; $("sAir").step = CFG.WATER.step;
$("sAir").value = CFG.WATER.min; $("oAir").textContent = CFG.WATER.min;
const air = analisisDS.entities.add({
  name: "Simulasi genangan",
  show: false,
  rectangle: { coordinates: AOI, height: CFG.WATER.min,
    material: Cesium.Color.fromCssColorString("#2E8BC0").withAlpha(0.5) }
});
on("cAir", t => (air.show = t.checked));
on("sAir", t => {
  air.rectangle.height = Number(t.value);
  $("oAir").textContent = t.value;
  if (!$("cAir").checked) { $("cAir").checked = true; air.show = true; }
  const terendam = state.buildings.filter(e => e._dt.base < Number(t.value)).length;
  air.description = `Muka air ${t.value} m (elipsoid). Bangunan dengan dasar di bawah muka air: ${terendam}.`;
});

// ---------- Analisis 3: filter tinggi bangunan ----------
on("sTinggi", t => {
  state.filterMin = Number(t.value);
  $("oTinggi").textContent = t.value;
  const n = state.buildings.filter(e => e._dt.tinggi >= state.filterMin).length;
  $("hasilFilter").textContent = state.filterMin > 0 ? `${n} bangunan disorot` : "";
  paint();
});
