// Cloud build: the on-device database is not bundled (vite.config.ts swaps this file in).
export const LOCAL_USER_ID = ''
export function createLocalClient(): never {
  throw new Error('The on-device database exists only in the offline build')
}
export function openLocalDb(): never {
  throw new Error('The on-device database exists only in the offline build')
}
