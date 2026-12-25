// SPDX-License-Identifier: GPL-3.0-or-later

const REPO = 'https://github.com/AnupKumarJha/lengthboard';

/** Plain links. Nothing is contacted until somebody follows one. */
export const LINKS = {
  source: REPO,
  /** Copied from LICENSE by the build, so that it can be read without a connection. */
  licence: './licence.txt',
  provenance: `${REPO}/blob/main/docs/PROVENANCE.md`,
  limits: `${REPO}/blob/main/docs/LIMITS.md`,
  wrongResult: `${REPO}/issues`,
} as const;

/**
 * Length/height, interobserver technical error of measurement in cm, 21 teams of trainees at 7 sites in Ethiopia:
 * smallest, mean and largest. Moss et al. 2020, Table 2 (CC BY 4.0).
 */
export const TRAINING_STUDY = {
  url: 'https://doi.org/10.1093/cdn/nzaa139',
  least: 0.06,
  mean: 0.59,
  most: 2.98,
} as const;
