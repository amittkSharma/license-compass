interface Heuristic {
  id: string;
  test: (text: string) => boolean;
}

const GNU_TITLE = /gnu (affero |lesser |library )?general public license/i;
const GNU_IDS: Record<string, string> = {
  '3': 'GPL-3.0',
  '2': 'GPL-2.0',
  'affero 3': 'AGPL-3.0',
  'lesser 3': 'LGPL-3.0',
  'lesser 2.1': 'LGPL-2.1',
  'library 2': 'LGPL-2.0',
};

/**
 * Every GNU license names the others further down (the GPL-3.0 text ends by recommending the LGPL), so the
 * family comes from the first title in the text and the version from the first "version" after it.
 */
function gnuLicense(text: string): string | undefined {
  const title = GNU_TITLE.exec(text);
  if (!title) return undefined;
  const version = /version (\d(?:\.\d)?)/i.exec(text.slice(title.index))?.[1];
  const family = title[1]?.trim().toLowerCase();
  return GNU_IDS[family ? `${family} ${version}` : `${version}`];
}

// The first match wins.
const HEURISTICS: Heuristic[] = [
  {
    id: 'MIT',
    test: (t) =>
      /\bmit license\b/i.test(t) || /permission is hereby granted, free of charge/i.test(t),
  },
  {
    id: 'Apache-2.0',
    test: (t) => /apache license/i.test(t) && /version 2\.0/i.test(t),
  },
  {
    id: 'ISC',
    test: (t) => /permission to use, copy, modify, and\/or distribute this software/i.test(t),
  },
  {
    id: 'BSD-3-Clause',
    test: (t) =>
      /redistribution and use in source and binary forms/i.test(t) && /neither the name/i.test(t),
  },
  {
    id: 'BSD-2-Clause',
    test: (t) =>
      /redistribution and use in source and binary forms/i.test(t) && !/neither the name/i.test(t),
  },
  {
    id: 'MPL-2.0',
    test: (t) => /mozilla public license/i.test(t) && /2\.0/.test(t),
  },
  {
    id: 'Unlicense',
    test: (t) => /this is free and unencumbered software released into the public domain/i.test(t),
  },
];

/**
 * A guess at the SPDX id of a license text, or `Unknown License`. It looks for telling phrases only, so
 * verify it before a compliance decision rests on it.
 */
export function guessLicenseIdFromText(text: string): string {
  for (const heuristic of HEURISTICS) {
    if (heuristic.test(text)) return heuristic.id;
  }
  return gnuLicense(text) ?? 'Unknown License';
}
