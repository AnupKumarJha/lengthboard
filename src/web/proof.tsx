import { render } from 'preact';
import { useState } from 'preact/hooks';
import { groups } from '../proof/checks.ts';
import { runAll, type Summary, summarise } from '../proof/harness.ts';

function Proof() {
  const [s, set] = useState<Summary>();
  return (
    <main>
      <h1>Proof</h1>
      <button type="button" onClick={async () => set(summarise(await runAll(groups, () => {})))}>
        Run
      </button>
      <output>{s ? `${s.match}/${s.total}` : ''}</output>
    </main>
  );
}
render(<Proof />, document.getElementById('app') as HTMLElement);
