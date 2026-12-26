import { useState } from 'react';
import { ALL_KINDS } from '../../core';
import { Avatar, Button, ConfirmDialog, IconButton, ListRow, ScreenHeader, SegmentedControl, Sheet, Toaster, Toggle, toast } from '../kit';
import { Tile } from '../Tile';

/** Every kit component and tile on one page. */
export function KitPage() {
  const [on, setOn] = useState(true);
  const [speed, setSpeed] = useState('normal');
  const [open, setOpen] = useState<'sheet' | 'dialog' | null>(null);
  return (
    <main className="ui-felt gal-kit">
      <ScreenHeader title="UI kit" onBack={() => (location.search = '')} actions={<IconButton icon="gear" label="Settings" badge={2} />} />
      <div className="gal-row">
        <Button variant="primary" icon="up">Primary</Button>
        <Button>Plain</Button>
        <Button variant="mahjong">Mahjong!</Button>
        <Button variant="quiet">Quiet</Button>
        <Button variant="primary" disabled>Disabled</Button>
      </div>
      <div className="gal-row">
        <Button onClick={() => setOpen('sheet')}>Sheet</Button>
        <Button onClick={() => setOpen('dialog')}>Dialog</Button>
        <Button onClick={() => toast('Ruth called 6 Dot for a pung')}>Toast</Button>
        {['Ann', 'Ruth', 'Marv', 'Bea'].map((name, i) => (
          <Avatar key={name} name={name} chair={i} wind={'ESWN'[i]} />
        ))}
      </div>
      <SegmentedControl label="Speed" value={speed} onChange={setSpeed} options={['slow', 'normal', 'fast'].map((value) => ({ value, label: value }))} />
      <section className="gal-card">
        <Toggle label="Sound" hint="Tiles clack, calls ring" checked={on} onChange={setOn} />
        <ListRow icon="card" title="My cards" hint="3 cards" onClick={() => toast('Tapped')} />
        <ListRow icon="trash" title="Delete" danger onClick={() => setOpen('dialog')} />
      </section>
      <div className="gal-row">
        {(['xs', 'sm', 'md', 'lg'] as const).map((size) => (
          <Tile key={size} kind="8D" size={size} />
        ))}
        <Tile kind="J" selected />
        <Tile kind="RD" highlighted />
        <Tile kind="F" id={138} fresh />
        <Tile kind="W" dimmed />
        <Tile kind={null} />
      </div>
      <div className="gal-row">
        {ALL_KINDS.map((kind) => (
          <Tile key={kind} kind={kind} size="sm" flat />
        ))}
      </div>
      <Sheet open={open === 'sheet'} onClose={() => setOpen(null)} title="A sheet" subtitle="With a subtitle" footer={<Button variant="primary" onClick={() => setOpen(null)}>Done</Button>}>
        <p>Content scrolls, the footer stays.</p>
      </Sheet>
      <ConfirmDialog open={open === 'dialog'} title="Delete this card?" confirmLabel="Delete" tone="mahjong" onCancel={() => setOpen(null)} onConfirm={() => setOpen(null)}>
        <p>You cannot get it back.</p>
      </ConfirmDialog>
      <Toaster />
    </main>
  );
}
