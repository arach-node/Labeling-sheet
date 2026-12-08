"use strict";

const LabSpectra = (() => {
  const { t } = LabText;
  const palette = [
    { dark: "#78d7ff", light: "#006998" },
    { dark: "#f7de77", light: "#8a6100" },
    { dark: "#ff809f", light: "#ad254b" },
    { dark: "#8ee4ac", light: "#087153" },
    { dark: "#cdb0ff", light: "#6940a8" },
    { dark: "#ffae85", light: "#aa4618" },
    { dark: "#8eddd5", light: "#0f6f72" },
    { dark: "#f0a3de", light: "#8c337d" },
    { dark: "#b9de80", light: "#516d13" },
    { dark: "#a6b8ff", light: "#3d55a9" },
  ];

  function spectrumArea(points) {
    let area = 0;
    for (let index = 1; index < points.length; index++) {
      const [x0, y0] = points[index - 1];
      const [x1, y1] = points[index];
      area += (x1 - x0) * (y0 + y1) / 2;
    }
    return area;
  }

  function intensity(points, wavelength) {
    if (wavelength < points[0][0] || wavelength > points.at(-1)[0]) return null;
    let lower = 0;
    let upper = points.length - 1;
    while (upper - lower > 1) {
      const middle = Math.floor((upper + lower) / 2);
      if (points[middle][0] <= wavelength) lower = middle;
      else upper = middle;
    }
    const [x0, y0] = points[lower];
    const [x1, y1] = points[upper];
    return y0 + (y1 - y0) * (wavelength - x0) / (x1 - x0);
  }

  function sharedRange(a, b) {
    const start = Math.max(a[0][0], b[0][0]);
    const end = Math.min(a.at(-1)[0], b.at(-1)[0]);
    if (start >= end) return [];
    const knots = [start, end];
    for (const [wavelength] of a.concat(b)) {
      if (wavelength > start && wavelength < end) knots.push(wavelength);
    }
    return [...new Set(knots)].sort((x, y) => x - y)
      .map(x => [x, intensity(a, x), intensity(b, x)]);
  }

  function overlap(a, b) {
    const shared = sharedRange(a, b);
    const band = [];
    for (let index = 0; index < shared.length; index++) {
      const [x1, a1, b1] = shared[index];
      if (index > 0) {
        const [x0, a0, b0] = shared[index - 1];
        const firstDifference = a0 - b0;
        const secondDifference = a1 - b1;
        if (firstDifference * secondDifference < 0) {
          const fraction = firstDifference / (firstDifference - secondDifference);
          band.push([x0 + (x1 - x0) * fraction, a0 + (a1 - a0) * fraction]);
        }
      }
      band.push([x1, Math.min(a1, b1)]);
    }
    const intersection = spectrumArea(band);
    const union = spectrumArea(a) + spectrumArea(b) - intersection;
    return { value: union > 0 ? Math.min(1, intersection / union) : 0, band };
  }

  function fret(donor, acceptor) {
    const absorption = acceptor.ab ?? acceptor.ex;
    const shared = sharedRange(donor.em, absorption);
    const band = [];
    for (let index = 0; index < shared.length; index++) {
      const [x1, em1, ab1] = shared[index];
      if (index > 0) {
        const [x0, em0, ab0] = shared[index - 1];
        band.push([(x0 + x1) / 2, (em0 + em1) * (ab0 + ab1) / 4]);
      }
      band.push([x1, em1 * ab1]);
    }
    // Simpson's rule on each interval is exact for the product of two linear interpolants.
    let integral = 0;
    for (let index = 0; index + 2 < band.length; index += 2) {
      const [x0, y0] = band[index];
      const [x1, y1] = band[index + 2];
      integral += (x1 - x0) * (y0 + 4 * band[index + 1][1] + y1) / 6;
    }
    const donorArea = spectrumArea(donor.em);
    return { value: donorArea > 0 ? Math.min(1, integral / donorArea) : 0, band, absorption: Boolean(acceptor.ab) || acceptor.exType === "AB" };
  }

  function similarTo(reference, catalogue) {
    return catalogue.filter(dye => dye.id !== reference.id)
      .map(dye => ({
        dye,
        score: (overlap(reference.ex, dye.ex).value + overlap(reference.em, dye.em).value) / 2,
      }))
      .sort((a, b) => b.score - a.score || a.dye.name.localeCompare(b.dye.name, "fr"))
      .slice(0, 4);
  }

  function peaks(points) {
    return points.reduce((best, point) => point[1] > best[1] ? point : best)[0];
  }

  function normalize(points) {
    const highest = points.reduce((maximum, [, y]) => Math.max(maximum, y), 0);
    if (points.length < 2 || highest <= 0) throw new Error(t("Chaque courbe doit avoir au moins deux points et une intensité positive."));
    return points.map(([x, y]) => [x, y / highest]);
  }

  function csvCells(line, separator) {
    const cells = [];
    let value = "";
    let quoted = false;
    for (let index = 0; index < line.length; index++) {
      const char = line[index];
      if (char === '"') {
        if (quoted && line[index + 1] === '"') {
          value += '"';
          index++;
        } else {
          quoted = !quoted;
        }
      } else if (char === separator && !quoted) {
        cells.push(value.trim());
        value = "";
      } else {
        value += char;
      }
    }
    if (quoted) throw new Error(t("Guillemet non fermé dans le CSV."));
    return [...cells, value.trim()];
  }

  function parseCsv(contents) {
    const lines = contents.replace(/^\ufeff/, "").split(/\r?\n|\r/).filter(line => line.trim());
    const declared = lines[0]?.match(/^sep=([;,\t])\s*$/i);
    if (declared) lines.shift();
    if (!lines.length) throw new Error(t("Le CSV est vide."));
    const separator = declared?.[1] ?? (lines[0].includes(";") ? ";" : lines[0].includes("\t") ? "\t" : ",");
    const header = csvCells(lines[0], separator);
    if (header.length !== 3) throw new Error(t("Le CSV doit contenir trois colonnes."));
    let offset = 0;
    if (!Number.isFinite(LabMath.number(header[0]))) {
      const [wave, ex, em] = header.map(cell => cell.toLowerCase().normalize("NFD").replace(/[^a-z0-9]/g, ""));
      if (!["nm", "longueurdonde", "longueurdondenm", "wavelength", "wavelengthnm", "lambda"].includes(wave)
          || !["ex", "excitation"].includes(ex) || !["em", "emission"].includes(em)) {
        throw new Error(t("Utilisez les colonnes nm, excitation et emission, dans cet ordre."));
      }
      offset = 1;
    }
    if (lines.length - offset > 5000) throw new Error(t("Le CSV peut contenir jusqu’à 5 000 longueurs d’onde."));
    const ex = [];
    const em = [];
    const wavelengths = new Set();
    for (let index = offset; index < lines.length; index++) {
      const cells = csvCells(lines[index], separator);
      const [wavelength, excitation, emission] = cells.map(LabMath.number);
      const isValidIntensity = value => value === null || (Number.isFinite(value) && value >= 0);
      if (cells.length !== 3 || !Number.isFinite(wavelength) || wavelength < 100 || wavelength > 5000
          || !isValidIntensity(excitation) || !isValidIntensity(emission) || (excitation === null && emission === null)) {
        throw new Error(t("Données invalides à la ligne {line}. Vérifiez les longueurs d’onde et les intensités.", { line: index + 1 + Number(Boolean(declared)) }));
      }
      if (wavelengths.has(wavelength)) throw new Error(t("La longueur d’onde {wavelength} nm figure plusieurs fois.", { wavelength: LabMath.format(wavelength) }));
      wavelengths.add(wavelength);
      if (excitation !== null) ex.push([wavelength, excitation]);
      if (emission !== null) em.push([wavelength, emission]);
    }
    ex.sort((a, b) => a[0] - b[0]);
    em.sort((a, b) => a[0] - b[0]);
    return { ex: normalize(ex), em: normalize(em), exType: "EX" };
  }

  function range(curves) {
    if (!curves.length) return [300, 800];
    let minimum = Infinity;
    let maximum = -Infinity;
    for (const curve of curves) {
      for (const [x, y] of curve.points) {
        if (y < 0.015) continue;
        minimum = Math.min(minimum, x);
        maximum = Math.max(maximum, x);
      }
    }
    return [Math.max(100, Math.floor((minimum - 15) / 25) * 25), Math.min(5000, Math.ceil((maximum + 15) / 25) * 25)];
  }

  function niceStep(span, count) {
    const size = span / count;
    const magnitude = 10 ** Math.floor(Math.log10(size));
    return [1, 2, 2.5, 5, 10].find(part => part * magnitude >= size) * magnitude;
  }

  function draw(canvas, { curves, domain, band = [], light = false, width, height, scale = 1 }) {
    canvas.width = Math.round(width * scale);
    canvas.height = Math.round(height * scale);
    const context = canvas.getContext("2d");
    context.scale(scale, scale);
    const colors = light
      ? { bg: "#fff", grid: "#dce5e0", text: "#354b43", band: "#947cc455" }
      : { bg: "#14232b", grid: "#344752", text: "#d3e2dd", band: "#dbbdff45" };
    const [minimum, maximum] = domain;
    const left = light ? 72 : 57;
    const top = 23;
    const right = width - 18;
    const bottom = height - 52;
    const plotWidth = right - left;
    const x = value => left + (value - minimum) / (maximum - minimum) * plotWidth;
    const y = value => bottom - value * (bottom - top);
    const textSize = light ? 19 : 12;

    context.fillStyle = colors.bg;
    context.fillRect(0, 0, width, height);
    context.font = `${textSize}px "Segoe UI", sans-serif`;
    context.strokeStyle = colors.grid;
    context.fillStyle = colors.text;
    context.textBaseline = "middle";
    context.textAlign = "right";
    context.beginPath();
    for (let tick = 0; tick <= 4; tick++) {
      const value = tick / 4;
      const gridY = y(value);
      context.moveTo(left, gridY);
      context.lineTo(right, gridY);
      context.fillText(String(tick * 25), left - 8, gridY);
    }
    context.textAlign = "center";
    const step = niceStep(maximum - minimum, Math.max(3, Math.floor(plotWidth / (light ? 105 : 72))));
    for (let tick = Math.ceil(minimum / step) * step; tick <= maximum + step / 1000; tick += step) {
      const gridX = x(tick);
      context.moveTo(gridX, top);
      context.lineTo(gridX, bottom);
      context.fillText(LabMath.format(tick), gridX, bottom + 19);
    }
    context.stroke();
    context.fillText(t("Longueur d’onde (nm)"), (left + right) / 2, height - 12);
    context.save();
    context.translate(light ? 13 : 14, (top + bottom) / 2);
    context.rotate(-Math.PI / 2);
    context.fillText(t("Intensité relative (%)"), 0, 0);
    context.restore();

    context.save();
    context.beginPath();
    context.rect(left, top - 3, plotWidth, bottom - top + 3);
    context.clip();
    const linePath = points => {
      context.beginPath();
      points.forEach(([wavelength, value], index) => {
        if (index) context.lineTo(x(wavelength), y(value));
        else context.moveTo(x(wavelength), y(value));
      });
    };
    if (band.length > 1) {
      linePath(band);
      context.lineTo(x(band.at(-1)[0]), bottom);
      context.lineTo(x(band[0][0]), bottom);
      context.closePath();
      context.fillStyle = colors.band;
      context.fill();
    }
    for (const curve of curves) {
      const color = light ? curve.color.light : curve.color.dark;
      linePath(curve.points);
      if (curve.kind === "em") {
        context.lineTo(x(curve.points.at(-1)[0]), bottom);
        context.lineTo(x(curve.points[0][0]), bottom);
        context.closePath();
        context.fillStyle = color + (light ? "12" : "22");
        context.fill();
        linePath(curve.points);
      }
      context.strokeStyle = color;
      context.lineJoin = "round";
      context.lineWidth = light ? 2.8 : 2;
      context.setLineDash(curve.kind === "em" ? [] : curve.kind === "ab" ? [8, 3, 2, 3] : [5, 5]);
      context.stroke();
    }
    context.restore();

    const gradient = context.createLinearGradient(x(390), 0, x(720), 0);
    for (const [stop, hex] of [[0, "#6246ca"], [.15, "#3d69db"], [.31, "#30b6dd"], [.45, "#51be7a"], [.56, "#b8c754"], [.64, "#e5ba43"], [.74, "#e77d50"], [1, "#b54a66"]]) {
      gradient.addColorStop(stop, hex);
    }
    const start = Math.max(left, x(390));
    const end = Math.min(right, x(720));
    if (end > start) {
      context.fillStyle = gradient;
      context.fillRect(start, bottom + 2, end - start, 3);
    }
    return { left, right, top, bottom, minimum, maximum };
  }

  return { palette, peaks, intensity, overlap, fret, similarTo, parseCsv, range, draw };
})();
