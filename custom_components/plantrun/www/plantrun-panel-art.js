// Use local assets even when the panel is served below an HA subpath.
export const art = name => new URL(`./worlds/${name}`, import.meta.url).href;

for (const [family,file,weight] of [
  ["PRPixel","pixel","700"], ["PRIsland","island","200 1000"],
]) {
  const face = new FontFace(family, `url("${art(file+".woff2")}")`, {weight, display:"swap"});
  document.fonts.add(face);
}

export function buddy(index, growth = "leaves") {
  return `<span class="buddy" data-growth="${growth}" aria-hidden="true" style="--sprite:${(index % 4) * 100 / 3}%"></span>`;
}


// Pixel paths use a 16 × 16 grid and orthogonal, whole-pixel edges.
const tiles = {
  medal:"M1 1h5v2h1v2h2V3h1V1h5v2h-2v2h-2v2h1v1h1v5h-2v2H5v-2H3V8h1V7h1V5H3V3H1zM7 8v1H5v2h2v2h2v-2h2V9H9V8z",
  bell:"M7 1h2v2h2v1h1v2h1v5h2v2H1v-2h2V6h1V4h1V3h2zM6 14h4v2H6z",
  sun: "M7 0h2v3H7zM7 13h2v3H7zM0 7h3v2H0zM13 7h3v2h-3zM2 2h2v2H2zM12 2h2v2h-2zM2 12h2v2H2zM12 12h2v2h-2zM6 4h4v1h1v1h1v4h-1v1h-1v1H6v-1H5v-1H4V6h1V5h1z",
  moon: "M6 1h4v2H8v5h2v2h5v2h-2v2h-2v1H5v-1H3v-2H1V6h1V4h2V2h2zM12 2h1v1h2v1h-2v2h-1V4h-2V3h2z",
  plus: "M7 2h2v5h5v2H9v5H7V9H2V7h5z",
  close: "M2 2h2v2h2v2h4V4h2V2h2v3h-2v2h-2v2h2v2h2v3h-2v-2h-2v-2H6v2H4v2H2v-3h2V9h2V7H4V5H2z",
  home: "M7 1h2v2h2v2h2v2h2v2h-2v6H3V9H1V7h2V5h2V3h2zM7 5v2H5v6h2V9h2v4h2V7H9V5z",
  book: "M2 1h12v14H2zM4 3v10h1V3zM7 4v2h5V4zM7 8v1h4V8z",
  archive: "M1 2h14v4H1zM2 7h12v7H2zM6 8v2h4V8z",
  looks: "M1 1h6v6H1zM9 1h6v6H9zM1 9h6v6H1zM9 9h6v6H9z",
  pen: "M2 10h2V8h2V6h2V4h2v2h2v2h-2v2H8v2H6v2H2zM11 2h2v1h2v3h-2V5h-2zM4 11v1h1v-1z",
  drop: "M7 1h2v3h2v2h1v2h2v5h-2v2H4v-2H2V8h2V6h1V4h2zM5 9v3h2v1h1v-2H7V9z",
  check: "M1 7h3v2h2v2h1V9h2V7h2V5h2V3h2v4h-2v2h-2v2H9v2H7v1H5v-2H3v-2H1z",
  arrow: "M8 2h2v2h2v2h2v1h1v2h-1v1h-2v2h-2v2H8v-3h2V9H1V7h9V5H8z",
  clock: "M5 1h6v1h2v1h1v2h1v6h-1v2h-1v1h-2v1H5v-1H3v-1H2v-2H1V5h1V3h1V2h2zM5 3v1H4v1H3v6h1v1h1v1h6v-1h1v-1h1V5h-1V4h-1V3zM7 4h2v4h2v2H7z",
  sprig: "M7 15v-4H4V9H2V7H1V4h4v1h2v2h1V4h2V2h2V1h3v4h-1v2h-2v2H9v6z",
  temp: "M6 1h4v1h1v7h1v2h1v3h-2v1H5v-1H3v-3h1V9h1V2h1zM7 3v4h2V3zM5 11v2h1v-2z",
  power: "M8 1h5v2h-2v2H9v2h5v2h-2v2h-2v2H8v2H5v-3h1V9H2V7h2V5h2V3h2z",
  inspect: "M4 1h5v1h2v2h1v5h-1v1h1v1h2v2h1v2h-3v-2h-2v-2H9v1H4v-1H2V9H1V4h1V2h2zM4 3v1H3v5h1v1h5V9h1V4H9V3z",
  camera: "M5 2h6v2h4v10H1V4h4zM6 6v1H5v4h1v1h4v-1h1V7h-1V6zM7 8h2v2H7z",
  trash: "M6 1h4v2h4v2H2V3h4zM3 6h10v9H3zM5 7v6h1V7zM10 7v6h1V7z",
  sound: "M1 6h3V4h2V2h2v12H6v-2H4v-2H1zM10 5h2v6h-2zM13 3h2v10h-2z",
  mute: "M1 6h3V4h2V2h2v12H6v-2H4v-2H1zM10 7h5v2h-5z",
  alert: "M7 1h2v2h2v3h1v2h1v2h2v4H1v-4h2V8h1V6h1V3h2zM7 5v5h2V5zM7 11v2h2v-2z",
};
const curves = {
  medal:"M5 2h5l4 7m5-7h-5l-4 7M5 2l4 8M19 2l-4 8M18 15a6 6 0 1 1-12 0 6 6 0 0 1 12 0ZM12 13v4m-2-2h4",
  bell:"M5 16v-6a7 7 0 0 1 14 0v6l2 2H3zM10 21h4",
  drop: "M12 3C10 7 5.5 11 5.5 15a6.5 6.5 0 0 0 13 0C18.5 11 14 7 12 3ZM9 15q0 2 2 2.5",
  check: "m5 12 4 4L19 6M21 12a9 9 0 1 1-7-8.8",
  pen: "m4 16 12-12q1-1 2 0l2 2q1 1 0 2L8 20l-5 1ZM14 6l4 4",
  looks: "M3 4h7v7H3zM14 4h7v4h-7zM3 15h7v5H3zM14 12h7v8h-7z",
  arrow: "M5 12h14m-6-6 6 6-6 6",
  clock: "M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0ZM12 7v5l3 2",
  sprig: "M12 21v-6Q12 4 22 3q0 10-10 10M12 17Q2 17 2 7q10 1 10 10",
  mute: "M3 9h4l5-4v14l-5-4H3zM16 10l5 5m0-5-5 5",
  sound: "M3 9h4l5-4v14l-5-4H3zM16 8q4 4 0 8m3-11q6 7 0 14",

  sun:"M17 12a5 5 0 1 1-10 0 5 5 0 1 1 10 0M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1 1m12 12 1 1M5 19l1-1M18 6l1-1",
  moon:"M19 16A10 10 0 0 1 9 4a9 9 0 1 0 10 12Z",
  plus:"M12 4v16M4 12h16",close:"M5 5l14 14m0-14L5 19",
  home:"M2 11 12 3l10 8M5 9v12h14V9M12 21v-6m0 2-3-3m3 1 3-3",
  book:"M5 3h15v18H5zM8 3v18m4-13h5m-5 4h3",
  archive:"M3 4h18v5H3zM5 9v11h14V9m-9 4h4",
  temp:"M10 14V5a2 2 0 0 1 4 0v9a4 4 0 1 1-4 0ZM12 17v1",
  power:"M14 2 4 14h7l-1 8 10-12h-7z",
  camera:"M3 6h5l2-3h4l2 3h5v14H3zM16 13a4 4 0 1 1-8 0 4 4 0 0 1 8 0",
  inspect:"M17 10a7 7 0 1 1-14 0 7 7 0 0 1 14 0Zm-2 5 6 6",
  trash:"M4 6h16M9 6V3h6v3m-9 0 1 15h10l1-15M10 10v7m4-7v7",
  alert:"M12 3 2 21h20ZM12 10v4m0 3v.2",
};

const aliases = {
  greenhouse:"home", "notebook-outline":"book", "archive-outline":"archive",
  "white-balance-sunny":"sun", "weather-night":"moon", thermometer:"temp",
  "water-outline":"drop", "water-percent":"drop","lightning-bolt-outline":"power",
  "flash-outline":"power", "notebook-plus-outline":"pen","pencil-outline":"pen",
  "arrow-right":"arrow","arrow-left":"back", "camera-plus-outline":"camera",
  "image-outline":"camera","sprout-outline":"sprig", sprout:"sprig",
  "trash-can-outline":"trash","cloud-alert-outline":"alert",loading:"clock",
};

export function icon(raw) {
  const id = raw.replace("mdi:","");
  const name = aliases[id] || id;
  const key = name === "back" ? "arrow" : name;
  return `<span class="glyph glyph-${name}" aria-hidden="true">
    <svg class="tile" viewBox="0 0 16 16" shape-rendering="crispEdges"><path fill="currentColor" fill-rule="evenodd" d="${tiles[key]}"/></svg>
    <svg class="curve" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.15" stroke-linecap="round" stroke-linejoin="round"><path d="${curves[key]}"/></svg>
  </span>`;
}
