import type { Theme } from '@astryxdesign/core/theme';
import type { ComponentProps } from 'react';

type AstryxTheme = ComponentProps<typeof Theme>['theme'];

declare module './astryx-themes.js' {
  export const themes: { paypers: AstryxTheme };
  export const defaultThemeSlug: 'paypers';
  export const themeModes: Record<'paypers', ComponentProps<typeof Theme>['mode']>;
}
