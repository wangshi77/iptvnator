import { app } from 'electron';
import { getElectronUserDataPath } from '@iptvnator/shared/database/path-utils';
import { selectLegacyProfile } from './legacy-profile';
import { activatePortableMode } from './portable-mode';
import { activateSourceServerProfile } from './source-server-config';

// Safety net for the entry point: portable mode must be active before
// anything reads the data root, including the source-server profile.
const portableDataDir = activatePortableMode(app);

activateSourceServerProfile();

const override = getElectronUserDataPath();
const current = override ?? app.getPath('userData');
// A portable install never falls back to a legacy profile on C: the
// legacy profile lives under AppData and must not redirect it back there.
const legacy = portableDataDir
    ? null
    : selectLegacyProfile(
          process.env.IPTVNATOR_E2E_DATA_DIR?.trim() || app.getPath('appData'),
          current
      );
if (legacy || override) app.setPath('userData', legacy ?? current);
