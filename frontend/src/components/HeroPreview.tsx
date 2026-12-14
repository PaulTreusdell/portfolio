import { CalendarDays, CodeXml, Table2, Terminal } from 'lucide-react'

const data = [
  ['North', '128', 'Active'],
  ['South', '—', 'Pending'],
  ['West', '96', 'Active'],
]

export default function HeroPreview() {
  return (
    <div className="hero-art" aria-hidden="true">
      <div className="art-coordinate art-coordinate-top">+</div>
      <div className="art-coordinate art-coordinate-bottom">+</div>
      <div className="preview-window">
        <div className="preview-chrome">
          <span className="window-dots">
            <i />
            <i />
            <i />
          </span>
          <span>
            <Terminal size={13} /> playground.local
          </span>
          <CodeXml size={15} />
        </div>
        <div className="preview-body">
          <div className="preview-caption">
            <span>
              <Table2 size={17} />
            </span>
            <div>
              <strong>Data Cleaning Studio</strong>
              <small>sample.csv</small>
            </div>
          </div>
          <div className="preview-table">
            <div className="preview-table-head">
              <span>#</span>
              <span>Region</span>
              <span>Units</span>
              <span>Status</span>
            </div>
            {data.map(([region, units, status], index) => (
              <div className="preview-table-row" key={region}>
                <span>{index + 1}</span>
                <span>{region}</span>
                <span className={units === '—' ? 'preview-null' : ''}>{units}</span>
                <span>
                  <i className={status === 'Pending' ? 'pending' : ''}>{status}</i>
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>
      <div className="preview-calendar">
        <div className="preview-calendar-label">
          <CalendarDays size={16} /> Calendar
        </div>
        <div className="preview-week">
          {['M', 'T', 'W', 'T', 'F', 'S', 'S'].map((day, i) => (
            <span key={i}>{day}</span>
          ))}
          {[10, 11, 12, 13, 14, 15, 16].map((day) => (
            <b key={day} className={day === 12 ? 'picked' : ''}>
              {day}
            </b>
          ))}
        </div>
        <div className="preview-event">
          <i /> Project time
        </div>
      </div>
    </div>
  )
}
