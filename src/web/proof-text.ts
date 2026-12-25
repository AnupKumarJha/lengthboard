// SPDX-License-Identifier: GPL-3.0-or-later
/** Words of the Proof page around the 114 checks: groups in French, the recorded comparisons, and the thin spots. */

import { fmtNum, type Lang } from '../i18n/index.ts';
import { wholeSets } from '../proof/checks.ts';

/** The claims themselves stay in English. Each group gets a French title and a summary of what its checks establish. */
export const GROUPS_FR: Record<string, { title: string; about: string }> = {
  zscores: {
    title: 'Z-scores et tables OMS',
    about:
      "Calcul du score d'un enfant : tables OMS, passage couché-debout (0,7 cm), limites d'âge à 731 jours et 60 mois, queues au-delà de ±3. Les valeurs attendues viennent des tests publiés par l'OMS et de ses tables imprimées.",
  },
  columns: {
    title: "Colonnes entières d'autres programmes",
    about:
      "Des colonnes complètes de scores sont comparées à celles de Kaboul, aux jeux du paquet mwana et au paquet R anthro de l'OMS sur 2 000 enfants inventés. Le seul écart expliqué (c02) montre l'effet du choix de la table à 87 cm plutôt qu'à 85 cm.",
  },
  digits: {
    title: 'Derniers chiffres, forme et équilibre',
    about:
      'Score de préférence des chiffres, asymétrie, aplatissement, rapport garçons-filles et rapport des âges, comparés au paquet nipnTK et aux exemples imprimés du guide SMART.',
  },
  limits: {
    title: 'Limites, points et niveaux de gravité',
    about:
      'Nombre de valeurs hors des limites fixes et des limites autour de la moyenne, points de plausibilité, effectifs dans les queues et niveaux de santé publique.',
  },
  ratios: {
    title: 'Part des cas sévères parmi les émaciés',
    about:
      "Douze cases du tableau du guide SMART qui relie la moyenne et la dispersion au rapport entre l'émaciation globale et l'émaciation sévère.",
  },
  rates: {
    title: 'Taux, intervalles en grappes et quantiles',
    about:
      'Prévalence ajustée au plan de sondage, intervalles linéaire et logit, effet de grappe et quantiles des lois de Student et du khi-deux.',
  },
  samplesize: {
    title: "Taille de l'échantillon",
    about:
      'Tous les exemples chiffrés du manuel ENA : enquête en grappes, petit camp, mortalité et nombre de ménages.',
  },
};

