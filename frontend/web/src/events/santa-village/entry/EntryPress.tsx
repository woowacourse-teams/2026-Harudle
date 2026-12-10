import type { ReactNode } from 'react';
import { Link } from 'react-router';
import type { EntryTarget } from './entry';

interface EntryPressProps {
  readonly target: EntryTarget | null;
  readonly onInstall: () => void;
  readonly className?: string;
  readonly children: ReactNode;
}

// 내 마을을 확인하는 동안에는 누를 곳을 막아 둔다.
const EntryPress = ({
  target,
  onInstall,
  className,
  children,
}: EntryPressProps) =>
  target?.kind === 'link' ? (
    <Link to={target.to} className={className}>
      {children}
    </Link>
  ) : (
    <button
      type="button"
      className={className}
      disabled={!target}
      onClick={onInstall}
    >
      {children}
    </button>
  );

export default EntryPress;
