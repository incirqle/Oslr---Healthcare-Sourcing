/**
 * Talent Flow exports: a meeting-ready PDF summary and a spreadsheet of the
 * people. Both are built from the saved report and the range on screen;
 * exporting never asks the server for anything.
 */
import jsPDF from "jspdf";
import { fmtTenure, fromTraining, joinedOn, kindMix, leftOn, moveOf, type Period, periodLabel, places, type FlowData, type FlowPerson, type PlaceNode, sliceFlow, tenureSpread, trainingStage } from "@/lib/talent-flow";

const INK: [number, number, number] = [17, 24, 39];
const MUTED: [number, number, number] = [107, 114, 128];
const RULE: [number, number, number] = [226, 232, 240];
const MINT: [number, number, number] = [122, 197, 160];
const AMBER: [number, number, number] = [240, 150, 70];
const W = 612, H = 792, MX = 48;

const SUBST: Record<number, string> = { 0x2018: "'", 0x2019: "'", 0x201c: '"', 0x201d: '"', 0x2013: "-", 0x2014: "-", 0x2212: "-" };
function clean(s: unknown): string {
  let out = "";
  for (const ch of String(s ?? "")) {
    const c = ch.codePointAt(0) ?? 0;
    out += SUBST[c] ?? ((c >= 0x20 && c <= 0x7e) || (c >= 0xa0 && c <= 0xff) ? ch : "");
  }
  return out;
}
const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60) || "report";
const month = (iso: string | null | undefined) => (iso ?? "").slice(0, 7);

export interface ExportInput { facility: string; label: string; period: Period; data: FlowData }

const HOW: Record<string, string> = { external: "Hired from outside", homegrown: "Trained here and stayed on", internal: "Already here, changed title (not counted as joined)" };
const came = (p: FlowPerson) => (moveOf(p) === "homegrown" ? "Trained here" : moveOf(p) === "internal" ? "Already here" : p.previous_company ? `From ${p.previous_company}` : "Previous employer not listed");

