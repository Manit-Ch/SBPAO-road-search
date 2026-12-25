/**
 * Cloudflare Worker: ตัวคลายลิงก์ย่อสำหรับ QR Code พิกัด (เช่น q.me-qr.com, maps.app.goo.gl)
 * ใช้งานฟรีบน Cloudflare Workers (Free Plan: 100,000 requests/วัน)
 *
 * วิธีเรียกใช้งาน:
 *   GET https://<your-worker>.workers.dev/?url=https%3A%2F%2Fq.me-qr.com%2Fd6q7gjlh
 *
 * ผลลัพธ์ JSON:
 *   { "ok": true, "finalUrl": "...", "lat": 14.620878, "lon": 100.757498 }
 */

const ALLOWED_ORIGINS = [
  "https://manit-ch.github.io",
  "http://localhost",
  "http://127.0.0.1",
];

const ALLOWED_HOSTS = new Set([
  "q.me-qr.com",
  "me-qr.com",
  "maps.app.goo.gl",
  "goo.gl",
  "maps.google.com",
  "www.google.com",
  "google.com",
  "bit.ly",
  "tinyurl.com",
  "t.ly",
  "s.id",
  "shorturl.at",
  "rb.gy",
  "is.gd",
  "qr.ae",
]);

const MAX_HOPS = 6;

function isAllowedHost(hostname) {
  const h = hostname.toLowerCase();
  if (ALLOWED_HOSTS.has(h)) return true;
  if (h.endsWith(".me-qr.com")) return true;
  if (h.endsWith(".goo.gl")) return true;
  if (h.endsWith(".google.com") || h.endsWith(".google.co.th")) return true;
  return false;
}

function getCorsHeaders(request) {
  const origin = request.headers.get("Origin") || "";
  const allowed = ALLOWED_ORIGINS.some((prefix) => origin.startsWith(prefix))
    ? origin
    : "https://manit-ch.github.io";
  return {
    "Access-Control-Allow-Origin": allowed,
    "Access-Control-Allow-Methods": "GET, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type",
    "Vary": "Origin",
  };
}

function jsonResponse(payload, status, corsHeaders) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "public, max-age=3600",
      ...corsHeaders,
    },
  });
}

function extractCoordsFromUrl(urlStr) {
  const m =
    urlStr.match(/!3d(-?\d{1,2}\.\d+)!4d(-?\d{2,3}\.\d+)/) ||
    urlStr.match(/[?&](?:q|ll|query)=(-?\d{1,2}\.\d+)\s*,\s*(-?\d{2,3}\.\d+)/i) ||
    urlStr.match(/@(-?\d{1,2}\.\d+)\s*,\s*(-?\d{2,3}\.\d+)/);
  if (!m) return null;
  const lat = Number(m[1]);
  const lon = Number(m[2]);
  if (lat >= 5 && lat <= 21 && lon >= 97 && lon <= 106) {
    return { lat, lon };
  }
  return null;
}

export default {
  async fetch(request) {
    const cors = getCorsHeaders(request);

    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: cors });
    }
    if (request.method !== "GET") {
      return jsonResponse({ ok: false, error: "Method not allowed" }, 405, cors);
    }

    const reqUrl = new URL(request.url);
    const targetParam = (reqUrl.searchParams.get("url") || "").trim();
    if (!targetParam) {
      return jsonResponse({ ok: false, error: "Missing url parameter" }, 400, cors);
    }

    let currentUrl;
    try {
      const parsed = new URL(targetParam);
      if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
        return jsonResponse({ ok: false, error: "Invalid protocol" }, 400, cors);
      }
      if (!isAllowedHost(parsed.hostname)) {
        return jsonResponse({ ok: false, error: "Domain not allowed" }, 403, cors);
      }
      currentUrl = parsed.href;
    } catch {
      return jsonResponse({ ok: false, error: "Invalid URL" }, 400, cors);
    }

    try {
      for (let hop = 0; hop < MAX_HOPS; hop++) {
        const directCoords = extractCoordsFromUrl(currentUrl);
        if (directCoords) {
          return jsonResponse(
            {
              ok: true,
              inputUrl: targetParam,
              finalUrl: currentUrl,
              lat: directCoords.lat,
              lon: directCoords.lon,
            },
            200,
            cors
          );
        }

        const resp = await fetch(currentUrl, {
          method: "GET",
          redirect: "manual",
          headers: {
            "User-Agent": "Mozilla/5.0 (compatible; SBPAO-Road-Search/1.0)",
          },
        });

        const location = resp.headers.get("Location");
        if (location && resp.status >= 300 && resp.status < 400) {
          const nextUrl = new URL(location, currentUrl);
          if (nextUrl.protocol !== "https:" && nextUrl.protocol !== "http:") {
            break;
          }
          if (!isAllowedHost(nextUrl.hostname)) {
            return jsonResponse(
              { ok: true, inputUrl: targetParam, finalUrl: nextUrl.href, lat: null, lon: null },
              200,
              cors
            );
          }
          currentUrl = nextUrl.href;
          continue;
        }
        break;
      }

      const coords = extractCoordsFromUrl(currentUrl);
      return jsonResponse(
        {
          ok: true,
          inputUrl: targetParam,
          finalUrl: currentUrl,
          lat: coords ? coords.lat : null,
          lon: coords ? coords.lon : null,
        },
        200,
        cors
      );
    } catch {
      return jsonResponse({ ok: false, error: "Failed to resolve URL" }, 502, cors);
    }
  },
};
