import { Fragment, memo, type CSSProperties, type ReactNode } from "react";
import { arrange, SIDEBAR_SECTIONS, templateStyle, type SectionKey } from "@/constants/templates";
import { cn } from "@/lib/cn";
import type { ResumeDoc } from "@/services/resumeService";
import { sectionOrder } from "@/lib/sectionOrder";
import { fontFamily } from "./resumeFonts";

/** A4 is 595.28pt wide; sizes are in points relative to the container width, so the page scales. */
const pt = (n: number) => `calc(${n} * 100cqw / 595.28)`;
const MM = 2.8346;
const A4_WIDTH_PT = 595.28;
/** Dates, places and other secondary text; mirrors MUTED in pdf.py. */
const MUTED = "#4b5563";

const HEADINGS = { summary: "Summary", experience: "Experience", education: "Education", skills: "Skills", projects: "Projects", certifications: "Certifications" };

/** `hex` mixed with white (`amount` is the colour's share), as `tint` in backend/app/output/pdf.py. */
function tint(hex: string, amount = 0.12) {
  const mix = (i: number) => Math.round(255 - amount * (255 - parseInt(hex.slice(i, i + 2), 16)));
  return `rgb(${mix(1)}, ${mix(3)}, ${mix(5)})`;
}

function dates(start: string, end: string, current = false) {
  return [start, current ? "Present" : end].filter(Boolean).join(" – ");
}

const initials = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]!.toUpperCase())
    .join("");

function Bullets({ items }: { items: string[] }) {
  if (!items.length) return null;
  return (
    <ul style={{ margin: 0, padding: 0, listStyle: "none" }}>
      {items.map((b, i) => (
        <li key={i} style={{ paddingLeft: "1.2em", textIndent: "-1.2em", marginTop: pt(1.5) }}>
          <span aria-hidden style={{ display: "inline-block", width: "1.2em", textIndent: 0 }}>•</span>
          {b}
        </li>
      ))}
    </ul>
  );
}

/**
 * An in-browser preview of the PDF a template produces, in the same layout and section order as
 * backend/app/output/pdf.py. It is paper, not app UI: white with dark text in both themes.
 * The PDF from the server stays the real output; this is a close approximation.
 *
 * `photoUrl` is the user's photo for photo templates; without one, samples show the initials
 * (the PDF then simply has no photo).
 *
 * Memoized: the gallery shows dozens, and filtering must not redraw the ones that stay.
 *
 * `data-line` and `data-heading` are for the builder's agents (AgentStage), which write it out.
 */
