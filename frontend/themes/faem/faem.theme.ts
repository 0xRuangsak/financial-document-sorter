// The faem theme. `astryx experimental theme editor` wrote this file once and never changes it again.
// The checked settings live in faem.settings.json and the generated faem.settings.ts;
// change them with `astryx experimental theme editor set faem ...`. Add your own changes below: they win over the settings.
import {defineTheme} from '@astryxdesign/core/theme';
import {faemSettings} from './faem.settings';

export const faemTheme = defineTheme({
  extends: faemSettings,
  name: 'faem',
});
