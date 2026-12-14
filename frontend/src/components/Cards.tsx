import { ExternalLink, FolderCode, Github } from 'lucide-react'
import { Link } from 'react-router-dom'
import { type Project } from '../config/site'
import { tools } from '../config/tools'

export function ToolCard({ tool }: { tool: (typeof tools)[number] }) {
  const Icon = tool.icon
  return (
    <Link className="tool-card" to={`/tools/${tool.slug}`}>
      <span className={`tile-icon ${tool.color}`}>
        <Icon size={24} strokeWidth={1.8} />
      </span>
      <span className="tool-category">{tool.category}</span>
      <h3>{tool.name}</h3>
      <p>{tool.description}</p>
      <span className="tool-open">Open tool</span>
    </Link>
  )
}

export function ProjectCard({ project }: { project: Project }) {
  return (
    <article className="project-card">
      <span className="tile-icon project-icon">
        <FolderCode size={24} strokeWidth={1.7} />
      </span>
      <div className="project-details">
        <h3>{project.name}</h3>
        <p>{project.description}</p>
        <div className="tag-list">
          {project.technologies.map((technology) => (
            <span key={technology}>{technology}</span>
          ))}
        </div>
      </div>
      {(project.repository || project.demo) && (
        <div className="project-links">
          {project.repository && (
            <a className="button secondary" href={project.repository} target="_blank" rel="noreferrer">
              <Github size={17} /> Repository
            </a>
          )}
          {project.demo && (
            <a className="button secondary" href={project.demo} target="_blank" rel="noreferrer">
              <ExternalLink size={17} /> Live demo
            </a>
          )}
        </div>
      )}
    </article>
  )
}
