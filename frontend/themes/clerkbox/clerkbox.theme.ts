// The clerkbox theme. `astryx experimental theme editor` wrote this file once and never changes it again.
// The checked settings live in clerkbox.settings.json and the generated clerkbox.settings.ts;
// change them with `astryx experimental theme editor set clerkbox ...`. Add your own changes below: they win over the settings.
import {defineTheme} from '@astryxdesign/core/theme';
import {clerkboxSettings} from './clerkbox.settings';

export const clerkboxTheme = defineTheme({
  extends: clerkboxSettings,
  name: 'clerkbox',
});
