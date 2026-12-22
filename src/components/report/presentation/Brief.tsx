import type { PublicDocument } from "@/lib/report-capability/presentation/model";
import { briefView } from "@/lib/report-capability/presentation/brief-view";
import "./brief.css";

export function Brief({ document }: { document: PublicDocument }) {
  const v = briefView(document),
    b = v.brand;
  return (
    <article className="brief2">
      <header>
        {b.logo && <img alt="" src={b.logo} />}
        <b>{b.name}</b>
        <small>{v.byline}</small>
      </header>
      <section className="intro">
        {(v.title || v.lead) && (
          <div>
            {v.title && <h1>{v.title}</h1>}
            {v.lead && <p>{v.lead}</p>}
          </div>
        )}
        {v.term && (
          <figure>
            <figcaption>
              <b>{v.term}</b>
              <small>Google Maps order</small>
            </figcaption>
            <div className="places">
              {v.places.map(({ no, type, name, info }, i) => (
                <div className={type} key={i}>
                  <b>{type === "row" || type === "you" ? no : ""}</b>
                  <div>
                    {name}
                    {type === "you" && " (you)"}
                    {info && <small>{info}</small>}
                  </div>
                </div>
              ))}
            </div>
            <small>{v.saved}</small>
          </figure>
        )}
      </section>
      {v.contact && (
        <section className="connect">
          <div>
            <h2>{v.contact.heading}</h2>
            <p>{v.contact.intro}</p>
          </div>
          <div>
            <strong>{b.person}</strong>
            {v.contact.links.map(({ url, text, label }, i) => (
              <a href={url} key={url} className={i === 0 ? "cta" : ""}>
                {label === "Pick a time" ? label : text}
              </a>
            ))}
          </div>
        </section>
      )}
      {v.jobs.length > 0 && (
        <section className="jobs">
          <h2>{v.workTitle}</h2>
          {v.jobs.map((job, i) => (
            <div key={i}>
              <strong>{i + 1}</strong>
              <div>
                <h3>{job.name}</h3>
                <p>{job.why}</p>
              </div>
              <div>
                <b>What you get</b>
                <p>{job.deliver}</p>
                {job.extras && <small>{job.extras}</small>}
              </div>
            </div>
          ))}
        </section>
      )}
      {v.ranks.length > 0 && (
        <section className="ranks">
          <h2>{v.rankTitle}</h2>
          <p>{v.legend}</p>
          <div className="line">
            <b>Search</b>
            <b>Google Maps</b>
            <b>Local</b>
            <b>Website</b>
          </div>
          {v.ranks.map((x) => (
            <div key={x.query}>
              {x.group && <h3>{x.group}</h3>}
              <div className="line">
                <div>
                  {x.query}
                  {x.peer && (
                    <small>
                      {x.peer} #{x.position}
                    </small>
                  )}
                </div>
                <div>
                  {x.rank ? (
                    <div className="track">
                      {x.position && (
                        <>
                          <span style={{ left: x.from + "%", width: x.at - x.from + "%" }} />
                          <b style={{ left: x.from + "%" }}>{x.position}</b>
                        </>
                      )}
                      <b className={x.rank <= 3 ? "top" : "lower"} style={{ left: x.at + "%" }}>
                        {x.rank}
                      </b>
                    </div>
                  ) : (
                    x.maps
                  )}
                </div>
                <div>{x.local}</div>
                <div>{x.web}</div>
              </div>
            </div>
          ))}
          <small>{v.key}</small>
        </section>
      )}
      {v.recent.length > 0 && (
        <section className="reviews">
          <div>
            <h2>New reviews, last 90 days</h2>
            <p>{v.summary}</p>
          </div>
          <div>
            {v.recent.map((x, i) => (
              <div key={i}>
                <div>
                  <span>{x.name}</span>
                  <b>{x.label}</b>
                </div>
                <div className={"bar " + x.tone}>
                  <span style={{ width: x.width + "%" }} />
                </div>
              </div>
            ))}
          </div>
        </section>
      )}
      <footer>
        {b.signature && <b>{b.signature}</b>}
        {b.contact && <div>{b.contact}</div>}
        {v.ranks.length > 0 && v.footer}
      </footer>
    </article>
  );
}
