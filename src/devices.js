'use strict';
/**
 * Supported screens. `w`/`h` are the physical screen size in PDF points (1/72 inch), portrait; the PDF page gets
 * exactly this size so the tablet shows it full-screen. `token` is used in the file name (Planner_YEAR_TOKEN.pdf).
 * To add a device, append a row here: the UI, the preview scaling and the file name pick it up automatically.
 */
const DEVICES = [
  { id: 'supernote-a5x',  brand: 'Supernote',  name: 'A5 X / A6 X2 Nomad (7.8")',  token: 'Supernote_A5X',     w: 337, h: 449 },
  { id: 'supernote-manta', brand: 'Supernote', name: 'Manta (10.7")',              token: 'Supernote_Manta',   w: 462, h: 616 },
  { id: 'boox-air',       brand: 'Boox',       name: 'Note Air / Go 10.3 / Tab Ultra (10.3")', token: 'Boox_NoteAir', w: 445, h: 593 },
  { id: 'boox-max',       brand: 'Boox',       name: 'Note Max / Tab X (13.3")',   token: 'Boox_NoteMax',      w: 575, h: 766 },
  { id: 'boox-page',      brand: 'Boox',       name: 'Page / Go 7 (7")',           token: 'Boox_Page',         w: 302, h: 403 },
  { id: 'remarkable-2',   brand: 'reMarkable', name: 'reMarkable 2 (10.3")',       token: 'reMarkable2',       w: 445, h: 593 },
  { id: 'remarkable-pp',  brand: 'reMarkable', name: 'Paper Pro (11.8")',          token: 'reMarkablePaperPro', w: 510, h: 680 },
];

module.exports = { DEVICES };
