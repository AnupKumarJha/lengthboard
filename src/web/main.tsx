import { render } from 'preact';
import { VERSION } from '../core/index.ts';

// Placeholder page. The site is designed in the next step.
render(<h1>{VERSION}</h1>, document.getElementById('app') as HTMLElement);
