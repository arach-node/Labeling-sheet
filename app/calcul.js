"use strict";

const LabMath = (() => {
  const volumeUnits = { "µL": 1e-6, "mL": 1e-3, "L": 1 };
  // Factors convert a value to mol/L, g/L, mol, g or L.
  const stockUnits = {
    "M": ["molar", 1],
    "mM": ["molar", 1e-3],
    "µM": ["molar", 1e-6],
    "nM": ["molar", 1e-9],
    "mg/mL": ["mass", 1],
    "µg/mL": ["mass", 1e-3],
    "g/L": ["mass", 1],
  };
  const targetUnits = {
    ...stockUnits,
    "µmol": ["molar", 1e-6, true],
    "nmol": ["molar", 1e-9, true],
    "mg": ["mass", 1e-3, true],
    "µg": ["mass", 1e-6, true],
    "µL": ["volume", 1e-6],
    "mL": ["volume", 1e-3],
  };
  function number(value) {
    const text = String(value ?? "").trim().replace(",", ".");
    if (!text) return null;
    if (!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(text)) return NaN;
    const parsed = Number(text);
    return Number.isFinite(parsed) ? parsed : NaN;
  }

  function format(value) {
    if (!Number.isFinite(value)) return "—";
    const magnitude = Math.abs(value);
    return LabText.format(magnitude && (magnitude < 0.001 || magnitude >= 1e9) ? "scientific" : "number", value);
  }

  function packedVolume(liters) {
    return format(liters * 1e6);
  }

  function evaluateRow(row, finalVolume) {
    const name = row.name.trim();
    const mm = number(row.mm);
    const stock = number(row.stock);
    const target = number(row.target);
    const [stockBasis, stockFactor] = stockUnits[row.stockUnit] ?? [];
    const [targetBasis, targetFactor, targetIsAmount] = targetUnits[row.targetUnit] ?? [];
    if (!name && mm === null && stock === null && target === null) return { state: "empty" };
    const error = (field, message) => ({ state: "invalid", field, message });
    const incomplete = (message) => ({ state: "incomplete", message });
    if (!name) return incomplete("Nommez le réactif.");
    if (mm !== null && (!Number.isFinite(mm) || mm <= 0)) return error("mm", "Masse molaire strictement positive.");
    if (stock !== null && (!Number.isFinite(stock) || stock <= 0)) return error("stock", "Concentration stock strictement positive.");
    if (target !== null && (!Number.isFinite(target) || target < 0)) return error("target", "Cible positive ou nulle.");
    if (target === null) return incomplete("Renseignez la cible.");
    if (!targetBasis || !stockBasis) return error("target", "Choisissez une unité.");
    if (target === 0) return { state: "ok", volume: 0, moles: 0, grams: 0 };
    const stockConcentration = stock === null ? null : stock * stockFactor;
    let volume;
    let amount;
    let basis;

    if (targetBasis === "volume") {
      volume = target * targetFactor;
      amount = stockConcentration === null ? null : stockConcentration * volume;
      basis = stockBasis;
    } else {
      if (stock === null) return incomplete("Renseignez le stock.");
      if (stockBasis !== targetBasis && mm === null) return incomplete("Renseignez la masse molaire pour convertir les unités.");
      if (!targetIsAmount && !Number.isFinite(finalVolume)) return incomplete("Renseignez le volume final.");
      amount = target * targetFactor * (targetIsAmount ? 1 : finalVolume);
      basis = targetBasis;
      let amountOnStockBasis = amount;
      if (stockBasis !== targetBasis) amountOnStockBasis = targetBasis === "molar" ? amount * mm : amount / mm;
      volume = amountOnStockBasis / stockConcentration;
    }

    const moles = basis === "molar" || amount === null ? amount : mm === null ? null : amount / mm;
    const grams = basis === "mass" || amount === null ? amount : mm === null ? null : amount * mm;
    const displayValues = [volume * 1e6, moles === null ? null : moles * 1e9, grams === null ? null : grams * 1e6];
    if (displayValues.some(value => value !== null && !Number.isFinite(value)) || volume <= 0) {
      return error("target", "Valeur hors de la plage de calcul.");
    }
    return { state: "ok", volume, moles, grams };
  }

  function mixture(input) {
    const requested = number(input.volume);
    const liters = requested * volumeUnits[input.volumeUnit];
    const validVolume = requested !== null && requested > 0 && liters > 0 && Number.isFinite(liters * 1e6);
    const rows = input.reagents.map(row => evaluateRow(row, validVolume ? liters : NaN));
    const active = rows.filter(row => row.state !== "empty");
    const valid = active.filter(row => row.state === "ok");
    const used = valid.reduce((total, row) => total + row.volume, 0);
    const incomplete = active.length - valid.length;
    const overflow = !Number.isFinite(used * 1e6);
    const delta = validVolume ? liters - used : null;
    // Discard subtraction noise only at the scale of floating-point precision.
    const balance = delta !== null && Math.abs(delta) <= liters * Number.EPSILON * 16 ? 0 : delta;
    const overfill = validVolume && !overflow && balance < 0;
    const diluent = validVolume && !overflow && !overfill && !incomplete && active.length ? balance : null;
    return { requested, validVolume, liters, rows, used, incomplete, active: active.length, overflow, balance, overfill, diluent };
  }

  function amounts(result) {
    if (result.state !== "ok") return [];
    const values = [];
    if (result.moles !== null) values.push(`${format(result.moles * 1e9)} nmol`);
    if (result.grams !== null) values.push(`${format(result.grams * 1e6)} µg`);
    return values;
  }

  return { volumeUnits, stockUnits, targetUnits, number, format, packedVolume, mixture, amounts };
})();
