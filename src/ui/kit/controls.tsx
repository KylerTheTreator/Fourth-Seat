import { useId } from 'react';
import type { ReactNode } from 'react';
import { IconButton } from './Button';
import { Icon } from './Icon';
import type { IconName } from './Icon';
import './kit.css';

export interface SegmentedControlProps<T extends string | number> {
  /** Accessible name of the group. */
  label: string;
  options: readonly { value: T; label: ReactNode; disabled?: boolean }[];
  value: T;
  onChange: (value: T) => void;
  className?: string;
}

/** Two to five short, mutually exclusive choices. */
export function SegmentedControl<T extends string | number>(props: SegmentedControlProps<T>) {
  const { label, options, value, onChange, className } = props;
  const name = useId();
  return (
    <div className={className ? `ui-seg ${className}` : 'ui-seg'} role="radiogroup" aria-label={label}>
      {options.map((option) => (
        <label key={option.value} className={option.value === value ? 'is-on' : undefined}>
          <input
            type="radio"
            className="ui-sr"
            name={name}
            checked={option.value === value}
            disabled={option.disabled}
            onChange={() => onChange(option.value)}
          />
          {option.label}
        </label>
      ))}
    </div>
  );
}

export interface ToggleProps {
  label: ReactNode;
  /** One line under the label. */
  hint?: ReactNode;
  checked: boolean;
  onChange: (checked: boolean) => void;
  disabled?: boolean;
}

/** A settings row with a switch; the whole row is the touch target. */
export function Toggle({ label, hint, checked, onChange, disabled }: ToggleProps) {
  return (
    <label className="ui-row">
      <span className="ui-row-text">
        <b>{label}</b>
        {hint && <small>{hint}</small>}
      </span>
      <input
        type="checkbox"
        role="switch"
        className="ui-switch"
        checked={checked}
        disabled={disabled}
        onChange={(event) => onChange(event.target.checked)}
      />
    </label>
  );
}

export interface ListRowProps {
  title: ReactNode;
  hint?: ReactNode;
  icon?: IconName;
  /** Right side: a value, a badge, a control. */
  trailing?: ReactNode;
  /** Makes the row a button, with a chevron unless `trailing` is set. */
  onClick?: () => void;
  /** Red text, for deleting and leaving. */
  danger?: boolean;
  disabled?: boolean;
}

/** One line in a list or menu, at least 52 px high. */
export function ListRow({ title, hint, icon, trailing, onClick, danger, disabled }: ListRowProps) {
  const content = (
    <>
      {icon && <Icon name={icon} />}
      <span className="ui-row-text">
        <b>{title}</b>
        {hint && <small>{hint}</small>}
      </span>
      {trailing ?? (onClick && <Icon name="chevron" className="ui-row-go" />)}
    </>
  );
  const className = danger ? 'ui-row is-danger' : 'ui-row';
  return onClick ? (
    <button type="button" className={className} onClick={onClick} disabled={disabled}>
      {content}
    </button>
  ) : (
    <div className={className}>{content}</div>
  );
}

export interface ScreenHeaderProps {
  title: string;
  onBack?: () => void;
  /** Buttons on the right. */
  actions?: ReactNode;
}

/** Title bar of a full screen; includes the top safe area. */
export function ScreenHeader({ title, onBack, actions }: ScreenHeaderProps) {
  return (
    <header className="ui-screen-head">
      {onBack && <IconButton icon="back" label="Back" onClick={onBack} />}
      <h1>{title}</h1>
      {actions}
    </header>
  );
}

export interface AvatarProps {
  name: string;
  /** Emoji or up to two characters; default: the first letter of the name. */
  avatar?: string;
  /** PlayerIndex: picks the chair colour. */
  chair: number;
  /** Seat wind letter in the corner. */
  wind?: string;
}

/** Round counter with a player's initial and wind. */
export function Avatar({ name, avatar, chair, wind }: AvatarProps) {
  const custom = avatar && [...avatar].length <= 2 ? avatar : undefined;
  return (
    <span className="ui-avatar" style={{ background: `var(--who-${chair % 4})` }} aria-hidden="true">
      {custom ?? ([...name.trim()][0] ?? '?').toUpperCase()}
      {wind && <i>{wind}</i>}
    </span>
  );
}
