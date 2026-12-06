export interface SessionState {
  tokenVersion: number;
  userVersion: number;
  suspended: boolean;
  sessionRevoked: boolean;
}

/** Shared by the Auth.js jwt callback and unit tests. */
export function isSessionStateValid(state: SessionState): boolean {
  if (state.suspended) return false;
  if (state.sessionRevoked) return false;
  if (state.tokenVersion !== state.userVersion) return false;
  return true;
}

/** Google can only be unlinked while another sign-in method remains. */
export function canUnlinkGoogle(input: { hasPassword: boolean }): boolean {
  return input.hasPassword;
}
