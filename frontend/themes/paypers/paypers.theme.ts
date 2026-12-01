// The paypers theme. `astryx experimental theme editor` wrote this file once and never changes it again.
// The checked settings live in paypers.settings.json and the generated paypers.settings.ts;
// change them with `astryx experimental theme editor set paypers ...`. Add your own changes below: they win over the settings.
import {defineTheme} from '@astryxdesign/core/theme';
import {paypersSettings} from './paypers.settings';

export const paypersTheme = defineTheme({
  extends: paypersSettings,
  name: 'paypers',
});
