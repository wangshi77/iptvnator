import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import {
    activatePortableMode,
    resolvePortableDataDir,
    type PortableModeApp,
} from './portable-mode';

const ENV_KEYS = [
    'IPTVNATOR_PORTABLE',
    'IPTVNATOR_E2E_DATA_DIR',
    'IPTVNATOR_DATA_DIR',
] as const;

type FakeApp = PortableModeApp & {
    setPath: jest.Mock;
    getPath: jest.Mock;
};

function createApp(exeDir: string, isPackaged = true): FakeApp {
    return {
        isPackaged,
        exePath: join(exeDir, 'IPTVnator.exe'),
        setPath: jest.fn(),
        getPath: jest.fn(),
    };
}

describe('portable mode', () => {
    let savedEnv: Partial<NodeJS.ProcessEnv>;
    let tempDirs: string[];

    beforeEach(() => {
        savedEnv = Object.fromEntries(
            ENV_KEYS.map((key) => [key, process.env[key]])
        );
        tempDirs = [];
    });

    afterEach(() => {
        for (const key of ENV_KEYS) {
            if (savedEnv[key] === undefined) {
                delete process.env[key];
            } else {
                process.env[key] = savedEnv[key];
            }
        }
        for (const dir of tempDirs) {
            rmSync(dir, { recursive: true, force: true });
        }
    });

    function tempDir(): string {
        const dir = mkdtempSync(join(tmpdir(), 'iptvnator-portable-'));
        tempDirs.push(dir);
        return dir;
    }

    describe('resolvePortableDataDir', () => {
        it('returns null for unpackaged runs and creates nothing', () => {
            const exeDir = tempDir();
            const app = createApp(exeDir, false);

            expect(resolvePortableDataDir(app)).toBeNull();
            expect(existsSync(join(exeDir, 'data'))).toBe(false);
        });

        it('returns null when IPTVNATOR_PORTABLE=0', () => {
            process.env.IPTVNATOR_PORTABLE = '0';
            const exeDir = tempDir();
            const app = createApp(exeDir);

            expect(resolvePortableDataDir(app)).toBeNull();
            expect(existsSync(join(exeDir, 'data'))).toBe(false);
        });

        it('lets an explicit IPTVNATOR_E2E_DATA_DIR win', () => {
            process.env.IPTVNATOR_E2E_DATA_DIR = '/somewhere/else';
            const exeDir = tempDir();
            const app = createApp(exeDir);

            expect(resolvePortableDataDir(app)).toBeNull();
            expect(existsSync(join(exeDir, 'data'))).toBe(false);
        });

        it('lets an explicit IPTVNATOR_DATA_DIR win', () => {
            process.env.IPTVNATOR_DATA_DIR = '/somewhere/else';
            const exeDir = tempDir();
            const app = createApp(exeDir);

            expect(resolvePortableDataDir(app)).toBeNull();
            expect(existsSync(join(exeDir, 'data'))).toBe(false);
        });

        it('ignores blank explicit directories', () => {
            process.env.IPTVNATOR_E2E_DATA_DIR = '   ';
            process.env.IPTVNATOR_DATA_DIR = '   ';
            const exeDir = tempDir();
            const app = createApp(exeDir);

            expect(resolvePortableDataDir(app)).toBe(join(exeDir, 'data'));
        });

        it('returns <exe dir>/data for packaged runs and creates it', () => {
            const exeDir = tempDir();
            const app = createApp(exeDir);

            expect(resolvePortableDataDir(app)).toBe(join(exeDir, 'data'));
            expect(existsSync(join(exeDir, 'data'))).toBe(true);
        });

        it('falls back to getPath("exe") when exePath is absent', () => {
            const exeDir = tempDir();
            const app: FakeApp = {
                isPackaged: true,
                setPath: jest.fn(),
                getPath: jest.fn().mockReturnValue(join(exeDir, 'IPTVnator.exe')),
            };

            expect(resolvePortableDataDir(app)).toBe(join(exeDir, 'data'));
            expect(app.getPath).toHaveBeenCalledWith('exe');
        });

        it('returns null when the data directory cannot be created', () => {
            const blocker = join(tempDir(), 'blocker');
            writeFileSync(blocker, 'not a directory');
            const app = createApp(blocker);

            expect(resolvePortableDataDir(app)).toBeNull();
        });
    });

    describe('activatePortableMode', () => {
        it('returns null for unpackaged runs without touching env or setPath', () => {
            const app = createApp(tempDir(), false);

            expect(activatePortableMode(app)).toBeNull();
            expect(process.env.IPTVNATOR_E2E_DATA_DIR).toBeUndefined();
            expect(app.setPath).not.toHaveBeenCalled();
        });

        it('sets the E2E override and userData under <exe dir>/data', () => {
            const exeDir = tempDir();
            const app = createApp(exeDir);
            const dataDir = join(exeDir, 'data');

            expect(activatePortableMode(app)).toBe(dataDir);
            expect(process.env.IPTVNATOR_E2E_DATA_DIR).toBe(dataDir);
            expect(app.setPath).toHaveBeenCalledTimes(1);
            expect(app.setPath).toHaveBeenCalledWith(
                'userData',
                join(dataDir, 'user-data')
            );
        });

        it('is idempotent: a second call returns the same dir and moves nothing', () => {
            const exeDir = tempDir();
            const app = createApp(exeDir);
            const dataDir = join(exeDir, 'data');

            expect(activatePortableMode(app)).toBe(dataDir);
            expect(activatePortableMode(app)).toBe(dataDir);
            expect(process.env.IPTVNATOR_E2E_DATA_DIR).toBe(dataDir);
            expect(app.setPath).toHaveBeenCalledTimes(1);
            expect(app.setPath).toHaveBeenCalledWith(
                'userData',
                join(dataDir, 'user-data')
            );
        });

        it('does nothing when an explicit data directory is configured', () => {
            process.env.IPTVNATOR_E2E_DATA_DIR = '/somewhere/else';
            const app = createApp(tempDir());

            expect(activatePortableMode(app)).toBeNull();
            expect(process.env.IPTVNATOR_E2E_DATA_DIR).toBe('/somewhere/else');
            expect(app.setPath).not.toHaveBeenCalled();
        });
    });
});
