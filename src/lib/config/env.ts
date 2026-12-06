import type { DataMode } from '../../types/crm';
import firebaseConfig from '../../../firebase-applet-config.json';

export interface AppRuntimeConfig {
  dataMode: DataMode;
  firebaseConfigured: boolean;
  firebaseError?: string;
  projectId: string;
  firestoreDatabaseId: string;
}

export function isValidFirebaseConfig(cfg: typeof firebaseConfig): boolean {
  return Boolean(
    cfg &&
      cfg.apiKey &&
      cfg.projectId &&
      cfg.projectId !== 'remixed-project-id' &&
      cfg.firestoreDatabaseId &&
      cfg.firestoreDatabaseId !== 'remixed-firestore-database-id'
  );
}

export function getAppRuntimeConfig(): AppRuntimeConfig {
  const rawEnvMode = (import.meta.env.VITE_CRM_DATA_MODE as string | undefined)?.toLowerCase();
  const storedOverride =
    typeof window !== 'undefined' ? window.sessionStorage.getItem('meridian_mode_override') : null;

  const selectedMode: DataMode =
    storedOverride === 'firebase' || rawEnvMode === 'firebase' ? 'firebase' : 'demo';

  const firebaseOk = isValidFirebaseConfig(firebaseConfig);

  if (selectedMode === 'firebase' && !firebaseOk) {
    return {
      dataMode: 'firebase',
      firebaseConfigured: false,
      firebaseError:
        'CRM_DATA_MODE is set to "firebase", but firebase-applet-config.json is missing valid project credentials.',
      projectId: firebaseConfig.projectId || '',
      firestoreDatabaseId: firebaseConfig.firestoreDatabaseId || '',
    };
  }

  return {
    dataMode: selectedMode,
    firebaseConfigured: firebaseOk,
    projectId: firebaseConfig.projectId || '',
    firestoreDatabaseId: firebaseConfig.firestoreDatabaseId || '',
  };
}
