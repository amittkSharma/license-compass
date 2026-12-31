export type RiskTier = 'permissive' | 'weak-copyleft' | 'copyleft' | 'proprietary' | 'unknown';

export type DependencyType = 'direct' | 'transitive';

export interface LicenseInfo {
  id: string;
  name: string;
  text?: string;
  url?: string;
}

export interface CopyrightNotice {
  text: string;
}

export interface Component {
  name: string;
  version?: string;
  purl?: string;
  homepage?: string;
  /** Author or supplier, as the source format writes it */
  author?: string;
  /** From the file's own dependency graph; undefined when it has none or it does not reach the component */
  dependencyType?: DependencyType;
  licenses: LicenseInfo[];
  copyrights: CopyrightNotice[];
}

export type NoticesSource =
  | 'spdx'
  | 'cyclonedx'
  | 'generate-license-file'
  | 'black-duck'
  | 'license-compass'
  | 'unknown';

/** The project the file describes, as opposed to its components. */
export interface ProjectMeta {
  name?: string;
  version?: string;
}

export interface NoticesDocument {
  source: NoticesSource;
  generatedAt?: string;
  /** SPDX document name or CycloneDX `metadata.component`, when present */
  project?: ProjectMeta;
  components: Component[];
}
