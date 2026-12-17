const CLOUDINARY_CLOUD_NAME = "raymondcamden";
const CLOUDINARY_FETCH_BASE = `https://res.cloudinary.com/${CLOUDINARY_CLOUD_NAME}/image/fetch`;

const THUMB_PRESETS = {
  spotlight: {
    width: 640,
    height: 400,
    variants: [
      { width: 400, height: 250 },
      { width: 640, height: 400 },
      { width: 800, height: 500 },
    ],
  },
  card: {
    width: 400,
    height: 250,
    variants: [
      { width: 400, height: 250 },
      { width: 640, height: 400 },
    ],
  },
  strip: {
    width: 320,
    height: 180,
    variants: [
      { width: 240, height: 135 },
      { width: 480, height: 270 },
    ],
  },
  adminList: {
    width: 120,
    height: 80,
  },
  adminPreview: {
    width: 192,
    height: 120,
  },
};

function isLocalHostname(hostname) {
  return (
    hostname === "localhost" ||
    hostname === "127.0.0.1" ||
    hostname === "[::1]" ||
    hostname === "::1" ||
    hostname.endsWith(".local")
  );
}

function resolveRemoteImageUrl(url) {
  if (!url || typeof url !== "string") return "";
  if (url.startsWith("blob:") || url.startsWith("data:")) return "";

  try {
    const resolved = new URL(url, window.location.origin);
    if (resolved.protocol !== "http:" && resolved.protocol !== "https:") {
      return "";
    }
    if (isLocalHostname(resolved.hostname)) {
      return "";
    }
    const href = resolved.href;
    return /[?#]/.test(href) ? encodeURIComponent(href) : href;
  } catch {
    return "";
  }
}

function buildCloudinaryFetchUrl(remoteUrl, { width, height, crop = "fill", gravity = "north" }) {
  const transforms = [];
  if (width) transforms.push(`w_${Math.round(width)}`);
  if (height) transforms.push(`h_${Math.round(height)}`);
  if (crop) transforms.push(`c_${crop}`);
  if (gravity && (crop === "fill" || crop === "crop" || crop === "thumb" || crop === "lfill")) {
    transforms.push(`g_${gravity}`);
  }
  transforms.push("f_auto", "q_auto");
  return `${CLOUDINARY_FETCH_BASE}/${transforms.join(",")}/${remoteUrl}`;
}

function cloudinaryThumbUrl(url, presetOrOptions) {
  if (!url) return "";
  if (isLocalHostname(window.location.hostname)) return url;

  const remoteUrl = resolveRemoteImageUrl(url);
  if (!remoteUrl) return url;

  const opts =
    typeof presetOrOptions === "string"
      ? THUMB_PRESETS[presetOrOptions] || THUMB_PRESETS.card
      : presetOrOptions || THUMB_PRESETS.card;

  return buildCloudinaryFetchUrl(remoteUrl, opts);
}

function cloudinaryThumbSrcSet(url, presetName) {
  if (!url) return null;
  if (isLocalHostname(window.location.hostname)) return null;

  const preset = THUMB_PRESETS[presetName];
  if (!preset || !Array.isArray(preset.variants) || preset.variants.length === 0) {
    return null;
  }

  const remoteUrl = resolveRemoteImageUrl(url);
  if (!remoteUrl) return null;

  return preset.variants
    .map(({ width, height }) => {
      const src = buildCloudinaryFetchUrl(remoteUrl, {
        ...preset,
        width,
        height,
      });
      return `${src} ${Math.round(width)}w`;
    })
    .join(", ");
}

window.PortfolioThumbs = {
  url: cloudinaryThumbUrl,
  srcSet: cloudinaryThumbSrcSet,
};
