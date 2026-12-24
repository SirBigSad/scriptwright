// The words of a guide on the screen: names of real buttons, keys and menu rows look like what they name.
import { profileOf } from '../model/formats';
import type { FormatId, PrintedType } from '../model/formats';
import { bits } from './index';

export function Words({ text, format }: { text: string; format: FormatId }) {
  const P = profileOf(format);
  return <>{bits(text).map((b, k) => {
    if (b.k === 'text') return b.t;
    if (b.k === 'strong') return <b key={k}>{b.t}</b>;
    if (b.k === 'typed') return <code key={k}>{b.t}</code>;
    if (b.k === 'key') return <kbd key={k}>{b.t}</kbd>;
    if (b.k === 'line') return <span key={k} className="g-btn" data-line={b.t}>{P.el[b.t as PrintedType].short}</span>;
    if (b.k === 'menu') return <b key={k} className="g-name" data-menu={b.t}>{b.t}</b>;
    if (b.k === 'in') return <b key={k} className="g-name" data-in={`${b.sheet}/${b.act}`}>{b.t}</b>;
    return <span key={k} className="g-btn" data-top={b.act}>{b.t}</span>;
  })}</>;
}
