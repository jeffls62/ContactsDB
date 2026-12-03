import { useCallback, useEffect, useState } from 'react';
import { api } from '../../ui-shared/api';
import { useDataChanged } from '../../ui-shared/dataEvents';
import type { DataProblem } from '../../core/validate';
import { reportError } from '../App';

/**
 * Check Data: every problem in the database, by kind, using the same rules as typing and the import.
 * Click a row to open the contact. Fixed contacts drop off the list.
 */
export function CheckDataScreen({ onOpen }: { onOpen: (contactId: number) => void }) {
  const [groups, setGroups] = useState<{ kind: string; problems: DataProblem[] }[] | null>(null);
  const load = useCallback(() => void api.checkData().then(setGroups).catch(reportError), []);
  useEffect(load, [load]);
  useDataChanged(load);

  if (!groups) return <div className="loading">Checking…</div>;
  const total = groups.reduce((n, g) => n + g.problems.length, 0);
  return (
    <div style={{ maxWidth: 1100 }}>
      <div className="panel">
        <div className="inline" style={{ justifyContent: 'space-between' }}>
          <h3 style={{ margin: 0 }}>{total === 0 ? 'No problems found' : `${total} thing${total === 1 ? '' : 's'} to check`}</h3>
          <button className="btn" onClick={load}>Check Again</button>
        </div>
        <p className="hint">
          The same rules as when typing: email, phone, ZIP and state formats; the same email on two contacts; and, in the states with sales
          territories, a missing county or rep, a county not in the territory list, or a rep that differs from the county's rep (which may be on purpose).
          Click a row to open the contact.
        </p>
      </div>
      {groups.map((g) => (
        <details key={g.kind} className="panel check-group" open={g.problems.length <= 25}>
          <summary>
            {g.kind} <span className="count">({g.problems.length})</span>
          </summary>
          <table className="data" aria-label={g.kind}>
            <thead><tr><th>Contact</th><th>Company</th><th>Problem</th></tr></thead>
            <tbody>
              {g.problems.map((p, i) => (
                <tr key={`${p.contactId}-${i}`} className="clickable" onClick={() => onOpen(p.contactId)} title="Open this contact">
                  <td>{p.name || '(no name)'}</td>
                  <td>{p.company}</td>
                  <td>{p.message}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </details>
      ))}
    </div>
  );
}
