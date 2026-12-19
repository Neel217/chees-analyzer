import { Link } from 'react-router-dom';
import { Icon } from './Icon.jsx';

/** A bulleted list. */
export function Bullets({ items }) {
  return <ul className="bullets">{items.map((t) => <li key={t}>{t}</li>)}</ul>;
}

/** "← back" link used on detail pages. */
export function BackLink({ to, children }) {
  return <Link className="link back" to={to}>← {children}</Link>;
}

export function SpeakButton({ onClick, children = 'Explain aloud' }) {
  return <button className="btn" type="button" onClick={onClick}><Icon name="voice" /> {children}</button>;
}

/** Sub-navigation strip inside a page (e.g. Explorer | Learn). */
export function SubNav({ items }) {
  return (
    <nav className="subnav" aria-label="Sections">
      {items}
    </nav>
  );
}