export function setRows(lang: Lang): { id: string; what: string; result: string }[] {
  const s = wholeSets.sets;
  const n = (x: number) => new Intl.NumberFormat(lang === 'fr' ? 'fr-FR' : 'en-US').format(x);
  const tiny = (x: number | string) => (lang === 'fr' ? String(x).replace('.', ',') : String(x));
  const two = (x: number) => fmtNum(x, lang, 2);
  return lang === 'fr'
    ? [
        {
          id: 'set1',
          what: 'Z-scores officiels (498 enfants, 5 indices)',
          result: `${n(s.set1.equal)} sur ${n(s.set1.compared)} égaux ; ${s.set1.over60Excluded} enfants de 60 mois ou plus exclus`,
        },
        {
          id: 'set2',
          what: 'Prévalences officielles (21 groupes × 4 indices × 6 seuils × 5 statistiques)',
          result: `${n(s.set2.equal)} sur ${n(s.set2.compared)} à ${tiny(s.set2.maxDiff)} près ; degrés de liberté ${s.set2.dfMatched} sur ${s.set2.dfTotal}`,
        },
        {
          id: 'set3',
          what: 'Enquête nationale pondérée en grappes (mwana anthro.02, 315 grappes)',
          result: `MAG ${s.set3.gamCases}, MAS ${s.set3.samCases}, MAM ${s.set3.mamCases} : tout est égal à une décimale`,
        },
        {
          id: 'set4',
          what: 'Plus grande province de anthro.02 (Nampula)',
          result: `${s.set4.cases} cas, taux et intervalle égaux ; effet de grappe ${two(s.set4.deffOurs)} contre ${two(s.set4.deffPublished)} imprimé`,
        },
        {
          id: 'set5',
          what: 'Tables OMS imprimées poids-longueur et poids-taille',
          result: `${n(s.set5.equal)} cases sur ${n(s.set5.compared)} égales à 0,05 kg près`,
        },
        {
          id: 'set6',
          what: 'Tables OMS imprimées selon l’âge',
          result: `${n(s.set6.equal)} sur ${n(s.set6.compared)} égales ; ${s.set6.differByPointOne} diffèrent de 0,1 (mois exacts ou jours entiers)`,
        },
        {
          id: 'set7',
          what: '30 000 enfants tirés au hasard, comparés au paquet R anthro 1.1.0 (WebAssembly)',
          result: `${n(s.set7.equal)} scores sur ${n(s.set7.compared)} égaux`,
        },
        {
          id: 'set8',
          what: '200 enquêtes stratifiées en grappes tirées au hasard × 3 domaines, comparées au paquet R survey 4.5',
          result: `${n(s.set8.compared)} estimations : taux, erreur et effet de grappe à ${tiny(s.set8.maxRateSeDeffDiff)} près ; intervalles à ${tiny(s.set8.maxIntervalDiff)} près`,
        },
        {
          id: 'set9',
          what: '60 échantillons tirés au hasard, comparés au paquet R nipnTK 0.2.2',
          result: `${s.set9.compared} sur 60 : scores des chiffres égaux ; asymétrie et aplatissement à ${tiny(s.set9.maxShapeDiff)} près`,
        },
      ]
    : [
        {
          id: 'set1',
          what: 'Official z-scores (498 children, 5 indices)',
          result: `${n(s.set1.equal)} of ${n(s.set1.compared)} equal; ${s.set1.over60Excluded} children aged 60 months or more left out`,
        },
        {
          id: 'set2',
          what: 'Official prevalence (21 groups × 4 indices × 6 cuts × 5 statistics)',
          result: `${n(s.set2.equal)} of ${n(s.set2.compared)} within ${s.set2.maxDiff}; degrees of freedom ${s.set2.dfMatched} of ${s.set2.dfTotal}`,
        },
        {
          id: 'set3',
          what: 'National weighted cluster survey (mwana anthro.02, 315 clusters)',
          result: `GAM ${s.set3.gamCases}, SAM ${s.set3.samCases}, MAM ${s.set3.mamCases}: all equal at one decimal`,
        },
        {
          id: 'set4',
          what: 'Largest province of anthro.02 (Nampula)',
          result: `${s.set4.cases} cases, rate and range equal; design effect ${two(s.set4.deffOurs)} against ${two(s.set4.deffPublished)} printed`,
        },
        {
          id: 'set5',
          what: 'WHO printed weight-for-length and weight-for-height tables',
          result: `${n(s.set5.equal)} of ${n(s.set5.compared)} cells equal within 0.05 kg`,
        },
        {
          id: 'set6',
          what: 'WHO printed age-based tables',
          result: `${n(s.set6.equal)} of ${n(s.set6.compared)} equal; ${s.set6.differByPointOne} differ by 0.1 (exact months or whole days)`,
        },
        {
          id: 'set7',
          what: '30,000 random children against R anthro 1.1.0 (WebAssembly)',
          result: `${n(s.set7.equal)} of ${n(s.set7.compared)} scores equal`,
        },
        {
          id: 'set8',
          what: '200 random stratified cluster surveys × 3 domains against R survey 4.5',
          result: `${n(s.set8.compared)} estimates: rate, error and design effect within ${s.set8.maxRateSeDeffDiff}; ranges within ${s.set8.maxIntervalDiff}`,
        },
        {
          id: 'set9',
          what: '60 random samples against R nipnTK 0.2.2',
          result: `${s.set9.compared} of 60: digit scores equal; skewness and kurtosis within ${s.set9.maxShapeDiff}`,
        },
      ];
}

export const THIN: Record<Lang, readonly string[]> = {
  en: [
    'The SMART guide demonstration survey exists only as printed numbers; its raw file is not public.',
    "ENA's exact skewness and kurtosis estimator, and what it does with an index of dispersion below 1, are undocumented.",
    'The 33-cluster count behind checks l17–l18 is inferred from the six printed pairs of dispersion and p value.',
    'The WHO/UNICEF 2019 report was implemented from its summary annex in the WHO Anthro Survey Analyser quick guide.',
    'The guard for swapped sexes (evidence above 0.5, at least 150 children) has no independent accuracy estimate. Check the original coding.',
    'The Tonight rule with Holm’s adjustment is ours; its error rates come from simulation, not field use.',
    'The limits that turn a typing slip into a missing value, and the 5% above which a column stops, are ours.',
    'No nutrition epidemiologist has reviewed this codebase yet.',
  ],
  fr: [
    "L'enquête de démonstration du guide SMART n'existe qu'en chiffres imprimés ; son fichier brut n'est pas public.",
    "L'estimateur exact d'ENA pour l'asymétrie et l'aplatissement, et son traitement d'un indice de dispersion inférieur à 1, ne sont pas documentés.",
    'Le nombre de 33 grappes des contrôles l17–l18 est déduit des six couples imprimés (dispersion et valeur p).',
    "Le rapport OMS/UNICEF de 2019 a été suivi d'après son résumé en annexe du guide rapide du WHO Anthro Survey Analyser.",
    "La question sur les sexes inversés (indice supérieur à 0,5, au moins 150 enfants) n'a pas d'estimation indépendante de fiabilité. Vérifiez le codage d'origine.",
    "La règle de la vue Ce soir, avec l'ajustement de Holm, est la nôtre ; ses taux d'erreur viennent de simulations, pas du terrain.",
    'Les limites qui transforment une faute de frappe en valeur manquante, et les 5 % au-delà desquels une colonne bloque, sont les nôtres.',
    "Aucun épidémiologiste de la nutrition n'a encore relu ce code.",
  ],
};
