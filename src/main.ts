import '@fontsource-variable/overpass/wght.css';
import '@fontsource/syne/500.css';
import '@fontsource/syne/700.css';
import './stil.css';
import { mount } from 'svelte';
import App from './ui/App.svelte';

mount(App, { target: document.getElementById('app')! });
