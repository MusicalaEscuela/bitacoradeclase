function videoUrl(value) {
  try {
    const url = new URL(String(value || "").trim());
    return url.protocol === "https:" && !url.username && !url.password ? url.href : "";
  } catch {
    return "";
  }
}

export function parseProcessSamples(text) {
  const samples = [];
  for (const line of String(text || "").split(/\r?\n/).map(line => line.trim()).filter(Boolean)) {
    const separator = line.indexOf("|");
    const title = separator < 0 ? "" : line.slice(0, separator).trim();
    const url = videoUrl(separator < 0 ? line : line.slice(separator + 1));
    if (!url || title.length > 120) return null;
    if (!samples.some(sample => sample.url === url)) samples.push({ title, url });
    if (samples.length > 10) return null;
  }
  return samples;
}

export function formatProcessSamples(samples) {
  return (Array.isArray(samples) ? samples : [])
    .filter(sample => videoUrl(sample?.url))
    .map(sample => sample.title ? `${sample.title} | ${sample.url}` : sample.url)
    .join("\n");
}

function videoPreview(url) {
  const link = new URL(url);
  const host = link.hostname.toLowerCase();
  if (["youtube.com", "www.youtube.com", "m.youtube.com", "youtu.be"].includes(host)) {
    const [, section, segment] = link.pathname.split("/");
    const id = host === "youtu.be" ? section
      : ["shorts", "live", "embed"].includes(section) ? segment
      : link.pathname === "/watch" ? link.searchParams.get("v") : "";
    if (/^[a-zA-Z0-9_-]{11}$/.test(id || "")) {
      return { source: "YouTube", thumbnail: "https://i.ytimg.com/vi/" + id + "/hqdefault.jpg" };
    }
  }
  if (host === "drive.google.com") return { source: "Google Drive" };
  if (host === "vimeo.com" || host === "www.vimeo.com" || host === "player.vimeo.com") return { source: "Vimeo" };
  return { source: "Video" };
}

export function renderProcessSamples(samples, escapeHtml, { heading = true } = {}) {
  const cards = (Array.isArray(samples) ? samples : []).flatMap((sample, index) => {
    const url = videoUrl(sample?.url);
    if (!url) return [];
    const { source, thumbnail } = videoPreview(url);
    const title = String(sample.title || "").trim() || "Video " + (index + 1);
    const image = thumbnail
      ? '<img src="' + escapeHtml(thumbnail) + '" alt="" loading="lazy" referrerpolicy="no-referrer">'
      : "";
    return ['<li><a class="process-samples__card" href="' + escapeHtml(url)
      + '" target="_blank" rel="noopener noreferrer">'
      + '<span class="process-samples__cover" aria-hidden="true">' + image
      + '<span class="process-samples__play">▶</span></span>'
      + '<span class="process-samples__caption"><strong>' + escapeHtml(title)
      + '</strong><span>' + source + ' · Ver video ↗</span></span></a></li>'];
  });
  return cards.length
    ? '<section class="process-samples">' + (heading ? '<h3>Muestras de proceso</h3>' : '') + '<ul class="process-samples__grid">'
      + cards.join("") + "</ul></section>"
    : "";
}

export function collectProcessSamples(records, direct = []) {
  const videos = new Map();
  for (const item of [...direct, ...records.flatMap(record =>
    Array.isArray(record.metadata?.processSamples) ? record.metadata.processSamples : []
  )]) {
    const url = videoUrl(item?.url);
    if (url && !videos.has(url)) videos.set(url, { title: item.title, url });
  }
  return [...videos.values()];
}
