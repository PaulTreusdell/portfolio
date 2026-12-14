import { Github, Linkedin } from 'lucide-react'
import { Link } from 'react-router-dom'
import { ProjectCard, ToolCard } from '../components/Cards'
import HeroPreview from '../components/HeroPreview'
import { profile, projects } from '../config/site'
import { tools } from '../config/tools'

export function HomePage() {
  return (
    <>
      <section className="hero">
        <div className="site-container hero-inner">
          <div className="hero-copy">
            <div className="eyebrow">
              <i /> Personal portfolio
            </div>
            <h1>
              Hi, I’m {profile.name}.<br />
              <span>Data engineering and machine learning.</span>
            </h1>
            <p>{profile.introduction}</p>
            <div className="hero-actions">
              <Link className="button primary" to="/tools">
                Explore tools
              </Link>
              <a className="button secondary" href={profile.github} target="_blank" rel="noreferrer">
                <Github size={18} /> GitHub
              </a>
              <a className="button secondary" href={profile.linkedin} target="_blank" rel="noreferrer">
                <Linkedin size={18} /> LinkedIn
              </a>
            </div>
          </div>
          <HeroPreview />
        </div>
      </section>
      <div className="site-container home-sections">
        <section aria-labelledby="featured-tools">
          <div className="section-heading">
            <div>
              <h2 id="featured-tools">Featured tools</h2>
              <p>Interactive apps for organizing your time and working with data.</p>
            </div>
            <Link className="text-link" to="/tools">
              View all tools
            </Link>
          </div>
          <div className="tool-grid">
            {tools.map((tool) => (
              <ToolCard key={tool.slug} tool={tool} />
            ))}
          </div>
        </section>
        <section aria-labelledby="featured-projects">
          <div className="section-heading">
            <div>
              <h2 id="featured-projects">Featured projects</h2>
              <p>Software projects and the technologies behind them.</p>
            </div>
            <Link className="text-link" to="/projects">
              View all projects
            </Link>
          </div>
          <div className="project-grid">
            {projects
              .filter((project) => project.featured)
              .map((project) => (
                <ProjectCard key={project.name} project={project} />
              ))}
          </div>
        </section>
      </div>
    </>
  )
}

export function ToolsPage() {
  return (
    <div className="site-container content-page">
      <header className="page-heading">
        <h1>Tools</h1>
        <p>Plan your time, clean a dataset, or check a SQL query for potential performance issues.</p>
      </header>
      <div className="tool-grid">
        {tools.map((tool) => (
          <ToolCard key={tool.slug} tool={tool} />
        ))}
      </div>
    </div>
  )
}

export function ProjectsPage() {
  return (
    <div className="site-container content-page">
      <header className="page-heading">
        <h1>Projects</h1>
        <p>Software projects and the technologies behind them.</p>
      </header>
      <div className="project-grid">
        {projects.map((project) => (
          <ProjectCard key={project.name} project={project} />
        ))}
      </div>
    </div>
  )
}

export function AboutPage() {
  return (
    <div className="site-container content-page">
      <header className="page-heading">
        <h1>About {profile.name}</h1>
        <p>{profile.introduction}</p>
      </header>
      <div className="about-grid">
        <section>
          <h2>Personal background</h2>
          <p>{profile.background}</p>
        </section>
        <section>
          <h2>Education</h2>
          <p><strong>{profile.education.school}</strong></p>
          <p>{profile.education.degree}</p>
          <p>{profile.education.graduation} · GPA {profile.education.gpa}</p>
          <p>Coursework includes {profile.education.coursework.join(', ')}.</p>
        </section>
        <section>
          <h2>Technical skills</h2>
          <div className="tag-list">
            {profile.skills.map((skill) => (
              <span key={skill}>{skill}</span>
            ))}
          </div>
        </section>
        <section className="experience">
          <h2>Professional experience</h2>
          <ul className="experience-list">
            {profile.experience.map(({ role, organization, dates, summary }) => (
              <li key={role}>
                <h3>{role}</h3>
                <p>{organization} · {dates}</p>
                <p>{summary}</p>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </div>
  )
}