export const ResumePaper = memo(function ResumePaper({
  doc,
  template,
  className,
  label,
  photoUrl,
  font,
  skillsTable,
}: {
  doc: ResumeDoc;
  template: string;
  className?: string;
  label?: string;
  photoUrl?: string | null;
  /** One of the bundled fonts (resumeFonts.ts) in place of the template's own. */
  font?: string;
  /** Skills as a category | skills table, as the PDF draws with skills=table. */
  skillsTable?: boolean;
}) {
  const t = templateStyle(template);
  const family = fontFamily(font) ?? fontFamily(t.font);
  const body = t.bodyPt;
  const sidebar = t.layout === "sidebar";
  const solid = sidebar && t.sidebarFill === "solid";
  const margin = t.marginMm * MM;
  const top = Math.min(margin, 15 * MM);
  const gap = 10 * MM;
  const sideWidthPt = (A4_WIDTH_PT - 2 * margin) * 0.32;
  const page: CSSProperties = {
    fontFamily:
      (family ? `${family}, ` : "") +
      (t.serif ? 'Georgia, "Times New Roman", serif' : '"DM Sans Variable", ui-sans-serif, system-ui, sans-serif'),
    fontSize: pt(body),
    lineHeight: t.lineHeight ?? 1.35,
    padding: `${pt(top)} ${pt(margin)} ${pt(margin)}`,
    color: "#111111",
    background: "#ffffff",
  };
  const heading = (side: boolean): CSSProperties => {
    const colour = side && solid ? "#ffffff" : t.accent;
    return {
      color: colour,
      fontWeight: 700,
      fontSize: pt(t.headingPt),
      lineHeight: 1.25,
      textTransform: t.upperHeadings ? "uppercase" : undefined,
      marginTop: pt(body * 1.1),
      marginBottom: pt(t.rule ? 4 : 2),
      paddingBottom: t.rule ? pt(2) : undefined,
      borderBottom: t.rule ? `${pt(0.7)} solid ${colour}` : undefined,
      ...(t.band && !side ? { background: tint(t.accent), padding: `${pt(2)} ${pt(5)} ${pt(3)}`, marginTop: pt(body * 1.5), marginBottom: pt(4) } : {}),
    };
  };
  const meta: CSSProperties = { color: solid ? undefined : MUTED };
  const metaMain: CSSProperties = { color: MUTED };
  const c = doc.contact;
  const contactParts = [c.email, c.phone, c.location, ...c.links].filter(Boolean);
  /** Details separated by bars; a line breaks between them, never inside one or before a bar. */
  const contactLine = (colour?: string) => (
    <div data-line style={{ overflow: "hidden", fontSize: pt(body - 0.5), color: colour ?? MUTED, marginTop: pt(2) }}>
      <div style={{ display: "flex", flexWrap: "wrap", justifyContent: t.center ? "center" : "flex-start", marginLeft: t.center ? undefined : "-1.2em" }}>
        {contactParts.map((x, i) => (
          <span key={i} style={{ display: "inline-flex", maxWidth: "100%", overflowWrap: "anywhere" }}>
            {t.center && i === 0 ? null : <span aria-hidden style={{ width: "1.2em", flexShrink: 0, textAlign: "center" }}>|</span>}
            {x}
          </span>
        ))}
      </div>
    </div>
  );

  const groups: { category: string; names: string[] }[] = [];
  for (const s of doc.skills) {
    const g = groups.find((x) => x.category === s.category);
    if (g) g.names.push(s.name);
    else groups.push({ category: s.category, names: [s.name] });
  }

  const photo = (sizeMm: number) =>
    photoUrl ? (
      <img src={photoUrl} alt="" style={{ width: pt(sizeMm * MM), height: pt(sizeMm * MM), borderRadius: "9999px", objectFit: "cover", flexShrink: 0 }} />
    ) : (
      <span
        aria-hidden
        style={{ display: "flex", alignItems: "center", justifyContent: "center", width: pt(sizeMm * MM), height: pt(sizeMm * MM), borderRadius: "9999px", background: tint(t.accent, 0.25), color: t.accent, fontWeight: 700, fontSize: pt(sizeMm * 1.1), flexShrink: 0 }}
      >
        {initials(c.full_name)}
      </span>
    );

  const headline: CSSProperties = { fontSize: pt(body + 1.5), lineHeight: 1.35 };
  /** The gap between entries: none before the first, so every section sits the same distance apart. */
  const between = (i: number, n: number): CSSProperties => ({ marginTop: i ? pt(n) : undefined });

  /** One line, with `right` against the right margin. */
  const pair = (left: ReactNode, right: string) => (
    <div style={{ display: "flex", justifyContent: "space-between", gap: pt(8) }}>
      <p style={{ minWidth: 0 }}>{left}</p>
      {right ? <p style={{ ...metaMain, flexShrink: 0, maxWidth: "50%", textAlign: "right", overflowWrap: "anywhere" }}>{right}</p> : null}
    </div>
  );

  /** Title and organisation with the dates at the right margin, then the place. */
  const entry = (head: string, org: string, when: string, place: string) => (
    <>
      {pair(<><b>{head}</b>{org ? ` — ${org}` : ""}</>, when)}
      {place ? <p style={metaMain}>{place}</p> : null}
    </>
  );

  /** Timeline layout: dates in a left gutter, the entry right of an accent line. */
  const dated = (key: string, when: string, children: ReactNode) => (
    <div key={key} style={{ display: "grid", gridTemplateColumns: `${pt(35 * MM)} 1fr` }}>
      <p style={{ ...metaMain, textAlign: "right", paddingRight: pt(10) }}>{when}</p>
      <div style={{ borderLeft: `${pt(1.2)} solid ${tint(t.accent, 0.45)}`, paddingLeft: pt(10), paddingBottom: pt(5) }}>{children}</div>
    </div>
  );

  const section = (key: SectionKey, side: boolean): ReactNode => {
    const h = <p data-heading={key} style={heading(side)}>{HEADINGS[key]}</p>;
    switch (key) {
      case "summary":
        return doc.summary ? (
          <>
            {h}
            <p>{doc.summary}</p>
          </>
        ) : null;
      case "experience":
        return doc.experience.length ? (
          <>
            {h}
            {doc.experience.map((e, i) => {
              const [head, org] = e.title ? [e.title, e.company] : [e.company || "Role", ""];
              const when = dates(e.start_date, e.end_date, e.current);
              if (t.layout === "timeline")
                return dated(e.id, when, <>{entry(head, org, "", e.location)}<Bullets items={e.bullets} /></>);
              return (
                <div key={e.id} style={between(i, 5)}>
                  {entry(head, org, when, e.location)}
                  <Bullets items={e.bullets} />
                </div>
              );
            })}
          </>
        ) : null;
      case "education":
        return doc.education.length ? (
          <>
            {h}
            {doc.education.map((d, i) => {
              const degree = [d.degree, d.field_of_study].filter(Boolean).join(" in ");
              const when = dates(d.start_date, d.end_date);
              const school = degree ? d.institution : "";
              if (t.layout === "timeline")
                return dated(d.id, when, <>{entry(degree || d.institution, "", "", school)}<Bullets items={d.details} /></>);
              return (
                <div key={d.id} style={between(i, 4)}>
                  {entry(degree || d.institution, "", when, school)}
                  <Bullets items={d.details} />
                </div>
              );
            })}
          </>
        ) : null;
      case "skills":
        return groups.length ? (
          <>
            {h}
            {skillsTable && !side ? (
              <table style={{ width: "100%", borderCollapse: "collapse" }}>
                <tbody>
                  {groups.map((g) => {
                    const line = `${pt(0.5)} solid ${tint(t.accent, 0.35)}`;
                    const cell: CSSProperties = { border: line, padding: `${pt(3)} ${pt(5)} ${pt(4)}`, verticalAlign: "top" };
                    return (
                      <tr key={g.category || "_"}>
                        {g.category ? (
                          <>
                            <td style={{ ...cell, width: "30%", fontWeight: 700, background: tint(t.accent, 0.08) }}>{g.category}</td>
                            <td style={cell}>{g.names.join(", ")}</td>
                          </>
                        ) : (
                          <td colSpan={2} style={cell}>{g.names.join(", ")}</td>
                        )}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            ) : groups.map((g) => (
              <Fragment key={g.category || "_"}>
                {side || t.skillsGrid ? (
                  <>
                    {g.category ? <p style={{ fontWeight: 700 }}>{g.category}</p> : null}
                    {side ? (
                      <p style={{ marginBottom: pt(3) }}>{g.names.join(", ")}</p>
                    ) : (
                      <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)" }}>
                        {g.names.map((n) => <Bullets key={n} items={[n]} />)}
                      </div>
                    )}
                  </>
                ) : (
                  <p style={{ paddingLeft: pt(10), textIndent: pt(-10), marginTop: pt(1) }}>
                    {g.category ? <b>{g.category}: </b> : null}
                    {g.names.join(", ")}
                  </p>
                )}
              </Fragment>
            ))}
          </>
        ) : null;
      case "projects":
        return doc.projects.length ? (
          <>
            {h}
            {doc.projects.map((p, i) => (
              <div key={p.id} style={between(i, 4)}>
                {pair(<><b>{p.name || "Project"}</b>{p.technologies.length ? <> | <span style={metaMain}>{p.technologies.join(", ")}</span></> : null}</>, p.url)}
                {p.description ? <p>{p.description}</p> : null}
                <Bullets items={p.bullets} />
              </div>
            ))}
          </>
        ) : null;
      case "certifications":
        return doc.certifications.length ? (
          <>
            {h}
            {doc.certifications.map((x) =>
              side ? (
                <div key={x.id} style={{ marginBottom: pt(2) }}>
                  <p style={{ fontWeight: 700 }}>{x.name}</p>
                  {[x.issuer, x.date].filter(Boolean).map((v) => <p key={v} style={meta}>{v}</p>)}
                </div>
              ) : (
                <p key={x.id}><b>{x.name}</b>{[x.issuer, x.date].filter(Boolean).map((v) => ` — ${v}`).join("")}</p>
              ),
            )}
          </>
        ) : null;
    }
  };

  const others = doc.other.map((o) => (
    <div key={o.id}>
      <p data-heading="other" style={heading(false)}>{o.heading || "Additional information"}</p>
      <Bullets items={o.lines} />
    </div>
  ));

  const header = (): ReactNode => {
    const align = t.center ? "center" : "left";
    const name = c.full_name ? <p style={{ fontWeight: 700, fontSize: pt(t.namePt), lineHeight: 1.15, textAlign: align }}>{c.full_name}</p> : null;
    const title = c.headline ? <p style={{ ...headline, color: t.header === "banner" ? undefined : t.accent, textAlign: align }}>{c.headline}</p> : null;
    const line = contactParts.length ? contactLine() : null;
    if (t.header === "banner" && (name || line))
      return (
        <div style={{ background: t.accent, color: "#ffffff", margin: `${pt(-top)} ${pt(-margin)} ${pt(4)}`, padding: `${pt(top)} ${pt(margin)} ${pt(14)}` }}>
          {name}
          {title}
          {contactParts.length ? contactLine("#ffffff") : null}
        </div>
      );
    if (t.header === "split" && name)
      return (
        <div style={{ display: "flex", justifyContent: "space-between", gap: pt(8), marginBottom: pt(6) }}>
          <div style={{ minWidth: 0 }}>
            {name}
            {title}
          </div>
          <div style={{ ...meta, textAlign: "right", overflowWrap: "anywhere" }}>{contactParts.map((x) => <p key={x}>{x}</p>)}</div>
        </div>
      );
    if (t.header === "monogram" && name)
      return (
        <div style={{ display: "flex", gap: pt(5 * MM), alignItems: "flex-start", marginBottom: pt(6) }}>
          <span aria-hidden style={{ display: "flex", alignItems: "center", justifyContent: "center", width: pt(16 * MM), height: pt(16 * MM), flexShrink: 0, background: t.accent, color: "#ffffff", fontWeight: 700, fontSize: pt(t.namePt * 0.8) }}>
            {initials(c.full_name)}
          </span>
          <div style={{ minWidth: 0 }}>
            {name}
            {title}
            {line}
          </div>
        </div>
      );
    if (t.photo && (name || line))
      return (
        <div style={{ display: "flex", gap: pt(6 * MM), alignItems: "center", marginBottom: pt(6) }}>
          {photo(26)}
          <div style={{ minWidth: 0 }}>
            {name}
            {title}
            {line}
          </div>
        </div>
      );
    return (
      <>
        {name}
        {title}
        {line}
        <div style={{ height: pt(3) }} />
      </>
    );
  };

  const order = arrange(t.order, sectionOrder(doc, t.kind));
  const sideKeys = order.filter((k) => SIDEBAR_SECTIONS.includes(k));
  const mainKeys = sidebar ? order.filter((k) => !SIDEBAR_SECTIONS.includes(k)) : order;

  return (
    <div className={cn("@container w-full", className)}>
      <div
        role="img"
        aria-label={label ?? `Preview in the ${t.name} template`}
        className="relative aspect-[210/297] w-full overflow-hidden rounded-[2px] shadow-level-2 ring-1 ring-black/5"
        style={page}
      >
        {t.header === "stripe" ? <div aria-hidden style={{ position: "absolute", inset: "0 auto 0 0", width: pt(5 * MM), background: t.accent }} /> : null}
        {sidebar ? (
          <>
            <div aria-hidden style={{ position: "absolute", inset: "0 auto 0 0", width: pt(margin + sideWidthPt + gap * 0.4), background: solid ? t.accent : tint(t.accent, 0.1) }} />
            <div style={{ position: "relative", display: "grid", gridTemplateColumns: `${pt(sideWidthPt)} 1fr`, columnGap: pt(gap) }}>
              <div style={{ color: solid ? "#ffffff" : "#111111", minWidth: 0, overflowWrap: "anywhere" }}>
                {t.photo ? <div style={{ display: "flex", justifyContent: "center", marginBottom: pt(6) }}>{photo(26)}</div> : null}
                {c.full_name ? <p style={{ fontWeight: 700, fontSize: pt(t.namePt), lineHeight: 1.15 }}>{c.full_name}</p> : null}
                {c.headline ? <p style={{ ...headline, color: solid ? undefined : t.accent }}>{c.headline}</p> : null}
                <div style={{ ...meta, marginTop: pt(6) }}>{contactParts.map((x) => <p key={x}>{x}</p>)}</div>
                {sideKeys.map((key) => <Fragment key={key}>{section(key, true)}</Fragment>)}
              </div>
              {/* The PDF drops the space above a heading that starts a column. */}
              <div style={{ minWidth: 0, marginTop: pt(-body * 1.1) }}>
                {mainKeys.map((key) => <Fragment key={key}>{section(key, false)}</Fragment>)}
                {others}
              </div>
            </div>
          </>
        ) : (
          <>
            {header()}
            {mainKeys.map((key) => <Fragment key={key}>{section(key, false)}</Fragment>)}
            {others}
          </>
        )}
      </div>
    </div>
  );
});
