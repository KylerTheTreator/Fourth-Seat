import type { ButtonHTMLAttributes, ReactNode } from 'react';
import { Icon } from './Icon';
import type { IconName } from './Icon';
import './kit.css';

export interface ButtonProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'type'> {
  /**
   * primary: brass, the one main action · mahjong: lacquer red, only for declaring Mahjong and destructive confirms ·
   * plain (default): ivory · quiet: outline on felt
   */
  variant?: 'primary' | 'mahjong' | 'plain' | 'quiet';
  icon?: IconName;
  /** Fill the width of the container. */
  block?: boolean;
  type?: 'button' | 'submit';
  children: ReactNode;
}

const join = (...names: (string | false | undefined)[]) => names.filter(Boolean).join(' ');

/** A slab cut from the same stock as the tiles: face, lip, press. */
export function Button({ variant = 'plain', icon, block, type = 'button', className, children, ...rest }: ButtonProps) {
  return (
    <button type={type} className={join('ui-btn', `is-${variant}`, block && 'is-block', className)} {...rest}>
      {icon && <Icon name={icon} />}
      {children}
    </button>
  );
}

export interface IconButtonProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'type' | 'children'> {
  icon: IconName;
  /** Required: the only name a screen reader gets. */
  label: string;
  /** Small count in the corner. */
  badge?: number;
}

/** Round 44 px icon button. */
export function IconButton({ icon, label, badge, className, ...rest }: IconButtonProps) {
  return (
    <button type="button" className={join('ui-icon-btn', className)} aria-label={label} {...rest}>
      <Icon name={icon} />
      {badge ? <span className="ui-badge">{badge}</span> : null}
    </button>
  );
}
