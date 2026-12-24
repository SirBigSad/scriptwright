// The game's own files: the recording script, the list of every line, Ink and Yarn. The makers of
// them are fetched only when one is asked for.
import { closeSheet, editor, loadPdfFonts, safeName, saveNow, toast } from '../ui/actions';
import { app } from '../ui/state';
import { platform } from '../platform';

export type GameFile = 'voice-pdf' | 'voice-docx' | 'xlsx' | 'csv' | 'ink' | 'yarn';
const WORD = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', EXCEL = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
const SAID: Record<GameFile, string> = { 'voice-pdf': 'Recording script saved.', 'voice-docx': 'Recording script saved.', xlsx: 'List of lines saved.', csv: 'List of lines saved.', ink: 'Ink file saved.', yarn: 'Yarn file saved.' };
export async function exportGame(kind: GameFile): Promise<void> {
  await saveNow();
  const s = app.getState().script;
  if (!s) return;
  const blocks = editor.getBlocks(), name = safeName(s.title);
  let more = '';
  try {
    let r: Awaited<ReturnType<ReturnType<typeof platform>['saveFile']>>;
    if (kind === 'ink') r = await platform().saveFile(`${name}.ink`, 'text/plain', (await import('./ink')).writeInk(s.title, blocks, s.game));
    else if (kind === 'yarn') r = await platform().saveFile(`${name}.yarn`, 'text/plain', (await import('./yarn')).writeYarn(s.title, blocks, s.game));
    else {
      const { cutLines, lineRows, linesCsv, linesXlsx, parts } = await import('./lines'), rows = lineRows(blocks, s.game);
      if (!rows.length) { toast('There are no lines yet.'); return; }
      if (kind === 'csv') r = await platform().saveFile(`${name} lines.csv`, 'text/csv', linesCsv(rows));
      else if (kind === 'xlsx') {
        const n = cutLines(rows);
        if (n) more = ` ${n} ${n === 1 ? 'line is' : 'lines are'} longer than an Excel cell can hold and ${n === 1 ? 'was' : 'were'} cut there. The CSV file has every word.`;
        r = await platform().saveBytes(`${name} lines.xlsx`, EXCEL, linesXlsx(s.title, rows));
      } else {
        const list = parts(rows);
        if (!list.length) { toast('Nobody says anything yet, so there is nothing to record.'); return; }
        const { voiceDocx, voicePdf } = await import('./voice');
        if (kind === 'voice-pdf') {
          const { bytes, odd } = await voicePdf(s.title, list, await loadPdfFonts(), s.paper);
          if (odd) more = ` ${odd} ${odd === 1 ? 'letter has' : 'letters have'} no shape in the app’s font and ${odd === 1 ? 'is' : 'are'} printed as “?”.`;
          r = await platform().saveBytes(`${name} recording script.pdf`, 'application/pdf', bytes);
        } else r = await platform().saveBytes(`${name} recording script.docx`, WORD, voiceDocx(s.title, list, s.paper));
      }
    }
    if (r === 'saved' || (more && r !== 'cancelled')) toast(`${SAID[kind]}${more}`);
    if (r !== 'cancelled') { closeSheet(); platform().buzz('confirm'); }
  } catch (e) { console.error(e); toast('The file could not be made.'); }
}
