export const profile = {
  name: 'Paul Treusdell',
  introduction:
    'I study computer science at the University at Buffalo and work on data pipelines, ' +
    'software, and applied machine learning.',
  background:
    'My work spans API ingestion, data automation, and machine learning research. ' +
    'In my undergraduate research, I use graph neural networks to predict crystal stability.',
  education: {
    school: 'University at Buffalo',
    degree: 'B.S. in Computer Science, Honors Program',
    graduation: 'Expected May 2028',
    gpa: '3.87/4.00',
    coursework: ['Data Structures & Algorithms', 'Artificial Intelligence', 'Statistics', 'Linear Algebra'],
  },
  experience: [
    {
      role: 'Data Automation & AI Intern',
      organization: 'Beyond Support Network',
      dates: 'June 2026 – Present',
      summary:
        'Developing an ETL pipeline that ingests data from three APIs into Microsoft Fabric Lakehouse. ' +
        'Automated processing with Azure Functions and PySpark and cut paginated API ingestion ' +
        'from 2 minutes 40 seconds to 20 seconds.',
    },
    {
      role: 'Software Engineer Intern',
      organization: 'Finta',
      dates: 'February 2026 – August 2026',
      summary:
        'Replaced an email labeling service with an open-source Hugging Face model, eliminating ' +
        'labeling costs. Diagnosed and fixed Supabase PostgreSQL queries affected by schema inconsistencies.',
    },
    {
      role: 'Undergraduate Research Assistant',
      organization: 'University at Buffalo',
      dates: 'June 2025 – Present',
      summary:
        'Trained ALIGNN and CGCNN models to predict crystal stability and analyzed formation energy ' +
        'and convex hull metrics across 10,000 materials.',
    },
  ],
  skills: [
    'Python', 'JavaScript', 'TypeScript', 'SQL', 'Pandas', 'Apache Spark', 'scikit-learn', 'PyTorch',
    'PostgreSQL', 'MySQL', 'SQL Server', 'Power BI', 'Linux', 'Apache Airflow', 'GitHub Actions',
    'Docker', 'Databricks', 'Microsoft Fabric', 'Azure Functions', 'Azure Key Vault', 'AWS',
  ],
  github: 'https://github.com/PaulTreusdell',
  linkedin: 'https://www.linkedin.com/in/paultreusdell/',
}

export type Project = {
  name: string
  description: string
  technologies: string[]
  repository?: string
  demo?: string
  featured?: boolean
}

export const projects: Project[] = [
  {
    name: 'Portfolio & Playground',
    description:
      'An extensible developer portfolio with a browser-based calendar and an interactive workspace for cleaning tabular data.',
    technologies: ['React', 'TypeScript', 'FastAPI', 'Pandas'],
    featured: true,
  },
  {
    name: 'Anomaly Detector',
    description:
      'A command-line tool that uses Isolation Forest and vectorized text features to flag, ' +
      'rank, and export anomalous CSV rows and log records.',
    technologies: ['Python', 'scikit-learn', 'NumPy', 'SciPy', 'Pandas'],
  },
  {
    name: 'EuroSAT Image Classifier',
    description:
      'A convolutional neural network trained on 27,000 satellite images across 10 land-use ' +
      'categories. It achieved 84.3% test accuracy.',
    technologies: ['PyTorch', 'scikit-learn', 'Matplotlib'],
    featured: true,
  },
  {
    name: 'Sentiment ETL Pipeline',
    description:
      'A containerized Airflow pipeline that ingests data from multiple APIs, ranks stocks ' +
      'using sentiment analysis, and loads the results into PostgreSQL.',
    technologies: ['Apache Airflow', 'Docker', 'PostgreSQL', 'Pandas'],
  },
  {
    name: 'Financial Market Pipeline',
    description:
      'A Databricks pipeline that processes more than 930 financial records using a medallion ' +
      'architecture and automates API ingestion with serverless compute.',
    technologies: ['Python', 'Databricks', 'Delta Lake', 'Docker'],
    featured: true,
  },
]