function save(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function cell(v: unknown): string {
  let s = v === null || v === undefined ? "" : String(v);
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function buildFlowCsv(x: ExportInput): { csv: string; filename: string } {
  const { hires, internal, departures, alumni } = sliceFlow(x.data, x.period);
  const onDir = (p: FlowPerson) => (p.listed === true ? "Yes" : p.listed === false ? "No" : "");
  const kind = (p: FlowPerson) => ({ employer: "Health system or practice", training: "Training", other: "Outside clinical work" }[p.place_kind ?? ""] ?? "");
  const stage = (p: FlowPerson, title: string | null) => (p.place_kind === "training" && title ? trainingStage(title) : "");
  const rows: unknown[][] = [["Move", "How", "Name", `Role at ${x.facility}`, "Month", "Came from / went to", "Role there", "Type", "Training stage", "Time here before leaving", "Specialty", "Focus", "On the facility's directory today", "Profile"]];
  for (const p of hires) rows.push(["Joined", HOW[moveOf(p)], p.name, p.current_title, month(joinedOn(p)), p.previous_company, p.previous_title, kind(p), stage(p, p.previous_title), "", p.specialty, p.subspecialty, onDir(p), p.linkedin_profile_url]);
  for (const p of internal) rows.push(["Changed title", HOW.internal, p.name, p.current_title, month(joinedOn(p)), p.previous_company, p.previous_title, "", "", "", p.specialty, p.subspecialty, onDir(p), p.linkedin_profile_url]);
  const out = (move: string, how: string) => (p: FlowPerson) => rows.push([move, how, p.name, p.previous_title, month(leftOn(p)), p.current_company, p.current_title, kind(p), stage(p, p.current_title), p.tenure_months === null ? "" : fmtTenure(p.tenure_months), p.specialty, p.subspecialty, onDir(p), p.linkedin_profile_url]);
  departures.forEach((p) => out("Left", p.left_by === "directory" ? "Profile still names the facility; main job is elsewhere and the directory no longer lists them" : "")(p));
  alumni.forEach(out("Finished training", "Resident or fellow who went elsewhere (not counted as left)"));
  return { csv: rows.map((r) => r.map(cell).join(",")).join("\n"), filename: `${slug(`${x.facility}-${x.label}`)}-talent-flow.csv` };
}

export function downloadFlowCsv(x: ExportInput) {
  const { csv, filename } = buildFlowCsv(x);
  save(new Blob(["\ufeff", csv], { type: "text/csv;charset=utf-8" }), filename);
}

export function buildFlowPdf(x: ExportInput): { doc: jsPDF; filename: string } {
  const doc = new jsPDF({ unit: "pt", format: "letter" });
  const { hires, internal, departures, alumni } = sliceFlow(x.data, x.period);
  let y = 56, page = 1;
  const footer = () => {
    doc.setFont("helvetica", "normal"); doc.setFontSize(8); doc.setTextColor(...MUTED);
    doc.text(clean(`Oslr Talent Flow · ${x.facility} · ${x.label} · pulled ${x.data.pulled_at.slice(0, 10)}`), MX, H - 28);
    doc.text(`Page ${page}`, W - MX, H - 28, { align: "right" });
  };
  const need = (h: number) => { if (y + h > H - 56) { footer(); doc.addPage(); page++; y = 56; } };
  const text = (s: string, xPos: number, o: { size?: number; bold?: boolean; color?: [number, number, number]; maxW?: number; align?: "left" | "right" } = {}) => {
    doc.setFont("helvetica", o.bold ? "bold" : "normal"); doc.setFontSize(o.size ?? 10); doc.setTextColor(...(o.color ?? INK));
    let str = clean(s);
    if (o.maxW) { const full = str; while (str.length > 1 && doc.getTextWidth(str) > o.maxW) str = str.slice(0, -2); if (str !== full) str = `${str.trimEnd()}...`; }
    doc.text(str, xPos, y, { align: o.align ?? "left" });
  };
  const heading = (s: string) => { need(70); y += 12; text(s, MX, { size: 12, bold: true }); y += 6; doc.setDrawColor(...RULE); doc.setLineWidth(0.6); doc.line(MX, y, W - MX, y); y += 16; };

  text("TALENT FLOW", MX, { size: 9, bold: true, color: MUTED }); y += 22;
  text(x.facility, MX, { size: 20, bold: true, maxW: W - MX * 2 }); y += 18;
  text(`${x.label} · ${periodLabel(x.period)}`, MX, { size: 11, color: MUTED }); y += 26;

  const t = tenureSpread(departures);
  const stats: [string, string][] = [["Joined", String(hires.length)], ["Left", String(departures.length)], ["Net", `${hires.length - departures.length >= 0 ? "+" : "-"}${Math.abs(hires.length - departures.length)}`], ["Typical stay before leaving", fmtTenure(t.median)]];
  const cw = (W - MX * 2) / stats.length;
  stats.forEach(([l, v], i) => {
    doc.setFillColor(246, 248, 250); doc.roundedRect(MX + i * cw, y, cw - 8, 52, 6, 6, "F");
    doc.setFont("helvetica", "normal"); doc.setFontSize(8.5); doc.setTextColor(...MUTED); doc.text(clean(l), MX + i * cw + 10, y + 17);
    doc.setFont("helvetica", "bold"); doc.setFontSize(17); doc.setTextColor(...INK); doc.text(clean(v), MX + i * cw + 10, y + 40);
  });
  y += 70;
  const home = hires.filter((p) => moveOf(p) === "homegrown").length;
  text(`Of ${hires.length} who joined: ${hires.length - home} hired from outside, ${home} trained here and stayed on.${internal.length ? ` ${internal.length} more changed title here and are not counted.` : ""}`, MX, { size: 9.5, color: MUTED, maxW: W - MX * 2 }); y += 8;

  const ranked = (title: string, nodes: PlaceNode[], color: [number, number, number], extra?: (n: PlaceNode) => string) => {
    if (!nodes.length) return;
    heading(title);
    const max = Math.max(...nodes.map((n) => n.count));
    for (const n of nodes.slice(0, 12)) {
      need(18);
      text(n.name, MX, { maxW: 250 });
      doc.setFillColor(241, 245, 249); doc.rect(MX + 262, y - 7, 150, 7, "F");
      doc.setFillColor(...color); doc.rect(MX + 262, y - 7, Math.max(3, 150 * (n.count / max)), 7, "F");
      text(String(n.count), MX + 436, { bold: true, align: "right" });
      if (extra) text(extra(n), W - MX, { size: 8.5, color: MUTED, align: "right" });
      y += 17;
    }
  };
  ranked("Where hires came from: health systems and practices", places(hires.filter((p) => !fromTraining([p]).length), "from", ["employer"]), MINT);
  ranked("Where hires came from: training programs", places(fromTraining(hires), "from"), MINT, (n) => (n.special === "home" ? "trained here" : ""));
  ranked("Where people went", places(departures, "to", ["employer", "training"]), AMBER, (n) => (n.avgTenure === null ? "" : `stayed ${fmtTenure(n.avgTenure)}`));

  ranked("Where residents and fellows went after training here", places(alumni, "to", ["employer", "training"]), AMBER);

  const mix = kindMix(hires, "from");
  if (mix.length) {
    heading("Hire sources at a glance");
    for (const m of mix) { need(16); text(m.label, MX); text(`${m.count}  (${Math.round((m.count / hires.length) * 100)}%)`, MX + 300, { bold: true }); y += 15; }
  }

  const people = (title: string, list: FlowPerson[], dir: "in" | "out") => {
    if (!list.length) return;
    heading(title);
    for (const p of list) {
      need(28);
      text(p.name, MX, { bold: true, maxW: 170 });
      text((dir === "in" ? p.current_title : p.previous_title) ?? "", MX + 178, { maxW: 200 });
      text(month(dir === "in" ? joinedOn(p) : leftOn(p)), W - MX, { color: MUTED, align: "right" });
      y += 12;
      const other = dir === "in" ? p.previous_company : p.current_company;
      text(dir === "in" ? `${came(p)}${p.previous_title && moveOf(p) !== "external" ? ` · ${p.previous_title}` : ""}` : other ? `Now at ${other}` : "New employer not listed", MX, { size: 8.5, color: MUTED, maxW: W - MX * 2 });
      y += 15;
    }
  };
  people(`Joined (${hires.length})`, hires, "in");
  people(`Changed title here, not counted as joined (${internal.length})`, internal, "in");
  people(`Left (${departures.length})`, departures, "out");
  people(`Finished training here and moved on, not counted as left (${alumni.length})`, alumni, "out");

  need(40); y += 10;
  text(`Built from public professional profiles read on ${x.data.pulled_at.slice(0, 10)}. Side roles, students and visitors are left out.`, MX, { size: 8.5, color: MUTED, maxW: W - MX * 2 });
  if (x.data.directory) { y += 12; text(`Checked against the facility's own directory (${x.data.directory.source}), which listed ${x.data.directory.listed} people that day.`, MX, { size: 8.5, color: MUTED, maxW: W - MX * 2 }); }
  footer();
  return { doc, filename: `${slug(`${x.facility}-${x.label}`)}-talent-flow.pdf` };
}

export function downloadFlowPdf(x: ExportInput) {
  const { doc, filename } = buildFlowPdf(x);
  save(doc.output("blob"), filename);
}
