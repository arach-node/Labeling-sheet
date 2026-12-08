"use strict";

(() => {
  const $ = id => document.getElementById(id);
  const { t } = LabText;
  const storageKey = "atelier-marquage-v1";
  const stages = [...document.querySelectorAll(".stage")];
  const stepButtons = [...document.querySelectorAll("[data-step]")];
  const nextLabels = ["Choisir la réaction →", "Voir les fluorophores →", "Préparer le mélange →", "↓ Exporter Word"];
  const fields = [...document.querySelectorAll("[data-field]")];
  const plot = $("chart");
  const chartWrap = $("chart-wrap");
  const tooltip = $("chart-tooltip");
  const fretRef = { label: "IUPAC, transfert d’énergie de Förster", url: "https://www.old.goldbook.iupac.org/html/F/FT07381.html" };
  const copperNames = new Map(LabCatalog.copperReagents.flatMap(preset => [
    preset.name, preset.formerName, t(preset.name, {}, "en"), ...(preset.aliases ?? []),
  ].filter(Boolean).map(name => [searchText(name), preset])));
  const copperFields = [["mm"], ["stock", "stockUnit"], ["target", "targetUnit"]];
  let saveTimer;
  let noticeTimer;
  let customKind;
  let customId;
  let alternativeId;
  let plottedCurves = [];
  let plotBounds;

  function uid() {
    return crypto.randomUUID?.() ?? Array.from(crypto.getRandomValues(new Uint32Array(4)), n => n.toString(36)).join("-");
  }

  function text(value) {
    return String(value ?? "").replace(/[&<>"']/g, character => ({
      "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
    })[character]);
  }

  function url(value) {
    try {
      const parsed = new URL(value);
      return ["https:", "http:"].includes(parsed.protocol) ? parsed.href : "";
    } catch {
      return "";
    }
  }

  function link(label, href) {
    const target = url(href);
    return target ? `<a href="${text(target)}" target="_blank" rel="noopener noreferrer">${text(label)}</a>` : text(label);
  }

  function newRow(data = {}) {
    const { id = uid(), name = "", mm = "", stock = "", target = "", stockUnit, targetUnit, dyeId = "" } = data;
    return {
      id, name, mm, stock, target, dyeId,
      stockUnit: Object.hasOwn(LabMath.stockUnits, stockUnit) ? stockUnit : "mM",
      targetUnit: Object.hasOwn(LabMath.targetUnits, targetUnit) ? targetUnit : "µM",
    };
  }

  function blankState() {
    return {
      step: 0,
      language: "fr", guideSeen: false,
      methodId: "moe", reactionId: "cuaac", handle: 0,
      protocolName: "", sample: "", labelingReagent: "", labelingSteps: "", reactionSteps: "",
      acquisition: "", preparationSteps: "", volume: "", volumeUnit: "µL", diluent: "",
      customMethods: [], customReactions: [], customDyes: [],
      dyes: [], reagents: [], domain: null, compare: { mode: "separation", first: "", second: "" },
    };
  }

  function readState() {
    const defaults = blankState();
    try {
      const saved = JSON.parse(localStorage.getItem(storageKey));
      if (!saved) return defaults;
      const draft = { ...defaults };
      for (const [key, value] of Object.entries(defaults)) {
        if (typeof value === "string" && typeof saved[key] === "string") draft[key] = saved[key];
        if (Array.isArray(value) && Array.isArray(saved[key])) draft[key] = saved[key];
      }
      draft.step = Number.isInteger(saved.step) && saved.step >= 0 && saved.step < stages.length ? saved.step : 0;
      draft.language = LabText.supported(draft.language) ? draft.language : defaults.language;
      // Drafts from before the guide are returning users.
      draft.guideSeen = saved.guideSeen !== false;
      draft.handle = saved.handle === 1 ? 1 : 0;
      draft.volumeUnit = Object.hasOwn(LabMath.volumeUnits, draft.volumeUnit) ? draft.volumeUnit : "µL";
      draft.customMethods = draft.customMethods.filter(item => item && typeof item.name === "string" && Array.isArray(item.refs));
      draft.customReactions = draft.customReactions.filter(item => item && typeof item.name === "string" && Array.isArray(item.partners) && Array.isArray(item.refs));
      draft.customDyes = draft.customDyes.filter(item => item && typeof item.name === "string" && item.ex?.length >= 2 && item.em?.length >= 2);
      draft.dyes = draft.dyes.filter(item => item && typeof item.id === "string");
      draft.reagents = draft.reagents.filter(row => row && typeof row.name === "string").map(newRow);
      draft.domain = Array.isArray(saved.domain) && validDomain(...saved.domain) ? saved.domain.slice(0, 2) : null;
      draft.compare = { ...defaults.compare, ...saved.compare };
      draft.compare.mode = draft.compare.mode === "fret" ? "fret" : "separation";
      return draft;
    } catch {
      return defaults;
    }
  }

  const state = readState();
  const methods = () => [...LabCatalog.methods.map(translateEntry), ...state.customMethods];
  const reactions = () => [...LabCatalog.reactions.map(translateEntry), ...state.customReactions];
  const catalogue = () => [...ReferenceDyes, ...state.customDyes];
  const currentMethod = () => methods().find(method => method.id === state.methodId) ?? translateEntry(LabCatalog.methods[0]);
  const currentReaction = () => reactions().find(reaction => reaction.id === state.reactionId) ?? translateEntry(LabCatalog.reactions[0]);
  const findDye = id => catalogue().find(entry => entry.id === id);

  function translateEntry(entry) {
    const translated = { ...entry };
    for (const key of ["name", "short", "title", "description", "reagentLabel", "arrow"]) {
      if (entry[key]) translated[key] = t(entry[key]);
    }
    const part = item => ({ ...item, name: t(item.name), formula: item.formula ? t(item.formula) : "" });
    if (entry.steps) translated.steps = entry.steps.map(label => t(label));
    if (entry.partners) translated.partners = entry.partners.map(part);
    if (entry.product) translated.product = part(entry.product);
    return translated;
  }

  function save() {
    clearTimeout(saveTimer);
    try {
      localStorage.setItem(storageKey, JSON.stringify(state));
      $("save-state").textContent = t("Enregistré sur cet appareil");
    } catch {
      $("save-state").textContent = t("Sauvegarde locale indisponible");
    }
  }

  function changed() {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(save, 150);
  }

  function notify(message, error = false) {
    clearTimeout(noticeTimer);
    const notice = $("app-message");
    notice.classList.toggle("notice-error", error);
    notice.textContent = message;
    notice.hidden = false;
    noticeTimer = setTimeout(() => { notice.hidden = true; }, 4800);
  }

  function showStage(step, moveFocus = true) {
    state.step = step;
    stages.forEach((stage, index) => { stage.hidden = index !== step; });
    stepButtons.forEach((button, index) => {
      if (index === step) button.setAttribute("aria-current", "step");
      else button.removeAttribute("aria-current");
    });
    $("back").hidden = step === 0;
    $("next").textContent = t(nextLabels[step]);
    if (step === 2) refreshSpectra();
    if (step === 3) renderReagents();
    if (moveFocus) {
      window.scrollTo(0, 0);
      stages[step].querySelector("h2").focus({ preventScroll: true });
    }
    changed();
  }

  function selectOptions(values, selected) {
    return values.map(([value, name]) =>
      `<option value="${text(value)}"${value === selected ? " selected" : ""}>${text(name)}</option>`).join("");
  }

  function choices(kind, entries, selected) {
    $(`${kind}-options`).innerHTML = entries.map(entry => `
      <label class="choice">
        <input type="radio" name="${kind}" value="${text(entry.id)}"${entry.id === selected ? " checked" : ""}>
        <span><strong>${text(entry.name)}</strong>${entry.short ? `<small>${text(entry.short)}</small>` : ""}</span>
      </label>`).join("");
  }

  function references(refs) {
    return refs.length ? `<p class="context-source">${refs.map(ref => link(t(ref.label), ref.url)).join(" ")}</p>` : "";
  }

  function editButton(kind, entry) {
    return entry.custom ? `<div class="inline-actions"><button type="button" class="button secondary small" data-edit="${kind}">${t("Modifier")}</button></div>` : "";
  }

  function renderMethod() {
    const method = currentMethod();
    const pipeline = method.steps?.length ? `<div class="pipeline">${method.steps.map(step => `<span>${text(step)}</span>`).join('<span class="connector" aria-hidden="true">→</span>')}</div>` : "";
    $("method-detail").innerHTML = `<h3>${t("Principe")}</h3><p>${text(method.description)}</p>${pipeline}${references(method.refs)}${editButton("method", method)}`;
    $("reagent-label").textContent = method.reagentLabel || t("Réactif d’introduction");
  }

  function renderReaction() {
    const reaction = currentReaction();
    const partners = reaction.partners;
    const part = (item, extra = "") => `<div class="scheme-part ${extra}"><strong>${text(item.name)}</strong>${item.formula ? `<small>${text(item.formula)}</small>` : ""}</div>`;
    const scheme = partners.length === 2 ? `
      <div class="reaction-scheme" aria-label="${t("Schéma de la réaction")}">
        ${part(partners[0])}<span class="connector">+</span>${part(partners[1])}
        <span class="scheme-arrow">${reaction.arrow ? `<small>${text(reaction.arrow)}</small>` : ""}→</span>${part(reaction.product, "product")}
      </div>
      <div class="handle-pair">
        <label>${t("Fonction sur la cible")}
          <select id="target-handle">${selectOptions(partners.map((part, index) => [String(index), part.name]), String(state.handle))}</select>
        </label>
        <div class="handle-result"><span>${t("Fonction attendue sur la sonde")}</span><strong id="probe-handle">${text(partners[1 - state.handle].name)}</strong></div>
      </div>` : "";
    $("reaction-detail").innerHTML = `<h3>${text(reaction.title || reaction.name)}</h3><p>${text(reaction.description)}</p>${scheme}${references(reaction.refs)}${editButton("reaction", reaction)}`;
  }

  function openCustom(kind, entry) {
    customKind = kind;
    customId = entry?.id;
    const form = $("custom-form");
    form.reset();
    const isReaction = kind === "reaction";
    $("custom-title").textContent = isReaction
      ? t(entry ? "Modifier une réaction" : "Ajouter une réaction")
      : t(entry ? "Modifier une méthode" : "Ajouter une méthode");
    $("custom-reaction-fields").hidden = !isReaction;
    for (const name of ["a", "b", "product"]) form.elements[name].required = isReaction;
    $("custom-error").hidden = true;
    if (entry) {
      form.elements.name.value = entry.name;
      form.elements.description.value = entry.description;
      form.elements.source.value = entry.refs[0]?.url ?? "";
      if (isReaction) {
        form.elements.a.value = entry.partners[0].name;
        form.elements.b.value = entry.partners[1].name;
        form.elements.product.value = entry.product.name;
        form.elements.arrow.value = entry.arrow;
      }
    }
    $("custom-dialog").showModal();
    form.elements.name.focus();
  }

  function saveCustom(event) {
    event.preventDefault();
    const values = new FormData(event.currentTarget);
    const read = key => String(values.get(key) || "").trim();
    const isReaction = customKind === "reaction";
    const name = read("name");
    const description = read("description");
    const source = read("source");
    const builtin = isReaction ? LabCatalog.reactions : LabCatalog.methods;
    const custom = isReaction ? state.customReactions : state.customMethods;
    const normalizedName = searchText(name);
    const error = $("custom-error");
    if (!name || !description || (isReaction && ["a", "b", "product"].some(key => !read(key)))) {
      error.textContent = t("Renseignez le nom, le principe et les champs du schéma affichés.");
    } else if (builtin.some(item => [item.name, t(item.name, {}, "en")].some(label => searchText(label) === normalizedName))
        || custom.some(item => item.id !== customId && searchText(item.name) === normalizedName)) {
      error.textContent = t("Ce nom existe déjà dans le catalogue.");
    } else if (source && !url(source)) {
      error.textContent = t("Utilisez une URL HTTP ou HTTPS pour la référence.");
    } else {
      const entry = { id: customId || uid(), name, description, custom: true, refs: source ? [{ label: "Référence", url: url(source) }] : [] };
      const key = isReaction ? "customReactions" : "customMethods";
      if (isReaction) Object.assign(entry, {
        partners: [{ name: read("a") }, { name: read("b") }],
        product: { name: read("product") }, arrow: read("arrow"),
      });
      if (customId) state[key] = state[key].map(item => item.id === customId ? entry : item);
      else state[key].push(entry);
      if (isReaction) {
        state.reactionId = entry.id;
        if (!customId) state.handle = 0;
        choices("reaction", reactions(), state.reactionId);
        renderReaction();
      } else {
        state.methodId = entry.id;
        choices("method", methods(), state.methodId);
        renderMethod();
      }
      $("custom-dialog").close();
      save();
      return;
    }
    error.hidden = false;
  }

  function searchText(value) {
    return value.normalize("NFD").toLowerCase().replace(/\p{Diacritic}/gu, "").replace(/[\s-]/g, "");
  }

  function selection() {
    return state.dyes.flatMap((entry, index) => {
      const dye = findDye(entry.id);
      if (!dye) return [];
      const color = LabSpectra.palette[entry.color] ?? LabSpectra.palette[index % LabSpectra.palette.length];
      return [{ dye, entry, color }];
    });
  }

  function percent(value) {
    if (value > 0 && value < 0.001) return `< ${LabText.format("percent", 0.001)}`;
    return LabText.format("percent", value);
  }

  function peakText(dye) {
    return `${dye.exType === "AB" ? "Abs." : "Ex."} ${LabMath.format(LabSpectra.peaks(dye.ex))} nm · Em. ${LabMath.format(LabSpectra.peaks(dye.em))} nm`;
  }

  function selectDye(id, replacing) {
    const dye = findDye(id);
    if (!dye || state.dyes.some(item => item.id === id)) return;
    const original = state.dyes.find(item => item.id === replacing);
    if (original) {
      original.id = id;
      if (state.compare.first === replacing) state.compare.first = id;
      if (state.compare.second === replacing) state.compare.second = id;
      alternativeId = null;
    } else {
      const freeColor = LabSpectra.palette.findIndex((color, index) => !state.dyes.some(item => item.color === index));
      const color = freeColor >= 0 ? freeColor : state.dyes.length % LabSpectra.palette.length;
      state.dyes.push({ id, ex: true, em: true, color });
    }
    changed();
    refreshSpectra();
  }

  function renderDyeCatalogue() {
    const query = searchText($("dye-search").value);
    const matches = catalogue().filter(dye => searchText(dye.name).includes(query));
    const selected = new Set(state.dyes.map(entry => entry.id));
    $("dye-catalog").innerHTML = matches.map(dye => {
      const active = selected.has(dye.id);
      const action = t(active ? "Déjà sélectionné {name}" : "Ajouter {name}", { name: dye.name });
      return `<div class="catalog-row">
        <div><strong>${text(dye.name)}</strong><span class="peaks">${text(peakText(dye))}</span></div>
        <button type="button" class="button secondary small" data-add-dye="${text(dye.id)}"${active ? " disabled" : ""} aria-label="${text(action)}">${t(active ? "Sélectionné" : "Ajouter")}</button>
      </div>`;
    }).join("") || `<p class="empty-list">${t("Aucun fluorophore pour cette recherche.")}</p>`;
  }

  function alternatives(dye) {
    return `<div class="alternative-list" id="alternative-${text(dye.id)}">
      <p class="peaks">${t("Similarité des courbes d’excitation et d’émission")}</p>
      ${LabSpectra.similarTo(dye, catalogue()).map(({ dye: other, score }) => {
        const alreadySelected = state.dyes.some(item => item.id === other.id);
        const disabled = alreadySelected ? " disabled" : "";
        return `<div class="alternative-row">
          <strong>${text(other.name)}</strong><span class="peaks">${text(peakText(other))} · ${text(percent(score))}</span>
          <div>
            <button type="button" class="button secondary small" data-add-dye="${text(other.id)}"${disabled} aria-label="${text(t("Ajouter {name}", { name: other.name }))}">${t("Ajouter")}</button>
            <button type="button" class="button secondary small" data-swap-dye="${text(other.id)}" data-from-dye="${text(dye.id)}"${disabled} aria-label="${text(t("Remplacer {before} par {after}", { before: dye.name, after: other.name }))}">${t("Remplacer")}</button>
          </div>
        </div>`;
      }).join("")}
    </div>`;
  }

  function renderLegend(selected) {
    $("dye-count").textContent = selected.length ? `(${selected.length})` : "";
    $("legend-items").innerHTML = selected.map(({ dye, entry, color }) => {
      const activeAlternative = alternativeId === dye.id;
      const activation = dye.exType === "AB" ? "Absorption" : "Excitation";
      const dyeInMixture = state.reagents.some(row => row.dyeId === dye.id);
      const checkbox = (kind, label) => `<label><input type="checkbox" data-curve="${kind}" data-dye-id="${text(dye.id)}" aria-label="${text(t("{curve} de {name}", { curve: t(label), name: dye.name }))}"${entry[kind] ? " checked" : ""}>${t(label)}</label>`;
      return `<article class="legend-row">
        <div class="legend-title"><span class="swatch" style="--swatch:${color.light}" aria-hidden="true"></span><strong>${text(dye.name)}</strong><button type="button" class="button icon remove" data-remove-dye="${text(dye.id)}" aria-label="${text(t("Retirer {name}", { name: dye.name }))}">×</button></div>
        <p class="peaks">${text(peakText(dye))}</p>
        <div class="curve-toggles">${checkbox("ex", activation)}${checkbox("em", "Émission")}</div>
        <div class="legend-links">
          <button type="button" class="text-button" data-alternatives="${text(dye.id)}" aria-expanded="${activeAlternative}">Alternatives</button>
          <button type="button" class="text-button" data-dye-reagent="${text(dye.id)}" ${dyeInMixture ? "disabled" : ""}>${t(dyeInMixture ? "Au tableau ✓" : "Ajouter au tableau")}</button>
          <span>${link(t(dye.referenceLabel), dye.url)}</span>
        </div>
        ${dye.source ? `<p class="source-note">${text(dye.source)}</p>` : ""}
        ${activeAlternative ? alternatives(dye) : ""}
      </article>`;
    }).join("") || `<p class="empty-list">${t("Aucun fluorophore sélectionné.")}</p>`;
  }

  function checkedPair(selected) {
    const ids = selected.map(item => item.dye.id);
    if (ids.length < 2) return null;
    if (!ids.includes(state.compare.first)) state.compare.first = ids[0];
    if (!ids.includes(state.compare.second) || state.compare.first === state.compare.second) {
      state.compare.second = ids.find(id => id !== state.compare.first);
    }
    return {
      first: selected.find(item => item.dye.id === state.compare.first),
      second: selected.find(item => item.dye.id === state.compare.second),
    };
  }

  function compare(selected) {
    const pair = checkedPair(selected);
    if (!pair) return null;
    const { first, second } = pair;
    const names = { first: first.dye.name, second: second.dye.name };
    if (state.compare.mode === "fret") {
      const result = LabSpectra.fret(first.dye, second.dye);
      const label = result.absorption ? "absorption" : "excitation";
      return {
        title: t("FRET potentiel de {first} vers {second}", names),
        pair,
        metrics: [{ label: t("Émission du donneur × {label} de l’accepteur", { label }), value: percent(result.value) }],
        note: [
          t("Indice spectral relatif, calculé comme la moyenne de l’{label} relative pondérée par l’émission du donneur.", { label }),
          result.absorption ? "" : t("L’excitation sert ici d’approximation de l’absorption."),
          t("L’efficacité du transfert dépend aussi de la distance, de l’orientation et des propriétés photophysiques."),
        ].filter(Boolean).join(" "),
        band: first.entry.em && second.entry.ex ? result.band : [],
        extraAbsorption: second.entry.ex && second.dye.ab,
        ref: { ...fretRef, label: t(fretRef.label) },
      };
    }
    const emission = LabSpectra.overlap(first.dye.em, second.dye.em);
    const excitation = LabSpectra.overlap(first.dye.ex, second.dye.ex);
    const includesAbsorption = first.dye.exType === "AB" || second.dye.exType === "AB";
    return {
      title: t("Séparation des signaux de {first} et {second}", names),
      pair,
      metrics: [
        { label: t("Recouvrement des émissions"), value: percent(emission.value) },
        { label: t(includesAbsorption ? "Recouvrement des excitations / absorptions" : "Recouvrement des excitations"), value: percent(excitation.value) },
      ],
      note: t("Chaque indice est le rapport entre l’aire commune et l’aire de l’union des courbes. Pour estimer la diaphonie, tenez aussi compte des filtres, des sources et du détecteur."),
      band: first.entry.em && second.entry.em ? emission.band : [],
    };
  }

  function renderComparison(selected, analysis) {
    document.querySelectorAll("[data-mode]").forEach(button => button.setAttribute("aria-pressed", String(button.dataset.mode === state.compare.mode)));
    if (!analysis) {
      $("comparison").innerHTML = `<p class="compare-empty">${t("Ajoutez au moins deux fluorophores pour comparer leur recouvrement.")}</p>`;
      return;
    }
    const fretMode = state.compare.mode === "fret";
    const options = selected.map(({ dye }) => [dye.id, dye.name]);
    $("comparison").innerHTML = `
      <div class="compare-body">
        <div class="handle-pair">
          <label>${t(fretMode ? "Donneur" : "Fluorophore A")}<select data-pair="first">${selectOptions(options, state.compare.first)}</select></label>
          <label>${t(fretMode ? "Accepteur" : "Fluorophore B")}<select data-pair="second">${selectOptions(options, state.compare.second)}</select></label>
        </div>
        <div>
          <div class="compare-metrics">${analysis.metrics.map(metric => `<div class="metric"><span>${text(metric.label)}</span><strong>${text(metric.value)}</strong></div>`).join("")}</div>
          <p class="compare-note">${text(analysis.note)} ${analysis.ref ? link(analysis.ref.label, analysis.ref.url) : ""}</p>
        </div>
      </div>`;
  }

  function chartData(selected, analysis) {
    const curves = [];
    for (const { dye, entry, color } of selected) {
      if (entry.ex) curves.push({ points: dye.ex, color, kind: "ex", name: dye.name, label: dye.exType === "AB" ? "Abs." : "Ex.", absorption: dye.exType === "AB" });
      if (entry.em) curves.push({ points: dye.em, color, kind: "em", name: dye.name, label: "Em." });
    }
    if (analysis?.extraAbsorption) {
      const { dye, color } = analysis.pair.second;
      curves.push({ points: analysis.extraAbsorption, color, kind: "ab", name: dye.name, label: "Abs." });
    }
    return { curves, domain: state.domain ?? LabSpectra.range(curves), band: analysis?.band ?? [] };
  }

  function updateChart(selected, analysis) {
    if ($("fluorescence").hidden) return;
    const width = chartWrap.clientWidth;
    const height = chartWrap.clientHeight;
    if (!width || !height) return;
    const data = chartData(selected, analysis);
    plottedCurves = data.curves;
    tooltip.hidden = true;
    $("chart-cursor").hidden = true;
    plotBounds = LabSpectra.draw(plot, { ...data, width, height, scale: Math.min(window.devicePixelRatio || 1, 2) });
    const [min, max] = data.domain;
    $("range-min").placeholder = String(min);
    $("range-max").placeholder = String(max);
    $("chart-ex-label").textContent = t(data.curves.some(curve => curve.absorption) ? "Excitation / absorption" : "Excitation");
    $("chart-ab-key").hidden = !analysis?.extraAbsorption;
    const inRange = data.curves.some(curve => curve.points[0][0] <= max && curve.points.at(-1)[0] >= min);
    $("chart-empty").hidden = inRange;
    $("load-example").hidden = selected.length > 0;
    $("chart-empty-message").textContent = t(selected.length === 0
      ? "Ajoutez des fluorophores pour afficher leurs spectres."
      : data.curves.length === 0 ? "Réactivez une courbe dans la légende." : "Aucune courbe dans cette plage de longueurs d’onde.");
    const hasBand = inRange && data.band.some(([x, y]) => y > 0 && x >= min && x <= max);
    const rangeDescription = t("Spectres normalisés de {min} à {max} nm.", { min: LabMath.format(min), max: LabMath.format(max) });
    $("chart").setAttribute("aria-label", `${rangeDescription} ${data.curves.map(curve => `${curve.name} ${curve.label}`).join(", ")}`.trim());
    const bandNote = state.compare.mode === "fret" ? "Le violet représente le produit spectral donneur–accepteur." : "Le violet représente l’aire commune des émissions.";
    document.querySelector(".chart-footnote").textContent = t("Chaque courbe est normalisée à 100 % à son maximum.")
      + (hasBand ? ` ${t(bandNote)}` : "");
  }

  function refreshSpectra() {
    const selected = selection();
    const analysis = compare(selected);
    renderLegend(selected);
    renderComparison(selected, analysis);
    updateChart(selected, analysis);
  }

  function hoverChart(event) {
    if (!plotBounds || !plottedCurves.length) return;
    const { left, right, top, bottom, minimum, maximum } = plotBounds;
    const bounds = plot.getBoundingClientRect();
    const x = event.clientX - bounds.left;
    const y = event.clientY - bounds.top;
    if (x < left || x > right || y < top || y > bottom) {
      tooltip.hidden = true;
      $("chart-cursor").hidden = true;
      return;
    }
    const wavelength = minimum + (maximum - minimum) * (x - left) / (right - left);
    const cursor = $("chart-cursor");
    cursor.hidden = false;
    Object.assign(cursor.style, { left: `${x}px`, top: `${top}px`, height: `${bottom - top}px` });
    const values = plottedCurves.flatMap(curve => {
      const value = LabSpectra.intensity(curve.points, wavelength);
      if (value === null) return [];
      return `<div><span class="swatch" style="--swatch:${curve.color.dark}"></span>${text(curve.name)} ${text(curve.label)} ${text(percent(value))}</div>`;
    });
    tooltip.innerHTML = `<strong>${text(LabMath.format(Math.round(wavelength * 10) / 10))} nm</strong>${values.join("")}`;
    tooltip.hidden = false;
    const tipLeft = x + tooltip.offsetWidth + 15 < chartWrap.clientWidth ? x + 12 : Math.max(4, x - tooltip.offsetWidth - 12);
    tooltip.style.left = `${tipLeft}px`;
    tooltip.style.top = `${Math.max(4, Math.min(y + 9, chartWrap.clientHeight - tooltip.offsetHeight - 4))}px`;
  }

  function validDomain(minimum, maximum) {
    return Number.isFinite(minimum) && Number.isFinite(maximum) && minimum >= 100 && maximum <= 5000 && maximum - minimum >= 5;
  }

  function setDomain(domain) {
    state.domain = domain;
    $("range-min").value = domain?.[0] ?? "";
    $("range-max").value = domain?.[1] ?? "";
    $("range-error").hidden = true;
    const selected = selection();
    updateChart(selected, compare(selected));
    changed();
  }

  async function importDye(event) {
    event.preventDefault();
    const form = event.currentTarget;
    const error = $("import-error");
    const name = form.elements.name.value.trim();
    const source = form.elements.source.value.trim();
    const file = form.elements.file.files[0];
    const button = form.querySelector('[type="submit"]');
    button.disabled = true;
    error.hidden = true;
    try {
      if (!name || !file) throw new Error(t("Indiquez un nom et choisissez un fichier CSV."));
      if (catalogue().some(dye => searchText(dye.name) === searchText(name))) throw new Error(t("Ce nom existe déjà. Précisez le dérivé ou les conditions de mesure."));
      if (file.size > 2_000_000) throw new Error(t("La taille du CSV dépasse 2 Mo."));
      const data = LabSpectra.parseCsv(await file.text());
      const id = uid();
      state.customDyes.push({ id, name, ...data, url: url(source), source: url(source) ? "" : source, referenceLabel: "Données importées" });
      selectDye(id);
      $("import-dialog").close();
      save();
      notify(t("{name} ajouté au catalogue.", { name }));
    } catch (problem) {
      error.textContent = problem.message || t("Le fichier ne peut pas être lu.");
      error.hidden = false;
    } finally {
      button.disabled = false;
    }
  }

  function calculationMessage(result) {
    if (!result.validVolume) return t("Renseignez un volume final strictement positif.");
    if (result.overflow) return t("Le total dépasse la plage de calcul.");
    if (result.overfill) {
      return t("Le mélange dépasse le volume final de {volume} µL. Vérifiez vos stocks, vos cibles et les volumes directs.", { volume: LabMath.packedVolume(-result.balance) });
    }
    if (result.incomplete === 1) return t("1 ligne à compléter ou à corriger.");
    if (result.incomplete) return t("{count} lignes à compléter ou à corriger.", { count: result.incomplete });
    if (!result.active) return t("Ajoutez au moins un réactif pour calculer le complément.");
    return t("Total des volumes prélevés {volume} µL.", { volume: LabMath.packedVolume(result.used) });
  }

  function copperRow(preset) {
    return state.reagents.find(row => !row.dyeId && copperNames.get(searchText(row.name)) === preset);
  }

  function reagentName(row) {
    const preset = copperNames.get(searchText(row.name));
    if (!row.dyeId && preset && [preset.name, preset.formerName].includes(row.name)) return t(row.name);
    return row.name;
  }

  function updateCopperAction() {
    const visible = currentReaction().id === "cuaac";
    const button = $("add-copper-reagents");
    button.hidden = !visible;
    $("copper-defaults-note").hidden = !visible;
    button.disabled = LabCatalog.copperReagents.every(preset => {
      const row = copperRow(preset);
      return row && copperFields.every(([key]) => row[key].trim());
    });
  }

  function calculate() {
    const result = LabMath.mixture(state);
    for (const [index, row] of [...$("reagent-rows").querySelectorAll("[data-row]")].entries()) {
      const evaluated = result.rows[index];
      row.querySelector("[data-dose]").textContent = evaluated.state === "ok" ? LabMath.packedVolume(evaluated.volume) : "—";
      row.querySelector("[data-amount]").textContent = LabMath.amounts(evaluated).join("\n") || "—";
      const message = row.querySelector("[data-row-error]");
      message.textContent = t(evaluated.message ?? "");
      message.classList.toggle("row-error", evaluated.state === "invalid");
      message.classList.toggle("row-note", evaluated.state !== "invalid");
      message.hidden = !evaluated.message;
      row.querySelectorAll("input[data-row-field]").forEach(input => {
        input.setAttribute("aria-invalid", String(evaluated.state === "invalid" && input.dataset.rowField === evaluated.field));
      });
    }
    document.querySelector('[data-field="volume"]').setAttribute("aria-invalid", String(Boolean(state.volume.trim()) && !result.validVolume));
    $("diluent-total").textContent = result.diluent === null ? "—" : `${LabMath.packedVolume(result.diluent)} µL`;
    $("calc-status").textContent = calculationMessage(result);
    $("calc-status").classList.toggle("error", Boolean(result.overfill || result.overflow || result.rows.some(row => row.state === "invalid")));
    updateCopperAction();
  }

  function renderReagents() {
    const stockOptions = Object.keys(LabMath.stockUnits).map(unit => [unit, unit]);
    const targetOptions = Object.keys(LabMath.targetUnits).map(unit => [unit, unit]);
    $("reagent-rows").innerHTML = state.reagents.map((row, index) => {
      const name = t("Ligne {index}", { index: index + 1 });
      const field = (key, label, value, numeric = true) => `<input data-row-field="${key}" aria-label="${text(`${name}, ${t(label)}`)}" value="${text(value)}" ${numeric ? 'inputmode="decimal" maxlength="24"' : `maxlength="180" placeholder="${text(t("Nom du réactif ou du dérivé"))}"`}>`;
      const units = (key, label, options) => `<select data-row-field="${key}" aria-label="${text(`${name}, ${t(label)}`)}">${selectOptions(options, row[key])}</select>`;
      const dye = findDye(row.dyeId);
      return `<tr data-row="${text(row.id)}">
        <td>${field("name", "réactif ou sonde", reagentName(row), false)}${dye ? `<span class="row-note">${t("Indiquez le dérivé réellement utilisé.")}</span>` : ""}<span data-row-error aria-live="polite" hidden></span></td>
        <td>${field("mm", "masse molaire en g/mol", row.mm)}</td>
        <td><span class="input-pair">${field("stock", "concentration stock", row.stock)}${units("stockUnit", "unité du stock", stockOptions)}</span></td>
        <td><span class="input-pair">${field("target", "cible", row.target)}${units("targetUnit", "unité de la cible", targetOptions)}</span></td>
        <td><output data-dose>—</output></td>
        <td><output class="calculated-amount" data-amount>—</output></td>
        <td><button class="button icon remove" type="button" data-remove-row="${text(row.id)}" aria-label="${text(`${name}, ${t("retirer le réactif")}`)}">×</button></td>
      </tr>`;
    }).join("") || `<tr><td colspan="7" class="empty-list">${t("Ajoutez vos stocks, vos sondes ou un volume direct d’échantillon.")}</td></tr>`;
    $("add-dyes-to-table").disabled = !state.dyes.some(dye => !state.reagents.some(row => row.dyeId === dye.id));
    calculate();
  }

  function addDyeReagents(ids) {
    const toAdd = ids.map(findDye).filter(dye => dye && !state.reagents.some(row => row.dyeId === dye.id));
    if (!toAdd.length) return;
    for (const dye of toAdd) state.reagents.push(newRow({ name: dye.name, dyeId: dye.id }));
    changed();
    if (state.step === 3) renderReagents();
    if (state.step === 2) renderLegend(selection());
    notify(toAdd.length === 1
      ? t("{name} ajouté au tableau.", { name: toAdd[0].name })
      : t("{count} fluorophores ajoutés au tableau.", { count: toAdd.length }));
  }

  async function exportWord() {
    const buttons = [$("export"), $("open-settings"), ...(state.step === 3 ? [$("next")] : [])];
    buttons.forEach(button => { button.disabled = true; });
    try {
      const selected = selection();
      const method = currentMethod();
      const reaction = currentReaction();
      const analysis = compare(selected);
      const mix = LabMath.mixture(state);
      const snapshot = structuredClone(state);
      snapshot.reagents.forEach(row => { row.name = reagentName(row); });
      const model = {
        state: snapshot, method, reaction, selection: structuredClone(selected),
        comparison: analysis, mixture: mix, calculationMessage: calculationMessage(mix),
      };
      const data = chartData(selected, analysis);
      let figure;
      if (data.curves.length) {
        const canvas = document.createElement("canvas");
        const width = 1050;
        const height = 530;
        LabSpectra.draw(canvas, { ...data, width, height, scale: 1.8, light: true });
        const png = await new Promise(resolve => canvas.toBlob(resolve, "image/png"));
        if (!png) throw new Error(t("Impossible d’intégrer la carte de fluorescence."));
        const [min, max] = data.domain.map(LabMath.format);
        const alt = [
          t("Spectres normalisés de {min} à {max} nm.", { min, max }),
          t("Émission en trait plein, excitation ou absorption de référence en pointillés."),
          analysis?.extraAbsorption ? t("Absorption de l’accepteur en tirets mixtes.") : "",
        ].filter(Boolean).join(" ");
        figure = { width, height, alt, bytes: new Uint8Array(await png.arrayBuffer()) };
      }
      const output = LabWord.protocol(model, figure);
      LabWord.download(output.blob, output.filename);
      notify(t("Le protocole Word est prêt."));
    } catch (problem) {
      notify(`${t("L’export Word a échoué.")} ${problem.message || ""}`.trim(), true);
    } finally {
      buttons.forEach(button => { button.disabled = false; });
    }
  }

  $("volume-unit").innerHTML = selectOptions(Object.keys(LabMath.volumeUnits).map(unit => [unit, unit]), state.volumeUnit);
  for (const field of fields) field.value = state[field.dataset.field];
  if (state.domain) {
    $("range-min").value = state.domain[0];
    $("range-max").value = state.domain[1];
  }

  function renderLanguage() {
    LabText.apply(state.language);
    $("language").value = state.language;
    $("app-message").hidden = true;
    choices("method", methods(), currentMethod().id);
    choices("reaction", reactions(), currentReaction().id);
    renderMethod();
    renderReaction();
    showStage(state.step, false);
    save();
  }

  renderLanguage();

  $("open-settings").addEventListener("click", () => {
    $("settings-dialog").showModal();
    $("language").focus();
  });
  $("language").addEventListener("change", event => {
    state.language = event.target.value;
    renderLanguage();
  });
  $("open-guide").addEventListener("click", () => {
    $("settings-dialog").close();
    $("guide-dialog").showModal();
  });
  $("guide-dialog").addEventListener("close", () => {
    state.guideSeen = true;
    save();
    $("open-settings").focus({ preventScroll: true });
  });

  document.addEventListener("input", event => {
    const input = event.target;
    if (input.dataset.field) {
      state[input.dataset.field] = input.value;
      if (state.step === 3) calculate();
      changed();
    }
    if (input.dataset.rowField) {
      const row = state.reagents.find(item => item.id === input.closest("[data-row]").dataset.row);
      if (!row) return;
      row[input.dataset.rowField] = input.value;
      calculate();
      changed();
    }
  });

  document.addEventListener("change", event => {
    const input = event.target;
    if (input.name === "method" && input.type === "radio") {
      state.methodId = input.value;
      renderMethod();
    } else if (input.name === "reaction" && input.type === "radio") {
      state.reactionId = input.value;
      state.handle = 0;
      renderReaction();
    } else if (input.id === "target-handle") {
      state.handle = Number(input.value);
      $("probe-handle").textContent = currentReaction().partners[1 - state.handle].name;
    } else if (input.dataset.curve) {
      const entry = state.dyes.find(item => item.id === input.dataset.dyeId);
      if (!entry) return;
      entry[input.dataset.curve] = input.checked;
      const selected = selection();
      updateChart(selected, compare(selected));
    } else if (input.dataset.pair) {
      const key = input.dataset.pair;
      const other = key === "first" ? "second" : "first";
      if (state.compare[other] === input.value) state.compare[other] = state.compare[key];
      state.compare[key] = input.value;
      const selected = selection();
      const analysis = compare(selected);
      renderComparison(selected, analysis);
      updateChart(selected, analysis);
      document.querySelector(`[data-pair="${key}"]`).focus({ preventScroll: true });
    } else {
      return;
    }
    changed();
  });

  document.addEventListener("click", event => {
    const button = event.target.closest("button");
    if (!button) return;
    const action = button.dataset;
    if (action.step !== undefined) showStage(Number(action.step));
    if (action.create) openCustom(action.create);
    if (action.edit) openCustom(action.edit, action.edit === "method" ? currentMethod() : currentReaction());
    if (action.close !== undefined) button.closest("dialog").close();
    if (action.addDye) {
      selectDye(action.addDye);
      if ($("dyes-dialog").open) {
        renderDyeCatalogue();
        $("dye-search").focus({ preventScroll: true });
      }
    }
    if (action.swapDye) selectDye(action.swapDye, action.fromDye);
    if (action.removeDye) {
      state.dyes = state.dyes.filter(entry => entry.id !== action.removeDye);
      if (alternativeId === action.removeDye) alternativeId = null;
      refreshSpectra();
      $("open-dyes").focus({ preventScroll: true });
      changed();
    }
    if (action.alternatives) {
      alternativeId = alternativeId === action.alternatives ? null : action.alternatives;
      renderLegend(selection());
      [...document.querySelectorAll("[data-alternatives]")].find(item => item.dataset.alternatives === action.alternatives)?.focus({ preventScroll: true });
    }
    if (action.mode) {
      state.compare.mode = action.mode;
      const selected = selection();
      const analysis = compare(selected);
      renderComparison(selected, analysis);
      updateChart(selected, analysis);
      changed();
    }
    if (action.dyeReagent) addDyeReagents([action.dyeReagent]);
    if (action.removeRow) {
      state.reagents = state.reagents.filter(row => row.id !== action.removeRow);
      renderReagents();
      $("add-reagent").focus({ preventScroll: true });
      changed();
    }
  });

  $("back").addEventListener("click", () => showStage(state.step - 1));
  $("next").addEventListener("click", () => {
    if (state.step < stages.length - 1) showStage(state.step + 1);
    else exportWord();
  });
  $("export").addEventListener("click", exportWord);
  $("custom-form").addEventListener("submit", saveCustom);
  $("dye-search").addEventListener("input", renderDyeCatalogue);
  $("open-dyes").addEventListener("click", () => {
    $("dye-search").value = "";
    renderDyeCatalogue();
    $("dyes-dialog").showModal();
    $("dye-search").focus();
  });
  $("open-import").addEventListener("click", () => {
    $("import-form").reset();
    $("import-error").hidden = true;
    $("import-dialog").showModal();
    $("import-form").elements.name.focus();
  });
  $("import-form").addEventListener("submit", importDye);
  $("csv-template").addEventListener("click", () => LabWord.download(new Blob(["\ufeffnm;excitation;emission\r\n"], { type: "text/csv;charset=utf-8" }), t("modele-spectres.csv")));
  $("load-example").addEventListener("click", () => ["dapi", "alexa-fluor-546", "cy55"].forEach(id => selectDye(id)));
  $("range-form").addEventListener("submit", event => {
    event.preventDefault();
    const minimum = LabMath.number($("range-min").value);
    const maximum = LabMath.number($("range-max").value);
    if (minimum === null && maximum === null) setDomain(null);
    else if (validDomain(minimum, maximum)) setDomain([minimum, maximum]);
    else $("range-error").hidden = false;
  });
  $("range-auto").addEventListener("click", () => setDomain(null));
  plot.addEventListener("pointermove", hoverChart);
  plot.addEventListener("pointerleave", () => {
    tooltip.hidden = true;
    $("chart-cursor").hidden = true;
  });
  new ResizeObserver(() => {
    if ($("fluorescence").hidden) return;
    const selected = selection();
    updateChart(selected, compare(selected));
  }).observe(chartWrap);

  $("add-reagent").addEventListener("click", () => {
    state.reagents.push(newRow());
    renderReagents();
    $("reagent-rows").lastElementChild.querySelector("input").focus();
    changed();
  });
  $("add-dyes-to-table").addEventListener("click", () => addDyeReagents(state.dyes.map(entry => entry.id)));
  $("add-copper-reagents").addEventListener("click", () => {
    for (const preset of LabCatalog.copperReagents) {
      const row = copperRow(preset);
      if (!row) {
        state.reagents.push(newRow(preset));
        continue;
      }
      if (row.name === preset.formerName && copperFields.every(([key]) => !row[key].trim())) row.name = preset.name;
      for (const [field, unit] of copperFields) {
        if (row[field].trim()) continue;
        row[field] = preset[field];
        if (unit) row[unit] = preset[unit];
      }
    }
    renderReagents();
    changed();
  });
  window.addEventListener("pagehide", save);
  if (!state.guideSeen) $("guide-dialog").showModal();
})();
