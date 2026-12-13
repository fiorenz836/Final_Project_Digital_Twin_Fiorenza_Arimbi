#!/usr/bin/env node
/**
 * Script konversi data WebGIS ke format efisien:
 * 1. kontur.geojson (37 MB) → kontur.pmtiles (vector tiles, ~5 MB)
 * 2. ortho/hillshade/slope PNG tiles → COG (Cloud Optimized GeoTIFF)
 *
 * PRASYARAT (install sekali):
 * - GDAL:   winget install OSGeo.GDAL      (atau: choco install gdal / brew install gdal)
 * - Tippecanoe: winget install Tippecanoe   (atau: choco install tippecanoe / brew install tippecanoe)
 *
 * JALANKAN:
 *   node convert-data.js
 */

import { execSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const ROOT = path.resolve("public/data");
const CONTOUR_IN = path.join(ROOT, "kontur.geojson");
const CONTOUR_WGS84 = path.join(ROOT, "kontur_wgs84.geojson");
const CONTOUR_PMTILES = path.join(ROOT, "kontur.pmtiles");
const ORTHO_DIR = path.join(ROOT, "ortho");
const HILLSHADE_DIR = path.join(ROOT, "hillshade");
const SLOPE_DIR = path.join(ROOT, "slope");
const OUT_DIR = path.join(ROOT, "optimized");

function run(cmd, desc) {
  console.log(`\n🔧 ${desc}`);
  console.log(`   $ ${cmd}`);
  try {
    execSync(cmd, { stdio: "inherit", cwd: process.cwd() });
    console.log(`   ✅ Selesai`);
  } catch (e) {
    console.error(`   ❌ Gagal: ${e.message}`);
    process.exit(1);
  }
}

function exists(p) {
  return fs.existsSync(p);
}

async function main() {
  console.log("╔══════════════════════════════════════════════════════════════╗");
  console.log("║  KONVERSI DATA WEBSIG → FORMAT EFISIEN (PMTILES + COG)      ║");
  console.log("╚══════════════════════════════════════════════════════════════╝");

  // Cek tools
  for (const tool of ["gdalinfo", "tippecanoe"]) {
    try { execSync(`${tool} --version`, { stdio: "ignore" }); }
    catch { console.error(`❌ ${tool} tidak ditemukan. Install dulu (lihat komentar atas).`); process.exit(1); }
  }

  // 1. Kontur: GeoJSON → WGS84 → PMtiles
  if (exists(CONTOUR_IN)) {
    console.log("\n📍 [1/3] KONTUR: GeoJSON 37 MB → PMtiles ~5 MB");

    // 1a. Reproject ke WGS84 (EPSG:4326) — sesuaikan EPSG sumber jika bukan UTM 50S
    // Cek EPSG sumber dengan: gdalinfo kontur.geojson | findstr "AUTHORITY"
    if (!exists(CONTOUR_WGS84)) {
      run(
        `ogr2ogr -f GeoJSON -t_srs EPSG:4326 "${CONTOUR_WGS84}" "${CONTOUR_IN}"`,
        "Reproject kontur ke WGS84 (EPSG:4326)"
      );
    } else {
      console.log("   ⏭️  kontur_wgs84.geojson sudah ada, skip reproject");
    }

    // 1b. Generate PMtiles (vector tiles)
    if (!exists(CONTOUR_PMTILES)) {
      run(
        `tippecanoe -o "${CONTOUR_PMTILES}" -Z 14 -z 18 --drop-densest-as-needed --force "${CONTOUR_WGS84}"`,
        "Generate PMtiles dari kontur_wgs84.geojson"
      );
    } else {
      console.log("   ⏭️  kontur.pmtiles sudah ada, skip generate");
    }
  }

  // 2. Orthophoto: PNG tiles → COG
  if (exists(ORTHO_DIR)) {
    console.log("\n📍 [2/3] ORTHOPHOTO: 2.540 PNG → COG");
    const orthoCog = path.join(OUT_DIR, "ortho_cog.tif");
    if (!exists(orthoCog)) {
      fs.mkdirSync(OUT_DIR, { recursive: true });
      // gdalbuildvrt → gdal_translate -of COG
      run(
        `gdalbuildvrt "${path.join(OUT_DIR, "ortho.vrt")}" "${ORTHO_DIR}/*/*/*.png" && ` +
        `gdal_translate -of COG -co COMPRESS=JPEG -co QUALITY=85 -co BLOCKSIZE=512 -co OVERVIEWS=IGNORE_EXISTING ` +
        `"${path.join(OUT_DIR, "ortho.vrt")}" "${orthoCog}"`,
        "Mosaik PNG ortho → COG (JPEG compressed)"
      );
    } else {
      console.log("   ⏭️  ortho_cog.tif sudah ada");
    }
  }

  // 3. Hillshade: PNG tiles → COG
  if (exists(HILLSHADE_DIR)) {
    console.log("\n📍 [3/3] HILLSHADE: 660 PNG → COG");
    const hillCog = path.join(OUT_DIR, "hillshade_cog.tif");
    if (!exists(hillCog)) {
      run(
        `gdalbuildvrt "${path.join(OUT_DIR, "hillshade.vrt")}" "${HILLSHADE_DIR}/*/*/*.png" && ` +
        `gdal_translate -of COG -co COMPRESS=DEFLATE -co PREDICTOR=2 -co BLOCKSIZE=512 ` +
        `"${path.join(OUT_DIR, "hillshade.vrt")}" "${hillCog}"`,
        "Mosaik PNG hillshade → COG (DEFLATE compressed)"
      );
    } else {
      console.log("   ⏭️  hillshade_cog.tif sudah ada");
    }
  }

  // Slope: PNG tiles → COG
  if (exists(SLOPE_DIR)) {
    console.log("\n📍 [3b/3] SLOPE: 660 PNG → COG");
    const slopeCog = path.join(OUT_DIR, "slope_cog.tif");
    if (!exists(slopeCog)) {
      run(
        `gdalbuildvrt "${path.join(OUT_DIR, "slope.vrt")}" "${SLOPE_DIR}/*/*/*.png" && ` +
        `gdal_translate -of COG -co COMPRESS=DEFLATE -co PREDICTOR=2 -co BLOCKSIZE=512 ` +
        `"${path.join(OUT_DIR, "slope.vrt")}" "${slopeCog}"`,
        "Mosaik PNG slope → COG (DEFLATE compressed)"
      );
    } else {
      console.log("   ⏭️  slope_cog.tif sudah ada");
    }
  }

  console.log("\n╔══════════════════════════════════════════════════════════════╗");
  console.log("║  SELESAI! Hasil di public/data/optimized/                   ║");
  console.log("║  - kontur.pmtiles (vector tiles, load via MapLibre/Cesium)  ║");
  console.log("║  - ortho_cog.tif, hillshade_cog.tif, slope_cog.tif (COG)    ║");
  console.log("╚══════════════════════════════════════════════════════════════╝");
}

main();