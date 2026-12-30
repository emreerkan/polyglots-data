export const REPO = 'emreerkan/polyglots-data'
export const LATEST = `https://github.com/${REPO}/releases/latest/download/`
export const RELEASE_DOWNLOAD = `https://github.com/${REPO}/releases/download/`

export function releaseUrl(tag: string, file: string): string {
  return `${RELEASE_DOWNLOAD}${tag}/${file}`
}

export interface ManifestProject { path: string; units: number; stale?: string; kind?: 'long-text' }
export interface TmEntry {
  locale: string; slug: string; url: string; bytes: number; bytesUncompressed: number
  sha512: string; units: number; built: string
  /** Every `built` this locale's TM was ever published with, the current one included, oldest first. Manifests before 2026-12-30 lack it. */
  builds?: string[]
  projects: ManifestProject[]
}
export interface RulesEntry {
  locale: string; slug: string; url: string; sha512: string; schema: number
  minPolyglots: string; status: 'maintained' | 'draft'; maintainers: string[]
}
/** projects.json: every translate.wordpress.org project outside plugins and themes. */
export interface ProjectsEntry { url: string; bytes: number; sha512: string; schema: 1; count: number }
export interface Manifest { schema: 1; generated: string; tm: TmEntry[]; rules: RulesEntry[]; projects?: ProjectsEntry }
