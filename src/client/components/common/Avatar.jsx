import { initials } from '../../utils/format.js';

const COLORS = ['teal', 'blue', 'purple', 'amber', 'green', 'navy', 'red', 'orange'];

function colorFor(name = '') {
  let sum = 0;
  for (const char of String(name)) sum += char.charCodeAt(0);
  return COLORS[sum % COLORS.length];
}

export default function Avatar({ name, size = 'medium', className = '' }) {
  return (
    <span
      className={`avatar avatar-${size} avatar-${colorFor(name)} ${className}`.trim()}
      title={name}
      aria-hidden="true"
    >
      {initials(name)}
    </span>
  );
}
