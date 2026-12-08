import { mount } from 'svelte';
import { createBackend } from './lib/backend';
import './styles/theme.css';
import Widget from './widget/Widget.svelte';

// La fenêtre du widget est transparente : seul le panneau arrondi est dessiné.
document.documentElement.style.background = 'transparent';
document.body.style.cssText = 'margin:0;background:transparent;overflow:hidden';

mount(Widget, {
  target: document.getElementById('app')!,
  props: { backend: createBackend() },
});
