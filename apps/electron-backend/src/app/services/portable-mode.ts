/**
 * Portable mode for the packaged Windows app.
 *
 * When the app runs packaged and no explicit data directory was chosen,
 * every file the app writes must live in a `data` folder next to the
 * executable instead of the OS user profile (AppData / %USERPROFILE%).
 *
 * The mechanism is the existing environment override: setting
 * `IPTVNATOR_E2E_DATA_DIR` to the portable directory makes the shared
 * path helpers point the database, the settings store, the source-server
 * profile and the Electron user-data directory at that folder, and the
 * hosted-server child process inherits the same root. This module only
 * decides the directory and applies that override; it stores nothing
 * itself.
 *
 * Layout under `<exe dir>/data/`:
 * - `databases/iptvnator.db` — the SQLite database
 * - `config/config.json` — the settings store (electron-conf)
 * - `user-data/` — the Electron/Chromium profile, including the V8
 *   compile cache at `user-data/v8-compile-cache`
 * - `source-server.json` — the source-server connection, if any
 *
 * Opt-outs, in precedence order:
 * - `IPTVNATOR_PORTABLE=0` disables portable mode entirely.
 * - A non-blank `IPTVNATOR_E2E_DATA_DIR` or `IPTVNATOR_DATA_DIR` wins;
 *   an explicit data directory is never overridden by portable mode.
 * - Unpackaged (development) runs keep the default behaviour so the
 *   repository is never polluted with a `data` folder.
 */
import { mkdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import type { App } from 'electron';

export const PORTABLE_MODE_ENV = 'IPTVNATOR_PORTABLE';
export const PORTABLE_DATA_DIR_NAME = 'data';
export const PORTABLE_USER_DATA_DIR_NAME = 'user-data';

/** The slice of Electron's `app` portable mode needs; injectable for tests. */
export interface PortableModeApp {
    readonly isPackaged: boolean;
    /** Direct executable path; falls back to `getPath('exe')`. */
    readonly exePath?: string;
    getPath?: (name: string) => string;
    setPath: (name: string, path: string) => void;
}

/** Accepts the real Electron `app` as well as the test fake above. */
export type PortableModeAppLike = PortableModeApp | App;

function isBlank(value: string | undefined): boolean {
    return value === undefined || value.trim() === '';
}

function resolveExePath(app: PortableModeAppLike): string | null {
    const direct = (app as PortableModeApp).exePath;
    if (direct) {
        return direct;
    }
    try {
        const exePath = app.getPath?.('exe');
        return exePath ? exePath : null;
    } catch {
        return null;
    }
}

/**
 * Resolves the portable data directory, creating it, or returns null when
 * portable mode does not apply. Never throws: a directory that cannot be
 * created falls back to the default behaviour instead of blocking startup.
 */
export function resolvePortableDataDir(
    app: PortableModeAppLike,
    env: NodeJS.ProcessEnv = process.env
): string | null {
    if (env[PORTABLE_MODE_ENV]?.trim() === '0') {
        return null;
    }

    // An explicitly configured data directory always wins over portable mode.
    if (!isBlank(env.IPTVNATOR_DATA_DIR)) {
        return null;
    }

    if (!app.isPackaged) {
        return null;
    }

    const exePath = resolveExePath(app);
    if (!exePath) {
        return null;
    }

    const portableDataDir = join(dirname(exePath), PORTABLE_DATA_DIR_NAME);

    const e2eDataDir = env.IPTVNATOR_E2E_DATA_DIR?.trim();
    if (e2eDataDir) {
        // Already activated for this directory: report it again instead of
        // treating the override as an unrelated explicit choice, so a
        // second activation is idempotent. Any other explicit directory
        // wins and portable mode stays off.
        return resolve(e2eDataDir) === resolve(portableDataDir)
            ? portableDataDir
            : null;
    }

    try {
        mkdirSync(portableDataDir, { recursive: true });
    } catch {
        return null;
    }

    return portableDataDir;
}

/**
 * Activates portable mode for the given app: points the shared data root
 * at `<exe dir>/data` and the Electron user-data directory at
 * `<exe dir>/data/user-data`. Returns the portable directory, or null when
 * portable mode does not apply. Idempotent: a second call returns the same
 * directory without calling `setPath` again.
 */
export function activatePortableMode(
    app: PortableModeAppLike,
    env: NodeJS.ProcessEnv = process.env
): string | null {
    const portableDataDir = resolvePortableDataDir(app, env);
    if (!portableDataDir) {
        return null;
    }

    // Already active for this directory: nothing left to move.
    const activeDataDir = env.IPTVNATOR_E2E_DATA_DIR?.trim();
    if (activeDataDir && resolve(activeDataDir) === resolve(portableDataDir)) {
        return portableDataDir;
    }

    env.IPTVNATOR_E2E_DATA_DIR = portableDataDir;
    app.setPath(
        'userData',
        join(portableDataDir, PORTABLE_USER_DATA_DIR_NAME)
    );
    return portableDataDir;
}
