import { render } from 'preact';
import { version } from '../core/index.ts';

// Placeholder page. The site is designed in the next step.
render(<h1>{version}</h1>, document.getElementById('app') as HTMLElement);
