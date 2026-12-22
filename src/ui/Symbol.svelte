<script lang="ts">
  import { GLYPHEN, type Glyph } from '../lib/glyphen.ts';
  let { glyph, hoehe = 26, box = '-3 -42 30 50' }: { glyph: Glyph; hoehe?: number; box?: string } = $props();
</script>

<svg viewBox={box} height={hoehe} aria-hidden="true"><path d={GLYPHEN[glyph].pfad} fill="currentColor" /></svg>
