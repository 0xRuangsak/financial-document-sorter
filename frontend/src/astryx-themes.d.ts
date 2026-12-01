import type { Theme } from '@astryxdesign/core/theme';
import type { ComponentProps } from 'react';

type AstryxTheme = ComponentProps<typeof Theme>['theme'];

declare module './astryx-themes.js' {
  export const themes: { neutral: AstryxTheme };
  export const defaultThemeSlug: 'neutral';
}
