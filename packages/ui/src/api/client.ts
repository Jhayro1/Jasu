import {
  clearJasuApiToken,
  createJasuClient,
  getJasuApiToken,
  hasJasuApiToken,
  isTauriRuntime,
  onJasuUnauthorized,
  requiresJasuApiToken,
  setJasuApiToken,
} from '@jasu/contracts';

export const api = createJasuClient();

export {
  clearJasuApiToken,
  getJasuApiToken,
  hasJasuApiToken,
  isTauriRuntime,
  onJasuUnauthorized,
  requiresJasuApiToken,
  setJasuApiToken,
};
