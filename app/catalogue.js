"use strict";

const LabCatalog = {
  methods: [
    {
      id: "moe",
      name: "Ingénierie métabolique des oligosaccharides",
      short: "MOE / MGE · Glycanes",
      description: "La cellule métabolise un précurseur glucidique modifié et peut incorporer sa fonction réactive dans des glycoconjugués nouvellement synthétisés. Une sonde complémentaire révèle ensuite les glycanes marqués.",
      steps: ["Précurseur glucidique", "Incorporation métabolique", "Révélation par la sonde"],
      reagentLabel: "Précurseur glucidique utilisé",
      refs: [
        { label: "Kufleitner et al., 2023", url: "https://doi.org/10.1039/D2CS00764A" },
        { label: "Campbell et al., 2007", url: "https://doi.org/10.1039/B614939C" },
      ],
    },
    {
      id: "gce",
      name: "Expansion du code génétique",
      short: "GCE · Protéines",
      description: "Un système de traduction adapté permet d’incorporer un acide aminé non canonique à un site défini. L’acide aminé peut porter un fluorophore ou une fonction à révéler par conjugaison.",
      steps: ["Acide aminé non canonique", "Incorporation à un site défini", "Fluorescence directe ou ligature"],
      reagentLabel: "Acide aminé non canonique utilisé",
      refs: [
        { label: "Shandell et al., 2021", url: "https://doi.org/10.1021/acs.biochem.1c00286" },
        { label: "Costello et al., 2024", url: "https://doi.org/10.1021/acs.chemrev.4c00275" },
      ],
    },
    {
      id: "seel",
      name: "Marquage exoenzymatique sélectif",
      short: "SEEL · Glycanes de surface",
      description: "Une glycosyltransférase ajoutée de l’extérieur transfère un sucre modifié d’un donneur nucléotidique à un glycane de surface accessible. Selon le donneur, le marquage est direct ou suivi d’une ligature.",
      steps: ["Sucre donneur et enzyme", "Transfert sur le glycane", "Fluorescence directe ou ligature"],
      reagentLabel: "Glycosyltransférase et sucre donneur",
      refs: [
        { label: "Schmaltz et al., 2011", url: "https://doi.org/10.1021/cr200113w" },
        { label: "Sun et al., 2016", url: "https://doi.org/10.1021/jacs.6b04049" },
      ],
    },
  ],
  reactions: [
    {
      id: "cuaac",
      name: "CuAAC",
      short: "Azoture + alcyne terminal",
      title: "Cycloaddition azoture–alcyne catalysée par le cuivre",
      description: "Le cuivre(I) favorise la formation d’un 1,2,3-triazole 1,4-disubstitué. Tenez compte de la sensibilité de l’échantillon au système catalytique.",
      partners: [
        { name: "Azoture", formula: "R¹–N₃" },
        { name: "Alcyne terminal", formula: "HC≡C–R²" },
      ],
      arrow: "Cu(I)",
      product: { name: "Triazole", formula: "1,4-disubstitué" },
      refs: [
        { label: "Tornøe et al., 2002", url: "https://doi.org/10.1021/jo011148j" },
        { label: "Rostovtsev et al., 2002", url: "https://pubmed.ncbi.nlm.nih.gov/12203546/" },
      ],
    },
    {
      id: "spaac",
      name: "SPAAC",
      short: "Azoture + cyclooctyne contraint",
      title: "Cycloaddition azoture–alcyne promue par la contrainte",
      description: "La contrainte du cycle active l’alcyne. L’azoture et le cyclooctyne se couplent pour former un triazole fusionné.",
      partners: [
        { name: "Azoture", formula: "R¹–N₃" },
        { name: "Cyclooctyne", formula: "Alcyne cyclique contraint, p. ex. DBCO" },
      ],
      arrow: "Sans cuivre",
      product: { name: "Triazole fusionné", formula: "Conjugué cible–sonde" },
      refs: [{ label: "Agard et al., 2004", url: "https://doi.org/10.1021/ja044996f" }],
    },
    {
      id: "iedda",
      name: "IEDDA",
      short: "Tétrazine + diénophile contraint",
      title: "Diels–Alder à demande électronique inverse",
      description: "Dans l’exemple avec le trans-cyclooctène, la tétrazine réagit avec la double liaison contrainte. Le couplage libère du diazote et donne un adduit de type dihydropyridazine.",
      partners: [
        { name: "Tétrazine", formula: "Diène" },
        { name: "Diénophile contraint", formula: "P. ex. trans-cyclooctène (TCO)" },
      ],
      arrow: "Libération de N₂",
      product: { name: "Dihydropyridazine", formula: "Adduit avec le TCO" },
      refs: [{ label: "Blackman et al., 2008", url: "https://doi.org/10.1021/ja8053805" }],
    },
    {
      id: "maleimide",
      name: "Cystéine–maléimide",
      short: "Addition d’un thiol",
      title: "Addition de Michael d’un thiol sur un maléimide",
      description: "Le thiol accessible de la cystéine s’additionne sur la double liaison du maléimide. Le soufre de la cystéine forme une liaison thioéther dans l’adduit.",
      partners: [
        { name: "Thiol de cystéine", formula: "Cystéine–SH" },
        { name: "Maléimide", formula: "Sonde à double liaison activée" },
      ],
      arrow: "Addition",
      product: { name: "Thiosuccinimide", formula: "Liaison C–S" },
      refs: [{ label: "Smith et al., 2015", url: "https://doi.org/10.1039/C5OB01205H" }],
    },
    {
      id: "direct",
      name: "Marquage direct",
      short: "Fluorophore déjà porté par le réactif",
      title: "Incorporation directe du marqueur",
      description: "Utilisez cette option lorsque le réactif introduit à l’étape de marquage porte déjà le fluorophore.",
      partners: [],
      arrow: "",
      product: { name: "Cible fluorescente" },
      refs: [],
    },
  ],
  // Click cell calculator.xlsx, Feuil1, input columns D–G in rows 5, 6 and 8.
  copperReagents: [
    { name: "Sulfate de cuivre(II) pentahydraté", aliases: ["CuSO4·5H2O", "CuSO4 - 5H2O"], mm: "249.7", stock: "1", stockUnit: "mg/mL", target: "150", targetUnit: "µM" },
    { name: "Ligand du cuivre (BTTAA)", formerName: "Ligand du cuivre (p. ex. BTTAA)", aliases: ["BTTAA"], mm: "430.2", stock: "10", stockUnit: "mg/mL", target: "300", targetUnit: "µM" },
    { name: "Ascorbate de sodium", mm: "198.11", stock: "10", stockUnit: "mg/mL", target: "2.5", targetUnit: "mM" },
  ],
};
