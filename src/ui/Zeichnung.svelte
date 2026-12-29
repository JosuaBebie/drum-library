<script lang="ts">
  import { GLYPHEN } from '../lib/glyphen.ts';
  import type { Element } from '../lib/notenbild.ts';

  let { elemente, klasse = () => undefined }: { elemente: Element[]; klasse?: (el: Element) => string | undefined } = $props();
  const E = 10; // Einheiten pro Zwischenraum, wie in glyphen.ts
  const ANKER = { links: 'start', mitte: 'middle', rechts: 'end' } as const;
</script>

{#each elemente as el}
  {#if el.art === 'glyph'}
    <path d={GLYPHEN[el.glyph].pfad} transform="translate({el.x * E} {el.y * E}){el.skala ? ` scale(${el.skala})` : ''}" class={klasse(el)} />
  {:else if el.art === 'linie'}
    <line x1={el.x1 * E} y1={el.y1 * E} x2={el.x2 * E} y2={el.y2 * E} stroke-width={el.dicke * E} class={klasse(el)} />
  {:else if el.art === 'flaeche'}
    <rect x={el.x * E} y={el.y * E} width={el.b * E} height={el.h * E} />
  {:else if el.art === 'strich'}
    <path d={el.pfad} transform="translate({el.x * E} {el.y * E})" stroke-width={el.dicke * E} class={['strich', klasse(el)]} />
  {:else if el.art === 'text'}
    <text x={el.x * E} y={el.y * E} font-size={el.groesse * E} font-weight={el.fett ? 700 : 400} text-anchor={ANKER[el.anker]} class={klasse(el)}>{el.text}</text>
  {:else}
    <circle cx={el.x * E} cy={el.y * E} r={el.r * E} class={['ring', klasse(el)]} />
  {/if}
{/each}

<style>
  line, .ring { stroke: currentColor; }
  .ring { fill: none; stroke-width: 1.4; }
  .gabel { cursor: pointer; }
  text { fill: currentColor; stroke: none; pointer-events: none; }
  .treffer { color: var(--position); }
  .markiert { color: var(--rot); }
  .blass { color: var(--grau); opacity: 0.75; }
  .hier { color: var(--position); opacity: 1; font-weight: 700; }
  path.treffer, path.markiert { fill: currentColor; }
  path.strich { fill: none; stroke: currentColor; }
</style>
