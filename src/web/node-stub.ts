// Browser build stub for unused Node-only wrappers in shared modules.
export function existsSync(): boolean {
  return false;
}
export function readFileSync(): string {
  return '';
}
export function writeFileSync(): void {}
export function execFileSync(): string {
  throw new Error('pdftotext is not available in browser');
}
export function resolve(...parts: string[]): string {
  return parts.join('/');
}
export function basename(p: string): string {
  return p.split('/').pop() || p;
}
export function extname(p: string): string {
  const idx = p.lastIndexOf('.');
  return idx >= 0 ? p.slice(idx) : '';
}
export function homedir(): string {
  return '/';
}
export default {};
