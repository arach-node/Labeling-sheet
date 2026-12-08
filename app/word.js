"use strict";

const LabWord = (() => {
  const { t } = LabText;
  const u8 = new TextEncoder();
  const ns = "http://schemas.openxmlformats.org";
  const officeRel = ns + "/officeDocument/2006/relationships";
  const packageRel = ns + "/package/2006/relationships";
  const docNamespace = ns + "/wordprocessingml/2006/main";
  const documentWidth = 9026;
  const xmlHead = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
  const mime = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";

  function xml(value) {
    return String(value ?? "").replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/g, "")
      .replace(/[&<>"']/g, character => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&apos;" })[character]);
  }

  function run(text, properties = "") {
    const body = String(text).split(/\r?\n/).map(line => `<w:t xml:space="preserve">${xml(line)}</w:t>`).join("<w:br/>");
    return `<w:r>${properties ? `<w:rPr>${properties}</w:rPr>` : ""}${body}</w:r>`;
  }

  function paragraph(text, style = "") {
    return markupParagraph(run(text), style);
  }

  function markupParagraph(content, style = "", properties = "") {
    const pPr = (style ? `<w:pStyle w:val="${style}"/>` : "") + properties;
    return `<w:p>${pPr ? `<w:pPr>${pPr}</w:pPr>` : ""}${content}</w:p>`;
  }

  function field(label, value) {
    const content = value?.trim() || t("À renseigner");
    return markupParagraph(run(t(label), "<w:b/>") + run(` – ${content}`), "", "<w:keepLines/>");
  }

  function notes(label, content) {
    const parts = content.trim().split(/\r?\n/).filter(Boolean);
    return paragraph(t(label), "Heading2") + (parts.length ? parts.map(part => paragraph(part)).join("") : paragraph(t("À renseigner"), "Note"));
  }

  function table(headers, rows, widths, numeric = []) {
    const grid = widths.map(width => `<w:gridCol w:w="${width}"/>`).join("");
    const data = [headers, ...rows].map((cells, row) => {
      const first = row === 0;
      const cellMarkup = cells.map((cell, index) => {
        const align = numeric.includes(index) ? '<w:jc w:val="right"/>' : "";
        const shading = first ? '<w:shd w:val="clear" w:fill="E5EEE7"/>' : "";
        const keepNext = first || (rows.length <= 6 && row < rows.length);
        return `<w:tc><w:tcPr><w:tcW w:w="${widths[index]}" w:type="dxa"/>${shading}<w:vAlign w:val="top"/></w:tcPr>${markupParagraph(first ? run(cell, "<w:b/>") : cell, "TableText", (keepNext ? "<w:keepNext/>" : "") + align)}</w:tc>`;
      });
      return `<w:tr><w:trPr><w:cantSplit/>${first ? "<w:tblHeader/>" : ""}</w:trPr>${cellMarkup.join("")}</w:tr>`;
    });
    const borders = ["top", "left", "bottom", "right", "insideH", "insideV"]
      .map(side => `<w:${side} w:val="single" w:sz="4" w:color="D9D9D9"/>`).join("");
    return `<w:tbl><w:tblPr><w:tblW w:w="${documentWidth}" w:type="dxa"/><w:tblBorders>${borders}</w:tblBorders><w:tblLayout w:type="fixed"/><w:tblCellMar><w:top w:w="75" w:type="dxa"/><w:left w:w="95" w:type="dxa"/><w:bottom w:w="75" w:type="dxa"/><w:right w:w="95" w:type="dxa"/></w:tblCellMar></w:tblPr><w:tblGrid>${grid}</w:tblGrid>${data.join("")}</w:tbl>`;
  }

  function styles() {
    return xmlHead + `<w:styles xmlns:w="${docNamespace}">
      <w:docDefaults>
        <w:rPrDefault><w:rPr><w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman" w:eastAsia="Times New Roman" w:cs="Times New Roman"/><w:sz w:val="24"/><w:szCs w:val="24"/><w:lang w:val="${LabText.locale}"/></w:rPr></w:rPrDefault>
        <w:pPrDefault><w:pPr><w:spacing w:after="120" w:line="264" w:lineRule="auto"/></w:pPr></w:pPrDefault>
      </w:docDefaults>
      <w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/></w:style>
      <w:style w:type="paragraph" w:styleId="Title"><w:name w:val="Title"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:qFormat/><w:pPr><w:keepNext/><w:keepLines/><w:spacing w:after="160"/></w:pPr><w:rPr><w:b/><w:sz w:val="38"/></w:rPr></w:style>
      <w:style w:type="paragraph" w:styleId="Heading1"><w:name w:val="heading 1"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:qFormat/><w:pPr><w:keepNext/><w:keepLines/><w:spacing w:before="240" w:after="120"/><w:outlineLvl w:val="0"/></w:pPr><w:rPr><w:b/><w:sz w:val="30"/></w:rPr></w:style>
      <w:style w:type="paragraph" w:styleId="Heading2"><w:name w:val="heading 2"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:qFormat/><w:pPr><w:keepNext/><w:keepLines/><w:spacing w:before="140" w:after="70"/><w:outlineLvl w:val="1"/></w:pPr><w:rPr><w:b/><w:sz w:val="24"/></w:rPr></w:style>
      <w:style w:type="paragraph" w:styleId="Note"><w:name w:val="Note"/><w:basedOn w:val="Normal"/><w:rPr><w:sz w:val="21"/><w:color w:val="3C4C46"/></w:rPr></w:style>
      <w:style w:type="paragraph" w:styleId="TableText"><w:name w:val="Table Text"/><w:basedOn w:val="Normal"/><w:pPr><w:spacing w:after="0" w:line="240" w:lineRule="auto"/></w:pPr><w:rPr><w:sz w:val="21"/></w:rPr></w:style>
      <w:style w:type="character" w:styleId="Hyperlink"><w:name w:val="Hyperlink"/><w:rPr><w:color w:val="075C47"/><w:u w:val="single"/></w:rPr></w:style>
    </w:styles>`;
  }

  function picture(image) {
    const width = documentWidth * 635;
    const height = Math.round(width * image.height / image.width);
    return `<w:p><w:pPr><w:keepLines/><w:spacing w:before="80" w:after="100"/><w:jc w:val="center"/></w:pPr><w:r><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0"><wp:extent cx="${width}" cy="${height}"/><wp:docPr id="1" name="${xml(t("Spectres de fluorescence"))}" descr="${xml(image.alt)}"/><wp:cNvGraphicFramePr><a:graphicFrameLocks noChangeAspect="1"/></wp:cNvGraphicFramePr><a:graphic><a:graphicData uri="${ns}/drawingml/2006/picture"><pic:pic><pic:nvPicPr><pic:cNvPr id="1" name="spectres.png"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="rChart"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${width}" cy="${height}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r></w:p>`;
  }

  function chartCaption(png) {
    return markupParagraph(run(png.alt), "Note", "<w:keepNext/>");
  }

  function protocol(model, image) {
    const { state, method, reaction, selection, comparison, mixture } = model;
    const defaultTitle = t("Protocole de marquage");
    const title = state.protocolName.trim() || defaultTitle;
    const date = new Intl.DateTimeFormat(LabText.locale, { dateStyle: "long", timeZone: "Europe/Paris" }).format();
    const declaredScope = [state.sample, state.labelingReagent, state.labelingSteps, state.acquisition, state.preparationSteps].every(value => value.trim())
      && (state.reactionSteps.trim() || reaction.id === "direct");
    const confirmedMix = mixture.diluent !== null;
    const rels = [{ id: "rStyles", type: "styles", target: "styles.xml" }];
    const links = new Map();
    if (image) rels.push({ id: "rChart", type: "image", target: "media/spectres.png" });

    function link(label, url) {
      if (!url || !/^https?:\/\//i.test(url)) return run(label);
      if (!links.has(url)) {
        const id = `rRef${links.size + 1}`;
        links.set(url, id);
        rels.push({ id, type: "hyperlink", target: url, external: true });
      }
      return `<w:hyperlink r:id="${links.get(url)}">${run(label, '<w:rStyle w:val="Hyperlink"/>')}</w:hyperlink>`;
    }

    function references(refs) {
      if (!refs.length) return "";
      return markupParagraph(refs.map(ref => link(t(ref.label), ref.url)).join(run(", ")), "Note");
    }

    const body = [
      paragraph(title, "Title"),
      paragraph(declaredScope && confirmedMix && selection.length ? date : `${date} — ${t("Brouillon à compléter")}`, "Note"),
      paragraph(`1. ${t("Stratégie de marquage")}`, "Heading1"),
      paragraph(method.name, "Heading2"),
      paragraph(method.description),
      references(method.refs),
      field("Échantillon ou cible", state.sample),
      field(method.reagentLabel || "Réactif d’introduction", state.labelingReagent),
      notes("Étapes et conditions de marquage", state.labelingSteps),
      paragraph(`2. ${t("Réaction de conjugaison")}`, "Heading1"),
      paragraph(reaction.title || reaction.name, "Heading2"),
      paragraph(reaction.description),
    ];
    if (reaction.partners.length === 2) {
      const scheme = reaction.partners.map(partner => partner.formula ? `${partner.name} (${partner.formula})` : partner.name).join(" + ");
      const { name, formula } = reaction.product;
      body.push(paragraph(`${scheme} → ${name}${formula ? ` (${formula})` : ""}`));
      if (reaction.custom && reaction.arrow) body.push(paragraph(reaction.arrow, "Note"));
      body.push(field("Fonction sur la cible", reaction.partners[state.handle].name));
      body.push(field("Fonction attendue sur la sonde", reaction.partners[1 - state.handle].name));
    }
    body.push(references(reaction.refs));
    if (reaction.id !== "direct" || state.reactionSteps.trim()) body.push(notes("Étapes et conditions de conjugaison", state.reactionSteps));
    body.push(paragraph(`3. ${t("Fluorophores et cartographie")}`, "Heading1"));
    if (selection.length) {
      const rows = selection.map(({ dye, entry, color }) => {
        const activation = dye.exType === "AB" ? "Abs." : "Ex.";
        const visible = [entry.ex ? activation : "", entry.em ? "Em." : ""].filter(Boolean).join(t(" et "));
        const ref = dye.url ? link(t(dye.referenceLabel), dye.url) : run(t(dye.referenceLabel));
        return [
          run(dye.name, `<w:color w:val="${color.light.slice(1).toUpperCase()}"/><w:b/>`),
          run(`${LabMath.format(LabSpectra.peaks(dye.ex))}${dye.exType === "AB" ? " (abs.)" : ""}`),
          run(LabMath.format(LabSpectra.peaks(dye.em))),
          run(visible || t("Masquées")),
          ref + (dye.source ? run(`\n${dye.source}`) : ""),
        ];
      });
      body.push(table(["Fluorophore", "Ex. (nm)", "Em. (nm)", "Courbes affichées", "Source"].map(label => t(label)), rows, [2306, 1150, 1080, 1840, 2650], [1, 2]));
      if (selection.some(({ dye }) => dye.referenceLabel === "FPbase")) {
        body.push(markupParagraph(link("FPbase, Lambert (2019)", "https://doi.org/10.1038/s41592-019-0352-8"), "Note"));
      }
      if (image) body.push(chartCaption(image), picture(image));
      if (comparison) {
        body.push(paragraph(comparison.title, "Heading2"));
        body.push(...comparison.metrics.map(metric => paragraph(`${metric.label} — ${metric.value}`)));
        body.push(markupParagraph(run(comparison.note) + (comparison.ref ? run(" ") + link(comparison.ref.label, comparison.ref.url) : ""), "Note"));
      }
    } else {
      body.push(paragraph(t("Fluorophores à renseigner."), "Note"));
    }
    body.push(notes("Acquisition et témoins", state.acquisition));
    body.push(paragraph(`4. ${t("Préparation du mélange")}`, "Heading1"));
    body.push(field("Volume final visé", mixture.validVolume ? `${LabMath.format(mixture.requested)} ${state.volumeUnit}` : ""));
    const diluentLabel = state.diluent.trim() || t("Tampon ou diluant");
    if (confirmedMix) {
      body.push(field("Complément de diluant", `${diluentLabel}, ${LabMath.packedVolume(mixture.diluent)} µL`));
    } else if (model.calculationMessage) {
      body.push(paragraph(model.calculationMessage, "Note"));
    }
    const mixtureRows = state.reagents.flatMap((row, index) => {
      const result = mixture.rows[index];
      if (result.state === "empty") return [];
      const dose = result.state === "ok" ? LabMath.packedVolume(result.volume) : t(result.message || "À renseigner");
      return [[
        run(row.name.trim() || t("Réactif à nommer")),
        run(row.mm.trim() || "—"),
        run(row.stock.trim() ? `${row.stock.trim()} ${row.stockUnit}` : "—"),
        run(row.target.trim() ? `${row.target.trim()} ${row.targetUnit}` : "—"),
        run(dose),
        run(LabMath.amounts(result).join("\n") || "—"),
      ]];
    });
    if (mixtureRows.length) {
      body.push(table(["Réactif ou sonde", "Masse molaire (g/mol)", "Stock", "Cible", "À prélever (µL)", "Quantité calculée"].map(label => t(label)), mixtureRows, [2246, 1360, 1120, 1120, 1570, 1610], [1, 2, 3, 4, 5]));
    } else {
      body.push(paragraph(t("Réactifs à renseigner."), "Note"));
    }
    body.push(notes("Ordre de préparation", state.preparationSteps));
    const margin = 1440;
    const document = xmlHead + `<w:document xmlns:w="${docNamespace}" xmlns:r="${officeRel}" xmlns:wp="${ns}/drawingml/2006/wordprocessingDrawing" xmlns:a="${ns}/drawingml/2006/main" xmlns:pic="${ns}/drawingml/2006/picture"><w:body>${body.join("")}<w:sectPr><w:pgSz w:w="${documentWidth + 2 * margin}" w:h="16838"/><w:pgMar w:top="${margin}" w:right="${margin}" w:bottom="${margin}" w:left="${margin}" w:header="720" w:footer="720" w:gutter="0"/></w:sectPr></w:body></w:document>`;
    const rootRels = `<Relationship Id="rDocument" Type="${officeRel}/officeDocument" Target="word/document.xml"/>`;
    const docRels = rels.map(rel => `<Relationship Id="${rel.id}" Type="${officeRel}/${rel.type}" Target="${xml(rel.target)}"${rel.external ? ' TargetMode="External"' : ""}/>`).join("");
    const packageXml = parts => xmlHead + `<Relationships xmlns="${packageRel}">${parts}</Relationships>`;
    const files = {
      "[Content_Types].xml": xmlHead + `<Types xmlns="${ns}/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>${image ? '<Default Extension="png" ContentType="image/png"/>' : ""}<Override PartName="/word/document.xml" ContentType="${mime}.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/></Types>`,
      "_rels/.rels": packageXml(rootRels),
      "word/document.xml": document,
      "word/styles.xml": styles(),
      "word/_rels/document.xml.rels": packageXml(docRels),
    };
    if (image) files["word/media/spectres.png"] = image.bytes;
    const safeTitle = title.replace(/[<>:"/\\|?*\u0000-\u001F]/g, "-").replace(/[. ]+$/g, "").slice(0, 105).trim();
    return { blob: new Blob(zip(files), { type: mime }), filename: `${safeTitle || defaultTitle}.docx`.replace(/^(con|prn|aux|nul|com[1-9]|lpt[1-9])\./i, `${defaultTitle} $1.`) };
  }

  const crcTable = Uint32Array.from({ length: 256 }, (_, value) => {
    let crc = value;
    for (let bit = 0; bit < 8; bit++) crc = crc & 1 ? 0xedb88320 ^ (crc >>> 1) : crc >>> 1;
    return crc;
  });

  function checksum(bytes) {
    let crc = 0xffffffff;
    for (const byte of bytes) crc = crcTable[(crc ^ byte) & 255] ^ (crc >>> 8);
    return (crc ^ 0xffffffff) >>> 0;
  }

  // An OOXML package is a ZIP archive. PNGs are already compressed.
  function zip(files) {
    const localParts = [];
    const centralParts = [];
    let localLength = 0;
    let centralLength = 0;
    for (const [path, content] of Object.entries(files)) {
      const name = u8.encode(path);
      const bytes = typeof content === "string" ? u8.encode(content) : content;
      const crc = checksum(bytes);
      const local = new DataView(new ArrayBuffer(30));
      local.setUint32(0, 0x04034b50, true);
      local.setUint16(4, 20, true);
      local.setUint16(12, 33, true);
      local.setUint32(14, crc, true);
      local.setUint32(18, bytes.length, true);
      local.setUint32(22, bytes.length, true);
      local.setUint16(26, name.length, true);
      const central = new DataView(new ArrayBuffer(46));
      central.setUint32(0, 0x02014b50, true);
      central.setUint16(4, 20, true);
      central.setUint16(6, 20, true);
      central.setUint16(14, 33, true);
      central.setUint32(16, crc, true);
      central.setUint32(20, bytes.length, true);
      central.setUint32(24, bytes.length, true);
      central.setUint16(28, name.length, true);
      central.setUint32(42, localLength, true);
      localParts.push(local.buffer, name, bytes);
      centralParts.push(central.buffer, name);
      localLength += local.byteLength + name.length + bytes.length;
      centralLength += central.byteLength + name.length;
    }
    const end = new DataView(new ArrayBuffer(22));
    end.setUint32(0, 0x06054b50, true);
    end.setUint16(8, centralParts.length / 2, true);
    end.setUint16(10, centralParts.length / 2, true);
    end.setUint32(12, centralLength, true);
    end.setUint32(16, localLength, true);
    return [...localParts, ...centralParts, end.buffer];
  }

  function download(blob, filename) {
    const url = URL.createObjectURL(blob);
    const anchor = Object.assign(document.createElement("a"), { href: url, download: filename });
    document.body.append(anchor);
    anchor.click();
    anchor.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  return { protocol, download };
})();
