/** Building blocks of the shell's screens that the UI kit does not have (yet): panels, fields and links that look like kit controls. */
import type { ComponentProps, ReactNode } from 'react';
import { Icon } from '../../ui/kit';
import type { IconName } from '../../ui/kit';

/** A titled group: the title lies on the felt, the content on a sheet of ivory paper. */
export function Section({ title, note, children }: { title: string; note?: ReactNode; children: ReactNode }) {
  return (
    <section className="app-section">
      <h2>{title}</h2>
      <div className="app-panel">{children}</div>
      {note && <p className="app-note">{note}</p>}
    </section>
  );
}

/** A labelled text box. */
export function TextField({ label, className, ...input }: { label: string } & ComponentProps<'input'>) {
  return (
    <label className="app-field">
      <span>{label}</span>
      <input className={className ? `app-input ${className}` : 'app-input'} {...input} />
    </label>
  );
}

/** A labelled drop-down; `children` are the options. */
export function SelectField({ label, icon, children, ...select }: { label: string; icon?: IconName } & ComponentProps<'select'>) {
  return (
    <label className="app-field">
      <span>{label}</span>
      <span className={icon ? 'app-select has-icon' : 'app-select'}>
        {icon && <Icon name={icon} />}
        <select className="app-input" {...select}>
          {children}
        </select>
        <Icon name="chevron" className="app-select-go" />
      </span>
    </label>
  );
}

interface LinkButtonProps {
  href: string;
  variant?: 'primary' | 'plain' | 'quiet';
  icon?: IconName;
  children: ReactNode;
}

/** A link that looks like the kit's Button. */
export function LinkButton({ href, variant = 'plain', icon, children }: LinkButtonProps) {
  return (
    <a className={`ui-btn is-${variant}`} href={href}>
      {icon && <Icon name={icon} />}
      {children}
    </a>
  );
}

/** A link that looks like the kit's ListRow. */
export function LinkRow({ href, icon, title, hint }: { href: string; icon?: IconName; title: ReactNode; hint?: ReactNode }) {
  return (
    <a className="ui-row" href={href}>
      {icon && <Icon name={icon} />}
      <span className="ui-row-text">
        <b>{title}</b>
        {hint && <small>{hint}</small>}
      </span>
      <Icon name="chevron" className="ui-row-go" />
    </a>
  );
}
