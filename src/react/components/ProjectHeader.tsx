import type { NoticesSource, ProjectMeta } from '../../core/notices/types';

const NO_INFO = 'No information';

const SOURCE_LABELS: Record<NoticesSource, string> = {
  spdx: 'SPDX',
  cyclonedx: 'CycloneDX',
  'generate-license-file': 'generate-license-file',
  'black-duck': 'Black Duck Notices Report',
  'license-compass': 'license-compass scan',
  unknown: 'Unknown source',
};

export interface ProjectHeaderProps {
  project?: ProjectMeta;
  source?: NoticesSource;
  /** ISO 8601; only the date is shown. */
  generatedAt?: string;
}

/**
 * The project a notices document describes, with its source format and date. Only SPDX and CycloneDX
 * name the project; the other formats show the source and date alone.
 */
export function ProjectHeader({ project, source, generatedAt }: ProjectHeaderProps) {
  const hasProject = Boolean(project && (project.name || project.version));
  if (!hasProject && !source && !generatedAt) return null;

  return (
    <div className="fnv-project-header">
      {hasProject && (
        <div className="fnv-project-header__main">
          <span className="fnv-project-header__label">Project under investigation</span>
          <span className="fnv-project-header__name">{project?.name || NO_INFO}</span>
          {project?.version && (
            <span className="fnv-project-header__version">v{project.version}</span>
          )}
        </div>
      )}
      {(source || generatedAt) && (
        <div className="fnv-project-header__meta">
          {source && <span className="fnv-project-header__source">{SOURCE_LABELS[source]}</span>}
          {generatedAt && (
            <span className="fnv-project-header__generated-at">
              Generated {generatedAt.slice(0, 10)}
            </span>
          )}
        </div>
      )}
    </div>
  );
}
