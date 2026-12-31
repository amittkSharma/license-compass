import { describe, expect, it } from 'vitest';
import { guessLicenseIdFromText } from '../../../../src/core/notices/adapters/licenseTextHeuristics';

describe('guessLicenseIdFromText', () => {
  it.each([
    ['MIT License\n\nPermission is hereby granted, free of charge...', 'MIT'],
    ['Apache License\nVersion 2.0, January 2004', 'Apache-2.0'],
    ['Permission to use, copy, modify, and/or distribute this software...', 'ISC'],
    ['Redistribution and use in source and binary forms... neither the name of...', 'BSD-3-Clause'],
    ['Redistribution and use in source and binary forms...', 'BSD-2-Clause'],
    ['GNU GENERAL PUBLIC LICENSE\nVersion 3, 29 June 2007', 'GPL-3.0'],
    ['GNU GENERAL PUBLIC LICENSE\nVersion 2, June 1991', 'GPL-2.0'],
    [
      'GNU LESSER GENERAL PUBLIC LICENSE\nVersion 3, 29 June 2007\n\nThis version of the GNU Lesser General Public License incorporates the terms and conditions of version 3 of the GNU General Public License',
      'LGPL-3.0',
    ],
    [
      'GNU LESSER GENERAL PUBLIC LICENSE\nVersion 2.1, February 1999\n\n[This is the first released version of the Lesser GPL. It also counts as the successor of the GNU Library Public License, version 2, hence the version number 2.1.] ... the GNU General Public License',
      'LGPL-2.1',
    ],
    [
      'GNU LIBRARY GENERAL PUBLIC LICENSE\nVersion 2, June 1991\n\n... the ordinary GNU General Public License',
      'LGPL-2.0',
    ],
    [
      'GNU AFFERO GENERAL PUBLIC LICENSE\nVersion 3, 19 November 2007\n\n... combine any covered work with a work licensed under version 3 of the GNU General Public License',
      'AGPL-3.0',
    ],
    [
      'GNU GENERAL PUBLIC LICENSE\nVersion 3, 29 June 2007\n\n... If this is what you want to do, use the GNU Lesser General Public License instead of this License.',
      'GPL-3.0',
    ],
    [
      'Mozilla Public License Version 2.0\n\n1.12. "Secondary License" means either the GNU General Public License, Version 2.0, the GNU Lesser General Public License, Version 2.1',
      'MPL-2.0',
    ],
    ['This is free and unencumbered software released into the public domain.', 'Unlicense'],
    ['Some entirely made-up license body nobody has seen before.', 'Unknown License'],
  ])('classifies %#', (text, expected) => {
    expect(guessLicenseIdFromText(text)).toBe(expected);
  });
});
