const THREE_URLS = [
  "https://cdn.jsdelivr.net/npm/three@0.170.0/build/three.module.js",
  "https://unpkg.com/three@0.170.0/build/three.module.js"
];

let cachedPromise = null;

export function loadThree() {
  if (!cachedPromise) {
    cachedPromise = (async () => {
      let lastErr = null;
      for (const url of THREE_URLS) {
        try {
          return await import(url);
        } catch (err) {
          lastErr = err;
        }
      }
      cachedPromise = null;
      throw lastErr || new Error("Không tải được thư viện đồ họa 3D.");
    })();
  }
  return cachedPromise;
}

export function supportsWebGL() {
  try {
    const canvas = document.createElement("canvas");
    return Boolean(
      window.WebGLRenderingContext &&
        (canvas.getContext("webgl2") || canvas.getContext("webgl") || canvas.getContext("experimental-webgl"))
    );
  } catch {
    return false;
  }
}
