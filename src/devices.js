'use strict';
/**
 * Supported screens. `w`/`h` are the physical screen size in PDF points (1/72 inch), portrait; the PDF page gets
 * exactly this size so the tablet shows it full-screen. `ppi` (screen pixels per inch) converts sizes given in pixels. `token` is used in the file name (Planner_YEAR_TOKEN.pdf).
 * To add a device, append a row here: the UI, the preview scaling and the file name pick it up automatically.
 */
const DEVICES = [
  { id: 'supernote-a5x',  brand: 'Supernote',  name: 'A5 X / A6 X2 Nomad (7.8")',  token: 'Supernote_A5X',     w: 337, h: 449, ppi: 300 },
  { id: 'supernote-manta', brand: 'Supernote', name: 'Manta (10.7")',              token: 'Supernote_Manta',   w: 462, h: 616, ppi: 300 },
  { id: 'boox-air',       brand: 'Boox',       name: 'Note Air / Go 10.3 / Tab Ultra (10.3")', token: 'Boox_NoteAir', w: 445, h: 593, ppi: 227 },
  { id: 'boox-max',       brand: 'Boox',       name: 'Note Max / Tab X (13.3")',   token: 'Boox_NoteMax',      w: 575, h: 766, ppi: 300 },
  { id: 'boox-page',      brand: 'Boox',       name: 'Page / Go 7 (7")',           token: 'Boox_Page',         w: 302, h: 403, ppi: 300 },
  { id: 'remarkable-2',   brand: 'reMarkable', name: 'reMarkable 2 (10.3")',       token: 'reMarkable2',       w: 445, h: 593, ppi: 226 },
  { id: 'remarkable-pp',  brand: 'reMarkable', name: 'Paper Pro (11.8")',          token: 'reMarkablePaperPro', w: 510, h: 680, ppi: 229 },
];

/**
 * Toolbar thickness in screen pixels, offered as presets for the empty space. No maker publishes these: they are
 * approximations from template sellers (Supernote: a 8.5 / 10 mm margin; reMarkable: about 120 px), so the user can
 * always enter their own. No figure was found for Boox. `devices` = the models a preset is the default for.
 */
const TOOLBARS = [
  { id: 'supernote-nomad', name: 'Supernote Nomad / A6 X2', px: 100, devices: ['supernote-a5x'] },
  { id: 'supernote-manta', name: 'Supernote Manta', px: 118, devices: ['supernote-manta'] },
  { id: 'remarkable-2', name: 'reMarkable 2', px: 120, devices: ['remarkable-2'] },
  { id: 'remarkable-pp', name: 'reMarkable Paper Pro', px: 120, devices: ['remarkable-pp'] },
];

module.exports = { DEVICES, TOOLBARS };
