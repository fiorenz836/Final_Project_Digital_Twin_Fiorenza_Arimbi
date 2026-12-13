window.DT_CONFIG = {
  // Batas AOI (WGS84 / EPSG:4326)
  AOI: { west: 116.695932, south: -0.988092, east: 116.722461, north: -0.957119 },

  // Terrain dari DTM:
  TERRAIN_MODE: "ion",                    // "ion" | "local" | "none"
  ION_TOKEN: "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJub25jZSI6ImgxYzFod29aNnFHRTU1TlkiLCJqdGkiOiJkNjgzMWM2ZC00N2M5LTQwMDQtODRkNC1lYjBlN2JkYTdiOWEiLCJpZCI6NTY2MDM0LCJpc3MiOiJodHRwczovL2FwaS5jZXNpdW0uY29tIiwiYXVkIjoidW5kZWZpbmVkX2RlZmF1bHQiLCJpYXQiOjE3OTY4ODczNDZ9.yfQS_frb4zxZJ91PzAAIJ7CvdgHRy8cUzWqXRDfjBeo",
  ION_TERRAIN_ASSET_ID: 6251151,
  LOCAL_TERRAIN_URL: "data/terrain/",     // untuk TERRAIN_MODE: "local"

  // Tile layers (format lama: PNG XYZ) — fallback kalau COG belum siap
  TILES: {
    ortho:     { url: "data/ortho/{z}/{x}/{y}.png",     maxZoom: 19, minZoom: 15 },
    hillshade: { url: "data/hillshade/{z}/{x}/{y}.png", maxZoom: 18 },
    slope:     { url: "data/slope/{z}/{x}/{y}.png",     maxZoom: 18 }
  },

  // COG (Cloud Optimized GeoTIFF) — butuh Cesium 1.110+ (GeoRasterLayer)
  // Jalankan `node convert-data.js` dulu untuk generate file ini
  COG: {
    ortho:     "data/optimized/ortho_cog.tif",
    hillshade: "data/optimized/hillshade_cog.tif",
    slope:     "data/optimized/slope_cog.tif"
  },

  // Vector tiles (PMtiles) untuk kontur — load via fetch + Cesium Primitive
  CONTOUR_PMTILES: "data/kontur.pmtiles",   // generate via tippecanoe

  // GeoJSON lama (fallback, 37 MB) — akan di-lazy-load
  CONTOUR_URL: "data/kontur_wgs84.geojson", // versi WGS84 (reprojected)

  BUILDINGS_URL: "data/bangunan.geojson",

  FIELDS: { id: "id", nama: "nama", jenis: "jenis", tinggi: "tinggi_m", base: "", sumber: "sumber" },

  // Rentang slider muka air simulasi genangan (meter, elipsoid)
  WATER: { min: 40, max: 140, step: 0.5 },

  // Interval ambil data lingkungan (menit)
  REFRESH_MINUTES: 10,

  // Ambang peringatan
  ALERT: { aqi: 150, rainMmPerHour: 10, trafficRatio: 0.5 }
};
