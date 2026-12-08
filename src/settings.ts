import { mount } from 'svelte';
import { createBackend } from './lib/backend';
import Settings from './settings/Settings.svelte';
import './styles/theme.css';

mount(Settings, {
  target: document.getElementById('app')!,
  props: { backend: createBackend() },
});
